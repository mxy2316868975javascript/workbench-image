/** 链接配图 OCR：复用 noteVision 的逐图解析和结构化，产出可编辑的文案包。 */
import { ENDPOINTS } from '../endpoints.ts'
import { messageOf } from '../errors.ts'
import {
  buildNoteContent,
  type NoteImageContent,
  type NoteStructureDraft,
  type ParsedNoteContent,
} from '../noteContent.ts'
import { type NoteVisionContext, parseNoteImages, parseNoteStructure } from '../noteVision.ts'
import type { ChatJsonProgress } from '../openai/json.ts'
import type { LinkSource } from './types'

function textContext(signal?: AbortSignal): NoteVisionContext {
  return {
    endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    model: ENDPOINTS.text.model,
    signal,
  }
}

export interface LinkVisionResult {
  content: ParsedNoteContent
  images: NoteImageContent[]
  warnings: string[]
}

/** 逐图 OCR → 结构化 → 内容包；图片 dataUrl 由调用方保留在内存。 */
export async function runLinkVision(input: {
  source: LinkSource
  images: string[]
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  onPhase?: (phase: 'ocr' | 'structure') => void
  onStructureProgress?: (progress: ChatJsonProgress) => void
}): Promise<LinkVisionResult> {
  const ctx = textContext(input.signal)
  input.onPhase?.('ocr')
  const vision = await parseNoteImages(
    ctx,
    { title: input.source.title, tags: input.source.tags, images: input.images },
    { onProgress: input.onProgress },
  )
  const warnings = [...vision.warnings]
  input.onPhase?.('structure')
  // 结构化只是整理 OCR 结果的增强步骤；失败时保留 OCR 文字，继续走内容包兜底。
  let structure: NoteStructureDraft = {}
  try {
    structure = await parseNoteStructure(
      ctx,
      {
        title: input.source.title,
        author: input.source.author,
        tags: input.source.tags,
        desc: input.source.caption,
      },
      vision.images,
      { onProgress: input.onStructureProgress },
    )
  } catch (error) {
    if (input.signal?.aborted) throw error
    warnings.push(`内容结构化失败，已用 OCR 文字兜底：${messageOf(error)}`)
  }
  const content = buildNoteContent(
    {
      url: input.source.url,
      title: input.source.title,
      desc: input.source.caption,
      author: input.source.author,
      tags: input.source.tags,
      images: input.images,
    },
    vision.images,
    structure,
  )
  return { content, images: vision.images, warnings }
}
