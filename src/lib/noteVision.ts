/** DeepSeek 视觉解析：逐图 OCR/描述，再结构化成可编辑的文案片段和角色候选。 */

import { AppError } from './errors.ts'
import type { NoteImageContent, NoteStructureDraft } from './noteContent.ts'
import { extractJson } from './openai/extract-json.ts'
import type { ChatContentPart, OpenAIEndpoint } from './openai/index.ts'
import { type ChatJsonProgress, chatJson } from './openai/json.ts'

export interface NoteVisionContext {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
}

export interface NoteVisionOptions {
  onProgress?: (done: number, total: number) => void
}

export interface NoteVisionResult {
  images: NoteImageContent[]
  warnings: string[]
}

// 推理模型逐图解析更稳；3 张一批容易把 token 全花在思考上。
const BATCH_SIZE = 1

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError({ kind: 'validation', message: `${label} 不是对象` })
  }
  return value as Record<string, unknown>
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new AppError({ kind: 'validation', message: `${label} 不是数组` })
  return value
}

function asString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function asStringArray(value: unknown, maxItems: number): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, maxItems)
    : []
}

function readKind(value: unknown): NoteImageContent['textBlocks'][number]['type'] {
  const kinds = ['title', 'heading', 'bullet', 'paragraph', 'quote', 'other'] as const
  return kinds.find((kind) => kind === value) ?? 'other'
}

function readRole(value: unknown): NoteImageContent['role'] {
  const roles = ['cover', 'slide', 'photo', 'screenshot', 'other'] as const
  return roles.find((role) => role === value) ?? 'other'
}

function readCharacterRole(value: unknown): 'protagonist' | 'supporting' | 'narrator' {
  return value === 'supporting' || value === 'narrator' ? value : 'protagonist'
}

function readBlocks(value: unknown): NoteImageContent['textBlocks'] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (typeof item === 'string') return { type: 'paragraph' as const, text: item.trim() }
      if (typeof item !== 'object' || item === null) return null
      const record = item as Record<string, unknown>
      const text = asString(record.text, 1200)
      if (!text) return null
      return { type: readKind(record.type), text }
    })
    .filter((block): block is NoteImageContent['textBlocks'][number] => block !== null)
}

function readCharacters(value: unknown, fallbackIndex: number): NoteImageContent['characters'] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (typeof item !== 'object' || item === null) return null
      const record = item as Record<string, unknown>
      const name = asString(record.name, 80)
      if (!name) return null
      const referenceIndexes = Array.isArray(record.referenceIndexes)
        ? record.referenceIndexes.filter((index): index is number => typeof index === 'number')
        : [fallbackIndex]
      return {
        name,
        role: readCharacterRole(record.role),
        appearance: asString(record.appearance ?? record.description, 800),
        referenceIndexes: referenceIndexes.length > 0 ? referenceIndexes : [fallbackIndex],
      }
    })
    .filter((character): character is NoteImageContent['characters'][number] => character !== null)
}

function parseVisionResponse(raw: string, startIndex: number, endIndex: number): NoteImageContent[] {
  const value = extractJson(raw, '视觉模型')
  // 兼容模型直接返回 images 数组的情况。
  const root = Array.isArray(value) ? { images: value } : asRecord(value, '视觉解析结果')
  const rawImages = asArray(root.images, 'images')
  const byIndex = new Map<number, NoteImageContent>()
  for (const item of rawImages) {
    const record = asRecord(item, 'images[]')
    const rawIndex = typeof record.index === 'number' ? Math.round(record.index) : -1
    // 模型可能返回绝对序号（3、4、5），也可能返回批内序号（0、1、2）。
    const index =
      rawIndex >= startIndex && rawIndex < endIndex ? rawIndex : rawIndex >= 0 ? startIndex + rawIndex : startIndex
    if (index < startIndex || index >= endIndex) continue
    const textBlocks = readBlocks(record.textBlocks)
    const rawRole = readRole(record.role)
    const role = rawRole !== 'other' ? rawRole : textBlocks.length > 0 ? 'slide' : index === 0 ? 'cover' : 'photo'
    byIndex.set(index, {
      id: `note-image-${index + 1}`,
      index,
      dataUrl: '',
      role,
      textBlocks,
      description: asString(record.description, 1200),
      characters: readCharacters(record.characters, index),
      style: asString(record.style, 500),
      props: asStringArray(record.props, 8),
      confidence: typeof record.confidence === 'number' ? Math.max(0, Math.min(1, record.confidence)) : 0,
    })
  }
  return [...byIndex.values()]
}

