/** 小红书笔记内容包：图片文字、文案片段、角色候选和交付建议。 */

import { cleanXhsCopy, splitSentences } from './comicCopy.ts'
import { scrubAuthorText } from './link/author-filter.ts'
import type { XhsNote } from './xhs.ts'

export type NoteContentType = 'emotion' | 'story' | 'courseware' | 'product' | 'other'
export type NoteDeliveryMode = 'verbatim' | 'summary' | 'outline' | 'story'
export type NoteTextKind = 'title' | 'heading' | 'bullet' | 'paragraph' | 'quote' | 'other'
export type NoteImageRole = 'cover' | 'slide' | 'photo' | 'screenshot' | 'other'
export type NoteCharacterRole = 'protagonist' | 'supporting' | 'narrator'

export interface NoteTextBlock {
  type: NoteTextKind
  text: string
}

export interface NoteImageCharacter {
  name: string
  role: NoteCharacterRole
  appearance: string
  referenceIndexes: number[]
}

export interface NoteImageContent {
  id: string
  index: number
  dataUrl: string
  role: NoteImageRole
  textBlocks: NoteTextBlock[]
  description: string
  characters: NoteImageCharacter[]
  style: string
  props: string[]
  confidence: number
}

export interface NoteSegment {
  id: string
  text: string
  /** 解析时的原句，用于“恢复原句”。 */
  originalText: string
  source: 'caption' | 'ocr' | 'manual'
  imageIds: string[]
  kind: NoteTextKind
  selected: boolean
}

export interface NoteCharacterCandidate {
  id: string
  name: string
  role: NoteCharacterRole
  description: string
  referenceImageIds: string[]
  style: string
}

export interface NoteSection {
  id: string
  title: string
  segmentIds: string[]
  imageIds: string[]
}

export interface NoteQuality {
  chars: number
  sentences: number
  ocrCoverage: number
  warnings: string[]
  usable: boolean
}

export interface ParsedNoteContent {
  source: {
    url: string
    title: string
    author: string
    tags: string[]
    imageCount: number
    noteType: 'image' | 'video' | 'unknown'
  }
  caption: {
    raw: string
    cleaned: string
    isEmpty: boolean
  }
  images: NoteImageContent[]
  segments: NoteSegment[]
  characters: NoteCharacterCandidate[]
  style: {
    style: string
    palette: string
    props: string[]
    atmosphere: string
  }
  structure: {
    contentType: NoteContentType
    sections: NoteSection[]
    keyPoints: string[]
    quotes: string[]
    cta: string
    delivery: {
      recommended: NoteDeliveryMode
      estimatedPages: number
    }
  }
  quality: NoteQuality
}

/** 视觉模型/结构化模型返回的原始草稿，由 noteContent 统一归一化。 */
export interface NoteStructureDraft {
  contentType?: string
  segments?: Array<{
    text?: string
    source?: string
    imageIndexes?: number[]
    kind?: string
  }>
  sections?: Array<{
    title?: string
    segmentIndexes?: number[]
    imageIndexes?: number[]
  }>
  keyPoints?: string[]
  quotes?: string[]
  cta?: string
  characters?: Array<{
    name?: string
    role?: string
    description?: string
    referenceImageIndexes?: number[]
    style?: string
  }>
  delivery?: {
    recommended?: string
    estimatedPages?: number
  }
}

const CONTENT_TYPES: NoteContentType[] = ['emotion', 'story', 'courseware', 'product', 'other']
const DELIVERY_MODES: NoteDeliveryMode[] = ['verbatim', 'summary', 'outline', 'story']
const TEXT_KINDS: NoteTextKind[] = ['title', 'heading', 'bullet', 'paragraph', 'quote', 'other']
const CHARACTER_ROLES: NoteCharacterRole[] = ['protagonist', 'supporting', 'narrator']

function normalizeEnum<T extends string>(value: string | undefined, options: T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback
}

function mapImageIds(indexes: number[] | undefined, images: NoteImageContent[]): string[] {
  if (!indexes?.length) return []
  return indexes.map((index) => images[index]?.id).filter((id): id is string => Boolean(id))
}

function dedupeSegments(segments: NoteSegment[]): NoteSegment[] {
  const seen = new Set<string>()
  const result: NoteSegment[] = []
  for (const segment of segments) {
    const text = segment.text.trim()
    if (!text) continue
    const key = text.replace(/\s+/g, '')
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ ...segment, text })
  }
  return result
}

