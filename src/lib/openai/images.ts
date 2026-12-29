import { AppError } from '../errors'
import { blobToDataUrl, dataUrlToBlob } from '../image-data'
import { recordActivity } from '../model-activity'
import { parseSSE, textToChunks } from './sse'
import { type OpenedStream, postEventStream, postFormStream, readAllText } from './transport'
import type { GeneratedImage, ImageRequest, ImageStreamEvent, ImageUsage, OpenAIEndpoint, StreamOptions } from './types'
import { isRecord, parseJson, readPayloadError, readString, toNumber } from './wire'

const MIME_BY_FORMAT: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}

function buildImageBody(request: ImageRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.model,
    prompt: request.prompt,
    stream: true,
  }
  if (request.n !== undefined) body.n = request.n
  if (request.size !== undefined) body.size = request.size
  if (request.quality !== undefined) body.quality = request.quality
  if (request.background !== undefined) body.background = request.background
  if (request.outputFormat !== undefined) body.output_format = request.outputFormat
  if (request.outputCompression !== undefined) body.output_compression = request.outputCompression
  if (request.moderation !== undefined) body.moderation = request.moderation
  if (request.partialImages !== undefined) body.partial_images = request.partialImages
  if (request.seed !== undefined) body.seed = request.seed
  if (request.negativePrompt?.trim()) body.negative_prompt = request.negativePrompt.trim()
  if (request.mask) body.mask = request.mask.dataUrl
  if (request.referenceImages?.length) {
    // 部分中转只认 generations + image 数组，不实现 /images/edits
    body.image = request.referenceImages.map((image) => image.dataUrl)
  }
  return { ...body, ...request.extra }
}

function appendField(form: FormData, key: string, value: unknown): void {
  if (value === undefined || value === null) return
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    form.append(key, String(value))
    return
  }
  form.append(key, JSON.stringify(value))
}

function buildImageFormData(request: ImageRequest): FormData {
  const form = new FormData()
  form.append('model', request.model)
  form.append('prompt', request.prompt)
  form.append('stream', 'true')
  appendField(form, 'n', request.n)
  appendField(form, 'size', request.size)
  appendField(form, 'quality', request.quality)
  appendField(form, 'background', request.background)
  appendField(form, 'output_format', request.outputFormat)
  appendField(form, 'output_compression', request.outputCompression)
  appendField(form, 'moderation', request.moderation)
  appendField(form, 'partial_images', request.partialImages)
  appendField(form, 'input_fidelity', request.inputFidelity)
  appendField(form, 'seed', request.seed)
  appendField(form, 'negative_prompt', request.negativePrompt)

  for (const [index, image] of (request.referenceImages ?? []).entries()) {
    form.append('image[]', dataUrlToBlob(image.dataUrl), image.name ?? `reference-${index + 1}.png`)
  }

  if (request.mask) {
    form.append('mask', dataUrlToBlob(request.mask.dataUrl), request.mask.name ?? 'mask.png')
  }

  for (const [key, value] of Object.entries(request.extra ?? {})) appendField(form, key, value)
  return form
}

function toImage(payload: Record<string, unknown>): GeneratedImage {
  return {
    b64Json: readString(payload.b64_json) ?? readString(payload.partial_image_b64),
    url: readString(payload.url),
    revisedPrompt: readString(payload.revised_prompt),
    outputFormat: readString(payload.output_format),
    size: readString(payload.size),
    background: readString(payload.background),
    quality: readString(payload.quality),
    seed: toNumber(payload.seed),
  }
}

function toImageUsage(raw: unknown): ImageUsage | null {
  if (!isRecord(raw)) return null
  const input = toNumber(raw.input_tokens)
  const output = toNumber(raw.output_tokens)
  const total = toNumber(raw.total_tokens)
  if (input === null && output === null && total === null) return null

  const details = isRecord(raw.input_tokens_details) ? raw.input_tokens_details : null
  return {
    inputTokens: input ?? 0,
    outputTokens: output ?? 0,
    totalTokens: total ?? (input ?? 0) + (output ?? 0),
    textTokens: details ? toNumber(details.text_tokens) : null,
    imageTokens: details ? toNumber(details.image_tokens) : null,
  }
}