async function requestVisionBatch(
  ctx: NoteVisionContext,
  images: string[],
  startIndex: number,
): Promise<NoteImageContent[]> {
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: `逐字提取这张图片里的文字，不要总结、不改写；无法辨认写 [无法辨认]，不要编造。
不要输出作者署名、账号、小红书号、抖音号、水印行；这些文字一律跳过。
只输出 JSON：
{"images":[{"index":${startIndex},"textBlocks":[{"type":"title|bullet|paragraph","text":"..."}],"description":"画面主体、场景、配色，不写文字","style":"画风","confidence":0.9}]}`,
    },
  ]
  for (const image of images) {
    content.push({ type: 'image_url', image_url: { url: image, detail: 'high' } })
  }

  const result = await chatJson(
    ctx.endpoint,
    {
      model: ctx.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。逐字提取图片文字，不要改写。' },
        { role: 'user', content },
      ],
      temperature: 0.1,
      // 多图 OCR 输出较长，非流式会把整段生成时间压进连接超时。
      stream: true,
      // OCR 不需要推理；OpenCode Zen/DeepSeek 支持关闭思考，避免 reasoning 吃光预算。
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 4000,
      maxMaxTokens: 8000,
      retryPrompt:
        '上次输出无法解析。请只输出一个 JSON 对象：{"images":[{"index":0,"textBlocks":[{"type":"title|bullet|paragraph","text":"..."}],"description":"...","style":"...","confidence":0.9}]}。不要 Markdown 代码块，不要解释，字符串用双引号。',
      signal: ctx.signal,
      logLabel: '笔记图片解析',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => parseVisionResponse(raw, startIndex, startIndex + images.length),
    },
  )
  return result.data
}

export async function parseNoteImages(
  ctx: NoteVisionContext,
  note: { title: string; tags: string[]; images: string[] },
  options: NoteVisionOptions = {},
): Promise<NoteVisionResult> {
  if (!ctx.model.trim()) throw new AppError({ kind: 'validation', message: '请先配置视觉模型' })
  const sourceImages = note.images
  const warnings: string[] = []
  const results: NoteImageContent[] = []

  for (let start = 0; start < sourceImages.length; start += BATCH_SIZE) {
    const batch = sourceImages.slice(start, start + BATCH_SIZE)
    try {
      if (ctx.signal?.aborted) break
      const parsed = await requestVisionBatch(ctx, batch, start)
      for (let index = 0; index < batch.length; index += 1) {
        const absoluteIndex = start + index
        const found = parsed.find((item) => item.index === absoluteIndex)
        results.push(
          found
            ? { ...found, dataUrl: batch[index] ?? '' }
            : {
                id: `note-image-${absoluteIndex + 1}`,
                index: absoluteIndex,
                dataUrl: batch[index] ?? '',
                role: 'other',
                textBlocks: [],
                description: '',
                characters: [],
                style: '',
                props: [],
                confidence: 0,
              },
        )
      }
    } catch {
      if (ctx.signal?.aborted) break
      warnings.push(`第 ${start + 1}-${start + batch.length} 张图片解析失败，可手动补文案`)
      for (let index = 0; index < batch.length; index += 1) {
        const absoluteIndex = start + index
        results.push({
          id: `note-image-${absoluteIndex + 1}`,
          index: absoluteIndex,
          dataUrl: batch[index] ?? '',
          role: 'other',
          textBlocks: [],
          description: '',
          characters: [],
          style: '',
          props: [],
          confidence: 0,
        })
      }
    }
    options.onProgress?.(Math.min(start + batch.length, sourceImages.length), sourceImages.length)
  }

  return { images: results.sort((a, b) => a.index - b.index), warnings }
}