function fallbackSegments(caption: string, images: NoteImageContent[], authorTerms: string[] = []): NoteSegment[] {
  const segments: NoteSegment[] = []
  for (const raw of splitSentences(caption)) {
    const text = scrubAuthorText(raw, authorTerms)
    if (!text) continue
    segments.push({
      id: `seg-${segments.length + 1}`,
      text,
      originalText: text,
      source: 'caption',
      imageIds: [],
      kind: 'paragraph',
      selected: true,
    })
  }
  for (const image of images) {
    for (const block of image.textBlocks) {
      const text = scrubAuthorText(block.text, authorTerms)
      if (!text) continue
      segments.push({
        id: `seg-${segments.length + 1}`,
        text,
        originalText: text,
        source: 'ocr',
        imageIds: [image.id],
        kind: block.type,
        selected: true,
      })
    }
  }
  return dedupeSegments(segments)
}

/** 课件回退：一张幻灯片收成一个章节，正文最多两段，避免 OCR 碎片过多。 */
function coursewareFallback(
  images: NoteImageContent[],
  authorTerms: string[] = [],
): { segments: NoteSegment[]; sections: NoteSection[] } {
  const segments: NoteSegment[] = []
  const sections: NoteSection[] = []

  for (const image of images) {
    const blocks = image.textBlocks
      .map((block) => ({ ...block, text: scrubAuthorText(block.text, authorTerms) }))
      .filter((block) => block.text.trim())
    if (blocks.length === 0) continue
    const titleBlocks = blocks.filter((block) => block.type === 'title' || block.type === 'heading')
    const titleBlock = titleBlocks[titleBlocks.length - 1]
    const title = titleBlock?.text.trim() || `第 ${image.index + 1} 张图`
    const bodyText = scrubAuthorText(
      blocks
        .filter((block) => block !== titleBlock)
        .map((block) => block.text.trim())
        .join('\n'),
      authorTerms,
    )
    const units = splitSentences(bodyText)
    const bodyUnits =
      units.length <= 2
        ? units
        : [units.slice(0, Math.ceil(units.length / 2)).join(''), units.slice(Math.ceil(units.length / 2)).join('')]

    const sectionSegmentIds: string[] = []
    const titleSegment: NoteSegment = {
      id: `seg-${segments.length + 1}`,
      text: title,
      originalText: title,
      source: 'ocr',
      imageIds: [image.id],
      kind: 'title',
      selected: true,
    }
    segments.push(titleSegment)
    sectionSegmentIds.push(titleSegment.id)

    for (const text of bodyUnits) {
      const segment: NoteSegment = {
        id: `seg-${segments.length + 1}`,
        text,
        originalText: text,
        source: 'ocr',
        imageIds: [image.id],
        kind: 'paragraph',
        selected: true,
      }
      segments.push(segment)
      sectionSegmentIds.push(segment.id)
    }

    sections.push({
      id: `section-${sections.length + 1}`,
      title,
      segmentIds: sectionSegmentIds,
      imageIds: [image.id],
    })
  }

  return { segments: dedupeSegments(segments), sections }
}

function inferContentType(title: string, tags: string[], segments: NoteSegment[]): NoteContentType {
  const text = `${title} ${tags.join(' ')} ${segments
    .slice(0, 3)
    .map((segment) => segment.text)
    .join(' ')}`
  if (/课件|PPT|ppt|教程|课程|幼儿园|教案|培训|知识/.test(text)) return 'courseware'
  if (/种草|好物|推荐|购买|链接|店铺|同款|价格/.test(text)) return 'product'
  if (/故事|漫画|小说|剧情|反转/.test(text)) return 'story'
  if (/治愈|情绪|焦虑|内耗|自我|允许|压力|委屈|成年/.test(text)) return 'emotion'
  return 'other'
}

export function defaultDelivery(contentType: NoteContentType): NoteDeliveryMode {
  if (contentType === 'courseware') return 'outline'
  if (contentType === 'product') return 'summary'
  if (contentType === 'story') return 'story'
  return 'verbatim'
}

