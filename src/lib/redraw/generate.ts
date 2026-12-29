/** 双格重绘生图：单格固定 3840×2560，参考图按「角色图在前、风格图在后」传入。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { ensureImageDataUrl, imageToDataUrl, streamImage } from '../openai/images.ts'
import { IMAGE_CONNECT_TIMEOUT_MS, IMAGE_IDLE_TIMEOUT_MS } from '../openai/timeouts.ts'
import { REDRAW_COVER, REDRAW_GENERATION } from './template.ts'

export interface RedrawReference {
  dataUrl: string
  name?: string
}

export interface GenerateRedrawImageInput {
  prompt: string
  referenceImages?: RedrawReference[]
  size?: string
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
  label?: string
}

export interface GenerateRedrawImageResult {
  dataUrl: string
  prompt: string
  size: string
  seed: number | null
}

export async function generateRedrawImage(input: GenerateRedrawImageInput): Promise<GenerateRedrawImageResult> {
  if (!isEndpointConfigured(ENDPOINTS.image)) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法生成' })
  }

  const references = (input.referenceImages ?? [])
    .filter((item) => item.dataUrl.startsWith('data:image/'))
    .slice(0, REDRAW_GENERATION.maxReferenceImages)
  const size = input.size ?? REDRAW_GENERATION.size
  const hasReference = references.length > 0

  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: ENDPOINTS.image.apiKey },
    {
      model: ENDPOINTS.image.model,
      prompt: input.prompt,
      n: 1,
      size,
      partialImages: input.onPartial ? 3 : undefined,
      referenceImages: hasReference
        ? references.map((item, index) => ({
            dataUrl: item.dataUrl,
            name: item.name ?? `reference-${index + 1}.webp`,
          }))
        : undefined,
      referenceMode: hasReference ? ENDPOINTS.image.refMode : undefined,
      inputFidelity: hasReference && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
      extra: { response_format: 'b64_json' },
    },
    {
      signal: input.signal,
      connectTimeoutMs: IMAGE_CONNECT_TIMEOUT_MS,
      idleTimeoutMs: IMAGE_IDLE_TIMEOUT_MS,
      logLabel: input.label ?? '双格重绘',
    },
  )

  for await (const event of events) {
    if (event.type === 'done') continue
    const raw = imageToDataUrl(event.image)
    if (!raw) continue
    if (event.type === 'partial') {
      if (raw.startsWith('data:image/')) input.onPartial?.(raw)
      continue
    }
    const dataUrl = await ensureImageDataUrl(raw, input.signal)
    return { dataUrl, prompt: input.prompt, size, seed: event.image.seed }
  }

  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}

/** 文字描述生成形象参考图：不带参考图，固定 3840×3840。 */
export async function generateRedrawCharacterRef(input: {
  prompt: string
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}): Promise<GenerateRedrawImageResult> {
  return generateRedrawImage({
    prompt: input.prompt,
    size: '3840x3840',
    signal: input.signal,
    onPartial: input.onPartial,
    label: '形象参考图',
  })
}

/** 额外封面：优先 3:4（2880×3840），接口不接受时退回 1024×1536。 */
export async function generateRedrawCover(input: {
  prompt: string
  referenceImages: RedrawReference[]
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}): Promise<GenerateRedrawImageResult> {
  try {
    return await generateRedrawImage({
      prompt: input.prompt,
      referenceImages: input.referenceImages,
      size: REDRAW_COVER.generation.size,
      signal: input.signal,
      onPartial: input.onPartial,
      label: '封面',
    })
  } catch (error) {
    if (input.signal?.aborted) throw error
    return generateRedrawImage({
      prompt: input.prompt,
      referenceImages: input.referenceImages,
      size: REDRAW_COVER.generation.fallbackSize,
      signal: input.signal,
      onPartial: input.onPartial,
      label: '封面·回退尺寸',
    })
  }
}
