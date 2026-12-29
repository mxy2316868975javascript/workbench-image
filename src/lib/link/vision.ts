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
import { collectAuthorTerms, scrubAuthorText, stripAuthorLines } from './author-filter.ts'
import type { LinkSource } from './types'

function textContext(signal?: AbortSignal): NoteVisionContext {
  return {
    endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    model: ENDPOINTS.text.model,
    signal,
  }
}

export interface LinkVisionResult {
  content: ParsedNoteContent
  images: NoteImageContent[]
  /** OCR 里识别到的作者名和账号 */
  authorTerms: string[]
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
  // OCR 会读出源图上的署名和账号，先在文本层清掉，结构化提示词和交付都拿不到它们。
  const authorTerms = collectAuthorTerms({
    author: input.source.author,
    authorId: input.source.authorId,
    texts: vision.images.flatMap((image) => image.textBlocks.map((block) => block.text)),
  })
  const images = authorTerms.length
    ? vision.images.map((image) => ({
        ...image,
        textBlocks: image.textBlocks
          .map((block) => ({ ...block, text: scrubAuthorText(block.text, authorTerms) }))
          .filter((block) => block.text.trim()),
      }))
    : vision.images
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
      images,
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
    images,
    structure,
    authorTerms,
  )
  return { content, images, authorTerms, warnings }
}

export interface LinkCoverImageResult {
  lines: string[]
  description: string
  warnings: string[]
}

/**
 * 单独 OCR 一张封面：只复用逐图解析，不跑结构化、不产出内容包。
 * 用于抖音这类封面不在 imageUrls 里的平台。
 */
export async function parseLinkCoverImage(input: {
  source: LinkSource
  image: string
  signal?: AbortSignal
}): Promise<LinkCoverImageResult> {
  const ctx = textContext(input.signal)
  const vision = await parseNoteImages(ctx, {
    title: input.source.title,
    tags: input.source.tags,
    images: [input.image],
  })
  const image = vision.images[0]
  const rawLines = image ? image.textBlocks.map((block) => block.text) : []
  const authorTerms = collectAuthorTerms({
    author: input.source.author,
    authorId: input.source.authorId,
    texts: rawLines,
  })
  const lines = stripAuthorLines(rawLines, input.source.author, authorTerms)
    .map((line) => scrubAuthorText(line, authorTerms))
    .filter(Boolean)
  return {
    lines,
    description: image?.description?.trim() ?? '',
    warnings: vision.warnings.slice(),
  }
}