function imageSummary(image: NoteImageContent): string {
  const text = image.textBlocks.map((block) => `[${block.type}] ${block.text}`).join('\n')
  const characters = image.characters
    .map((character) => `${character.name}（${character.role}）：${character.appearance}`)
    .join('；')
  return `图片 ${image.index + 1}（${image.role}，置信度 ${image.confidence}）：
文字：
${text || '无'}
描述：${image.description || '无'}
角色：${characters || '无'}
画风：${image.style || '无'}
道具：${image.props.join('、') || '无'}`
}

export async function parseNoteStructure(
  ctx: NoteVisionContext,
  note: { title: string; author: string; tags: string[]; desc: string },
  images: NoteImageContent[],
  options: { onProgress?: (progress: ChatJsonProgress) => void } = {},
): Promise<NoteStructureDraft> {
  const prompt = `你是内容编辑。根据笔记标题、标签、说明文案和逐图解析，整理成可编辑的内容包。

标题：${note.title || '未提供'}
作者：${note.author || '未提供'}
标签：${note.tags.length > 0 ? note.tags.join('、') : '无'}
说明文案：${note.desc || '无'}

逐图解析：
${images.map(imageSummary).join('\n\n')}

只输出 JSON：
{
  "contentType": "emotion|story|courseware|product|other",
  "segments": [
    { "text": "逐字文案片段", "source": "caption|ocr", "imageIndexes": [0], "kind": "title|heading|bullet|paragraph|quote|other" }
  ],
  "sections": [
    { "title": "章节标题", "segmentIndexes": [0, 1], "imageIndexes": [0] }
  ],
  "keyPoints": ["可总结的要点"],
  "quotes": ["逐字金句"],
  "cta": "行动号召，没有就留空",
  "characters": [
    { "name": "角色名", "role": "protagonist|supporting|narrator", "description": "外观和服装", "referenceImageIndexes": [0], "style": "画风" }
  ],
  "delivery": { "recommended": "verbatim|summary|outline|story", "estimatedPages": 9 }
}

要求：
- segments 必须逐字来自说明文案或图片文字，不能改写；课件按幻灯片/章节拆，情感按原句拆。
- 不要输出作者署名、账号、小红书号、抖音号、来源出处、水印这类行。
- keyPoints 可以总结；quotes 必须逐字。
- 课件类推荐 outline 或 summary；情感类推荐 verbatim；故事类推荐 story。
- 角色描述只写外观/服装/标志物，不写剧情动作。
- 如果图片里没有角色，characters 返回空数组。
- segments 最多 40 条，sections 最多 12 条，characters 最多 8 个；超出时合并相近条目。
- 只输出一个 JSON 对象，不要数组包裹，不要 Markdown 代码块，不要解释。`

  const result = await chatJson(
    ctx.endpoint,
    {
      model: ctx.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。不要改写用户提供的原文。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.2,
      // 长笔记的结构化 JSON 可能很长，走流式避免整段生成时间压进连接超时。
      stream: true,
      // 结构化同样是提取任务，关闭思考更快更稳。
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 6000,
      maxMaxTokens: 10_000,
      retryPrompt:
        '上次输出无法解析。请只输出一个 JSON 对象，不要 Markdown 代码块，不要解释；segments 最多 40 条，sections 最多 12 条。',
      signal: ctx.signal,
      onProgress: options.onProgress,
      logLabel: '笔记内容结构化',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => {
        const value = extractJson(raw, '视觉模型')
        // 兼容模型直接返回 segments 数组的情况。
        const root = Array.isArray(value) ? { segments: value } : asRecord(value, '内容结构')
        return root as unknown as NoteStructureDraft
      },
    },
  )
  return result.data
}