function estimatePages(
  contentType: NoteContentType,
  delivery: NoteDeliveryMode,
  segments: NoteSegment[],
  sections: NoteSection[],
  keyPoints: string[],
): number {
  if (delivery === 'outline' && sections.length > 0) return Math.min(12, sections.length)
  if (delivery === 'summary' && keyPoints.length > 0) return Math.min(12, Math.ceil(keyPoints.length / 2))
  const count = segments.filter((segment) => segment.selected && segment.text.trim()).length
  const pages = Math.ceil(count / 2)
  return Math.min(12, Math.max(contentType === 'courseware' ? 1 : 0, pages))
}

function mergeCharacters(images: NoteImageContent[], draft: NoteStructureDraft | undefined): NoteCharacterCandidate[] {
  const fromDraft = (draft?.characters ?? [])
    .map((character, index) => {
      const name = character.name?.trim() ?? ''
      if (!name) return null
      return {
        id: `character-${index + 1}`,
        name,
        role: normalizeEnum(character.role, CHARACTER_ROLES, 'protagonist'),
        description: character.description?.trim() ?? '',
        referenceImageIds: mapImageIds(character.referenceImageIndexes, images),
        style: character.style?.trim() ?? '',
      }
    })
    .filter((character): character is NoteCharacterCandidate => character !== null)
  if (fromDraft.length > 0) return fromDraft

  const merged = new Map<string, NoteCharacterCandidate>()
  for (const image of images) {
    for (const character of image.characters) {
      const name = character.name.trim()
      if (!name) continue
      const existing = merged.get(name)
      const referenceIds = mapImageIds(character.referenceIndexes, images)
      if (existing) {
        existing.referenceImageIds = [...new Set([...existing.referenceImageIds, ...referenceIds, image.id])]
        if (!existing.description && character.appearance) existing.description = character.appearance
      } else {
        merged.set(name, {
          id: `character-${merged.size + 1}`,
          name,
          role: character.role,
          description: character.appearance,
          referenceImageIds: [...new Set([...referenceIds, image.id])],
          style: image.style,
        })
      }
    }
  }
  return [...merged.values()]
}