function imageItems(record: Record<string, unknown>): Record<string, unknown>[] {
  if (!Array.isArray(record.data)) return []
  return record.data.filter((item): item is Record<string, unknown> => isRecord(item))
}

function hasImageData(image: GeneratedImage): boolean {
  return Boolean(image.b64Json || image.url)
}

/**
 * 流式图片生成，外面套一层日志打点。
 * 兼容：OpenAI 的 image_generation.partial_image / image_generation.completed，
 * 中转常见的 image.generation.result / data[]，以及非 SSE 的整段 JSON。
 * 有参考图时默认走 multipart /images/edits；referenceMode=generations 时退回 JSON image 数组。
 */
export async function* streamImage(
  endpoint: OpenAIEndpoint,
  request: ImageRequest,
  options: StreamOptions = {},
): AsyncGenerator<ImageStreamEvent> {
  if (!request.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先填写模型名称' })
  }
  if (!request.prompt.trim()) {
    throw new AppError({ kind: 'validation', message: '请先填写提示词' })
  }

  const startedAt = Date.now()
  const base = { kind: 'image' as const, model: request.model, label: options.logLabel }
  recordActivity({ ...base, phase: 'start' })

  let outcome: 'done' | 'error' | 'aborted' = 'done'
  let failure: unknown = null
  let firstPreview = false
  let completed = 0
  let lastUsage: ImageUsage | null = null
  const expected = request.n ?? 1

  try {
    const hasReferences = (request.referenceImages?.length ?? 0) > 0
    const useEdits = hasReferences && request.referenceMode !== 'generations'
    const opened = useEdits
      ? await postFormStream(endpoint, '/images/edits', buildImageFormData(request), options)
      : await postEventStream(endpoint, '/images/generations', buildImageBody(request), options)

    for await (const event of consumeImageStream(opened)) {
      if (event.type === 'partial' && !firstPreview) {
        firstPreview = true
        recordActivity({ ...base, phase: 'first-token', elapsedMs: Date.now() - startedAt })
      }
      if (event.type === 'completed') {
        completed += 1
        if (event.usage) lastUsage = event.usage
        // 最后一张由 done 汇总，避免多写一行
        if (completed < expected) {
          recordActivity({ ...base, phase: 'progress', elapsedMs: Date.now() - startedAt, count: completed })
        }
      }
      yield event
    }
  } catch (error) {
    outcome = error instanceof AppError && error.kind === 'aborted' ? 'aborted' : 'error'
    failure = error
    throw error
  } finally {
    const elapsedMs = Date.now() - startedAt
    if (outcome === 'error') {
      const appError = failure instanceof AppError ? failure : null
      recordActivity({
        ...base,
        phase: 'error',
        elapsedMs,
        status: appError?.status,
        message: failure instanceof Error ? failure.message : String(failure),
      })
    } else if (outcome === 'aborted') {
      recordActivity({ ...base, phase: 'aborted', elapsedMs })
    } else {
      recordActivity({
        ...base,
        phase: 'done',
        elapsedMs,
        count: completed,
        usage: lastUsage
          ? {
              inputTokens: lastUsage.inputTokens,
              outputTokens: lastUsage.outputTokens,
              totalTokens: lastUsage.totalTokens,
            }
          : undefined,
      })
    }
  }
}

async function* consumeImageStream(opened: OpenedStream): AsyncGenerator<ImageStreamEvent> {
  let source: AsyncIterable<Uint8Array>

  if (opened.contentType.includes('text/event-stream')) {
    source = opened.chunks
  } else {
    const raw = await readAllText(opened.chunks)
    const single = parseJson(raw)
    if (isRecord(single)) {
      const errorText = readPayloadError(single)
      if (errorText) throw new AppError({ kind: 'http', message: errorText })

      const items = imageItems(single)
      if (items.length === 0) {
        throw new AppError({
          kind: 'http',
          message: '端点没有返回图片数据',
          detail: raw.replace(/\s+/g, ' ').trim().slice(0, 300) || undefined,
        })
      }

      const usage = toImageUsage(single.usage)
      for (const [index, item] of items.entries()) {
        yield { type: 'completed', image: toImage(item), usage: index === 0 ? usage : null }
      }
      yield { type: 'done' }
      return
    }

    // 少数中转不发 content-type，但正文仍是 SSE
    if (/^\s*data:/m.test(raw)) {
      source = textToChunks(raw)
    } else {
      const detail = raw.replace(/\s+/g, ' ').trim().slice(0, 300)
      throw new AppError({
        kind: 'http',
        message: '端点返回的不是合法 JSON，可能是网关错误页或地址不对',
        detail: detail || undefined,
      })
    }
  }

  let sawCompleted = false
  for await (const message of parseSSE(source)) {
    const data = message.data.trim()
    if (!data) continue
    if (data === '[DONE]') break

    const payload = parseJson(data)
    if (!payload) {
      if (message.event === 'error') {
        throw new AppError({ kind: 'http', message: data.slice(0, 200) })
      }
      continue
    }

    const errorText = readPayloadError(payload, message.event)
    if (errorText) throw new AppError({ kind: 'http', message: errorText })
    if (!isRecord(payload)) continue

    const type = readString(payload.type) ?? readString(payload.object) ?? message.event

    // 不同中转对同一协议用不同事件名：edits 可能是 image_edit.*，generations 是 image_generation.*
    if (type === 'image_generation.partial_image' || type === 'image_edit.partial_image') {
      const index = toNumber(payload.partial_image_index) ?? 0
      yield { type: 'partial', index, image: toImage(payload) }
      continue
    }

    if (type === 'image_generation.completed' || type === 'image_edit.completed') {
      const image = toImage(payload)
      if (hasImageData(image)) {
        sawCompleted = true
        yield { type: 'completed', image, usage: toImageUsage(payload.usage) }
        continue
      }
      // 部分中转会把最终图放在 completed 事件的 data[] 里，不能直接丢弃。
      const nested = imageItems(payload)
      if (nested.length > 0) {
        const usage = toImageUsage(payload.usage)
        for (const [index, item] of nested.entries()) {
          const nestedImage = toImage(item)
          if (!hasImageData(nestedImage)) continue
          sawCompleted = true
          yield { type: 'completed', image: nestedImage, usage: index === 0 ? usage : null }
        }
        continue
      }
      continue
    }

    // 中转把完整响应包成 result 事件，或直接塞 data 数组
    const items = imageItems(payload)
    if (items.length > 0) {
      const usage = toImageUsage(payload.usage)
      for (const [index, item] of items.entries()) {
        const image = toImage(item)
        if (!hasImageData(image)) continue
        sawCompleted = true
        yield { type: 'completed', image, usage: index === 0 ? usage : null }
      }
    }

    // image.generation.chunk 等纯进度事件没有图片数据，忽略
  }

  if (!sawCompleted) {
    throw new AppError({ kind: 'http', message: '端点没有返回最终图片，流可能被截断' })
  }
  yield { type: 'done' }
}

/** b64_json 转成可直接放进 img.src 的 data URL；只有 url 时原样返回。 */
export function imageToDataUrl(image: GeneratedImage): string | null {
  if (image.b64Json) {
    if (image.b64Json.startsWith('data:')) return image.b64Json
    const format = (image.outputFormat ?? 'png').toLowerCase()
    const mime = MIME_BY_FORMAT[format] ?? 'image/png'
    return `data:${mime};base64,${image.b64Json}`
  }
  return image.url
}

/** 统一成 data URL：部分中转只返回 http(s) 图片地址，存储层只接受 data:image/。 */
export async function ensureImageDataUrl(dataUrl: string, signal?: AbortSignal): Promise<string> {
  if (dataUrl.startsWith('data:image/')) return dataUrl
  if (!/^https?:\/\//i.test(dataUrl)) throw new Error('图片响应不是有效的图片地址')
  const response = await fetch(dataUrl, { signal })
  if (!response.ok) throw new Error(`图片地址下载失败：HTTP ${response.status}`)
  const blob = await response.blob()
  if (!blob.type.startsWith('image/')) throw new Error('图片地址返回的不是图片')
  return blobToDataUrl(blob)
}