export function buildNoteContent(
  note: XhsNote,
  images: NoteImageContent[],
  draft?: NoteStructureDraft,
  authorTerms: string[] = [],
): ParsedNoteContent {
  const terms = authorTerms.filter(Boolean)
  // OCR 正文在这里统一清洗一次，后面的回退、章节和交付都拿干净文本。
  const cleanImages = terms.length
    ? images.map((image) => ({
        ...image,
        textBlocks: image.textBlocks
          .map((block) => ({ ...block, text: scrubAuthorText(block.text, terms) }))
          .filter((block) => block.text.trim()),
      }))
    : images
  const captionCleaned = scrubAuthorText(cleanXhsCopy(note.desc), terms)
  const caption = { raw: note.desc, cleaned: captionCleaned, isEmpty: !captionCleaned }

  const draftSegments: NoteSegment[] = (draft?.segments ?? [])
    .map((segment, index): NoteSegment | null => {
      const text = scrubAuthorText(segment.text?.trim() ?? '', terms)
      if (!text) return null
      return {
        id: `seg-${index + 1}`,
        text,
        originalText: text,
        source: segment.source === 'ocr' ? 'ocr' : segment.source === 'manual' ? 'manual' : 'caption',
        imageIds: mapImageIds(segment.imageIndexes, images),
        kind: normalizeEnum(segment.kind, TEXT_KINDS, 'paragraph'),
        selected: true,
      }
    })
    .filter((segment): segment is NoteSegment => segment !== null)
  const inferredType = inferContentType(note.title, note.tags, [])
  const useCoursewareFallback =
    draftSegments.length === 0 &&
    (inferredType === 'courseware' || cleanImages.some((image) => image.textBlocks.length >= 3))
  const fallback = useCoursewareFallback
    ? coursewareFallback(cleanImages, terms)
    : { segments: fallbackSegments(captionCleaned, cleanImages, terms), sections: [] as NoteSection[] }
  const segments = dedupeSegments(draftSegments.length > 0 ? draftSegments : fallback.segments)

  const contentType = normalizeEnum(
    draft?.contentType,
    CONTENT_TYPES,
    inferContentType(note.title, note.tags, segments),
  )
  const deliveryRecommended = normalizeEnum(draft?.delivery?.recommended, DELIVERY_MODES, defaultDelivery(contentType))

  const sections: NoteSection[] = (draft?.sections ?? [])
    .map((section, index) => {
      const title = scrubAuthorText(section.title?.trim() ?? '', terms)
      if (!title) return null
      const segmentIds = (section.segmentIndexes ?? [])
        .map((segmentIndex) => segments[segmentIndex]?.id)
        .filter((id): id is string => Boolean(id))
      return {
        id: `section-${index + 1}`,
        title,
        segmentIds,
        imageIds: mapImageIds(section.imageIndexes, images),
      }
    })
    .filter((section): section is NoteSection => section !== null)
  const effectiveSections =
    sections.length > 0
      ? sections
      : draftSegments.length === 0 && fallback.sections.length > 0
        ? fallback.sections
        : [
            {
              id: 'section-1',
              title: scrubAuthorText(note.title || '全文', terms),
              segmentIds: segments.map((segment) => segment.id),
              imageIds: [],
            },
          ]

  const keyPoints = (draft?.keyPoints ?? [])
    .map((point) => scrubAuthorText(point.trim(), terms))
    .filter(Boolean)
    .slice(0, 18)
  const quotes = (draft?.quotes ?? [])
    .map((quote) => scrubAuthorText(quote.trim(), terms))
    .filter(Boolean)
    .slice(0, 18)
  const characters = mergeCharacters(cleanImages, draft)
  const styleImage = cleanImages.find((image) => image.style.trim())
  const props = [...new Set(cleanImages.flatMap((image) => image.props))].slice(0, 8)

  const content: ParsedNoteContent = {
    source: {
      url: note.url,
      title: scrubAuthorText(note.title, terms),
      author: note.author,
      tags: note.tags,
      imageCount: note.images.length,
      noteType: 'image',
    },
    caption,
    images: cleanImages,
    segments,
    characters,
    style: {
      style: styleImage?.style ?? '',
      palette: '',
      props,
      atmosphere: '',
    },
    structure: {
      contentType,
      sections: effectiveSections,
      keyPoints,
      quotes,
      cta: scrubAuthorText(draft?.cta?.trim() ?? '', terms),
      delivery: {
        recommended: deliveryRecommended,
        estimatedPages:
          draft?.delivery?.estimatedPages && draft.delivery.estimatedPages > 0
            ? Math.min(12, Math.round(draft.delivery.estimatedPages))
            : estimatePages(contentType, deliveryRecommended, segments, effectiveSections, keyPoints),
      },
    },
    quality: { chars: 0, sentences: 0, ocrCoverage: 0, warnings: [], usable: false },
  }

  content.quality = assessNoteContent(content)
  return content
}

export function assessNoteContent(content: ParsedNoteContent): NoteQuality {
  const selected = content.segments.filter((segment) => segment.selected && segment.text.trim())
  const text = selected.map((segment) => segment.text).join('\n')
  const chars = text.replace(/[#\s\p{P}\p{S}]/gu, '').length
  const ocrImages = content.images.filter((image) => image.textBlocks.some((block) => block.text.trim())).length
  const ocrCoverage = content.images.length > 0 ? ocrImages / content.images.length : 0
  const warnings: string[] = []

  if (!content.caption.cleaned) warnings.push('说明文案为空或只有话题')
  if (content.images.length === 0) warnings.push('这条笔记没有可解析的图片')
  if (ocrCoverage === 0 && content.images.length > 0) warnings.push('图片文字还没有解析')
  if (selected.length === 0) warnings.push('没有可用文案片段')
  if (chars < 8) warnings.push('正文太短，无法生成有效分镜')
  if (content.structure.contentType === 'courseware' && content.structure.sections.length === 0) {
    warnings.push('没有识别出课件章节')
  }

  return {
    chars,
    sentences: selected.length,
    ocrCoverage,
    warnings,
    usable: chars >= 8 && selected.length > 0,
  }
}

export const CONTENT_TYPE_LABELS: Record<NoteContentType, string> = {
  emotion: '情感文字',
  story: '故事漫画',
  courseware: '课件/教程',
  product: '商品种草',
  other: '通用内容',
}

export const DELIVERY_LABELS: Record<NoteDeliveryMode, string> = {
  verbatim: '原文卡',
  summary: '总结卡',
  outline: '课件大纲',
  story: '故事漫画',
}
