/**
 * 创作台当前会话的纯快照层：只做数据收窄、图片去重和恢复提示，不碰 IndexedDB。
 * 图片本体由 labSession 仓储单独存 Blob；这里只保留图片元数据和 index。
 */
import {
  type ComicDraft,
  type ComicPanelDraft,
  createDefaultComicDraft,
  DEFAULT_TITLE_FONT,
  sanitizeComicDraft,
} from '../../lib/comic.ts'
import type { ProjectRecord } from '../../lib/db/types.ts'
import {
  assessNoteContent,
  type NoteDeliveryMode,
  type NoteImageCharacter,
  type NoteImageContent,
  type NoteImageRole,
  type NoteTextBlock,
  type NoteTextKind,
  type ParsedNoteContent,
} from '../../lib/noteContent.ts'
import type { NoteVisionResult } from '../../lib/noteVision.ts'
import type { XhsNote } from '../../lib/xhs.ts'
import type { LabStoryboardResult } from './useLabFlowStore.ts'
import { LAB_NODE_IDS, type LabFlowState, type LabNodeId, sanitizeLabFlow } from './workflow/model.ts'

export const LAB_SESSION_VERSION = 1

const DELIVERY_MODES: NoteDeliveryMode[] = ['verbatim', 'summary', 'outline', 'story']
const IMAGE_ROLES: NoteImageRole[] = ['cover', 'slide', 'photo', 'screenshot', 'other']
const IMAGE_CHARACTER_ROLES = ['protagonist', 'supporting', 'narrator'] as const
const TEXT_KINDS: NoteTextKind[] = ['title', 'heading', 'bullet', 'paragraph', 'quote', 'other']

export interface LabSessionImagePayload {
  id: string
  index: number
  dataUrl: string
}

type PersistedImage = Omit<NoteImageContent, 'dataUrl'>
type PersistedNote = Omit<XhsNote, 'images'> & { imageCount: number }
type PersistedVision = Omit<NoteVisionResult, 'images'> & { images: PersistedImage[] }
type PersistedContent = Omit<ParsedNoteContent, 'images'> & { images: PersistedImage[] }

export interface LabSessionSnapshot {
  version: number
  link: string
  note: PersistedNote | null
  vision: PersistedVision | null
  content: PersistedContent | null
  selectedCardId: string | null
  selectedCandidateId: string | null
  characterSkipped: boolean
  characterDirty: boolean
  delivery: NoteDeliveryMode
  styleOverride: string
  negativeOverride: string
  manualCopy: string
  manualSource: boolean
  warnings: string[]
  storyboard: LabStoryboardResult | null
  project: ProjectRecord | null
  savedReferences: number
  referenceFailures: number
  flow: LabFlowState
}

/** encode 需要的最小状态；LabFlowStore 在结构上满足它，避免快照层反向依赖 store。 */
export interface LabSessionSource {
  link: string
  note: XhsNote | null
  vision: NoteVisionResult | null
  content: ParsedNoteContent | null
  selectedCardId: string | null
  selectedCandidateId: string | null
  characterSkipped: boolean
  characterDirty: boolean
  delivery: NoteDeliveryMode
  styleOverride: string
  negativeOverride: string
  manualCopy: string
  manualSource: boolean
  warnings: string[]
  storyboard: LabStoryboardResult | null
  project: ProjectRecord | null
  savedReferences: number
  referenceFailures: number
  flow: LabFlowState
}

export interface EncodedLabSession {
  snapshot: LabSessionSnapshot
  images: LabSessionImagePayload[]
  /** 用于判断 note 图片是否变化，普通文本编辑不需要重写 Blob。 */
  note: XhsNote | null
  hasData: boolean
}

export interface StoredLabSession {
  schemaVersion: number
  updatedAt: number
  snapshot: unknown
  images: LabSessionImagePayload[]
}

export interface LabSessionPatch {
  link: string
  note: XhsNote | null
  vision: NoteVisionResult | null
  content: ParsedNoteContent | null
  selectedCardId: string | null
  selectedCandidateId: string | null
  characterSkipped: boolean
  characterDirty: boolean
  delivery: NoteDeliveryMode
  styleOverride: string
  negativeOverride: string
  manualCopy: string
  manualSource: boolean
  warnings: string[]
  storyboard: LabStoryboardResult | null
  project: ProjectRecord | null
  savedReferences: number
  referenceFailures: number
  flow: LabFlowState
  error: null
  notice: string
  running: null
  pickerOpen: false
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asInteger(value: unknown, fallback = 0): number {
  return Math.max(0, Math.round(asNumber(value, fallback)))
}

function asEnum<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === 'string' && options.includes(value as T) ? (value as T) : fallback
}

function stripImageData(image: NoteImageContent): PersistedImage {
  return {
    id: image.id,
    index: image.index,
    role: image.role,
    textBlocks: image.textBlocks,
    description: image.description,
    characters: image.characters,
    style: image.style,
    props: image.props,
    confidence: image.confidence,
  }
}

function cleanPanel(panel: ComicPanelDraft): ComicPanelDraft {
  return { ...panel, selectedImage: null }
}

/** 草稿里可能藏着旧版内联大图；会话快照不需要这些字段。 */
function cleanStoryboardDraft(draft: ComicDraft): ComicDraft {
  return {
    ...draft,
    character: { ...draft.character, referenceDataUrl: null },
    titleFont: draft.titleFont.customDataUrl ? { ...DEFAULT_TITLE_FONT } : draft.titleFont,
    pages: draft.pages.map((page) => ({
      ...page,
      panels: [cleanPanel(page.panels[0]), cleanPanel(page.panels[1])],
    })),
  }
}

function encodeStoryboard(value: LabStoryboardResult | null): LabStoryboardResult | null {
  if (!value) return null
  const draft = sanitizeComicDraft(value.draft)
  if (!draft) return null
  return {
    plan: value.plan,
    draft: cleanStoryboardDraft(draft),
    pages: value.pages,
    panels: value.panels,
  }
}

function rawHasData(raw: Record<string, unknown>): boolean {
  if (asString(raw.link).trim() || asString(raw.manualCopy).trim()) return true
  if (asString(raw.styleOverride).trim() || asString(raw.negativeOverride).trim()) return true
  return Boolean(asRecord(raw.note) || asRecord(raw.content) || asRecord(raw.storyboard) || asRecord(raw.project))
}

export function encodeLabSession(state: LabSessionSource): EncodedLabSession {
  const noteImages = state.note?.images ?? []
  const images: LabSessionImagePayload[] = noteImages.map((dataUrl, index) => ({
    id: `note-image-${index + 1}`,
    index,
    dataUrl,
  }))
  const note: PersistedNote | null = state.note
    ? {
        url: state.note.url,
        title: state.note.title,
        desc: state.note.desc,
        author: state.note.author,
        tags: state.note.tags,
        imageCount: noteImages.length,
      }
    : null
  const vision: PersistedVision | null = state.vision
    ? {
        images: state.vision.images.map(stripImageData),
        warnings: state.vision.warnings,
      }
    : null
  const content: PersistedContent | null = state.content
    ? {
        ...state.content,
        images: state.content.images.map(stripImageData),
      }
    : null

  const snapshot: LabSessionSnapshot = {
    version: LAB_SESSION_VERSION,
    link: state.link,
    note,
    vision,
    content,
    selectedCardId: state.selectedCardId,
    selectedCandidateId: state.selectedCandidateId,
    characterSkipped: state.characterSkipped,
    characterDirty: state.characterDirty,
    delivery: state.delivery,
    styleOverride: state.styleOverride,
    negativeOverride: state.negativeOverride,
    manualCopy: state.manualCopy,
    manualSource: state.manualSource,
    warnings: state.warnings,
    storyboard: encodeStoryboard(state.storyboard),
    project: state.project,
    savedReferences: state.savedReferences,
    referenceFailures: state.referenceFailures,
    flow: state.flow,
  }

  return {
    snapshot,
    images,
    note: state.note,
    hasData: rawHasData(snapshot as unknown as Record<string, unknown>),
  }
}

function readTextBlocks(value: unknown): NoteTextBlock[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const raw = asRecord(item)
    const text = asString(raw?.text).trim()
    if (!text) return []
    return [{ type: asEnum(raw?.type, TEXT_KINDS, 'other'), text }]
  })
}

function readImageCharacters(value: unknown): NoteImageCharacter[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const raw = asRecord(item)
    const name = asString(raw?.name).trim()
    if (!name) return []
    const referenceIndexes = Array.isArray(raw?.referenceIndexes)
      ? raw.referenceIndexes.filter((index): index is number => typeof index === 'number' && Number.isFinite(index))
      : []
    return [
      {
        name,
        role: asEnum(raw?.role, IMAGE_CHARACTER_ROLES, 'supporting'),
        appearance: asString(raw?.appearance),
        referenceIndexes,
      },
    ]
  })
}

function readImages(value: unknown, dataUrlAt: (index: number) => string): NoteImageContent[] | null {
  if (!Array.isArray(value)) return null
  const images: NoteImageContent[] = []
  for (const item of value) {
    const raw = asRecord(item)
    if (!raw) return null
    const index = typeof raw.index === 'number' && Number.isInteger(raw.index) ? raw.index : -1
    if (index < 0) return null
    images.push({
      id: asString(raw.id) || `note-image-${index + 1}`,
      index,
      dataUrl: dataUrlAt(index),
      role: asEnum(raw.role, IMAGE_ROLES, 'other'),
      textBlocks: readTextBlocks(raw.textBlocks),
      description: asString(raw.description),
      characters: readImageCharacters(raw.characters),
      style: asString(raw.style),
      props: stringArray(raw.props),
      confidence: Math.min(1, Math.max(0, asNumber(raw.confidence))),
    })
  }
  return images
}

function readPersistedNote(value: unknown, dataUrlAt: (index: number) => string): XhsNote | null {
  const raw = asRecord(value)
  if (!raw) return null
  const imageCount = Math.min(18, asInteger(raw.imageCount))
  return {
    url: asString(raw.url),
    title: asString(raw.title),
    desc: asString(raw.desc),
    author: asString(raw.author),
    tags: stringArray(raw.tags),
    images: Array.from({ length: imageCount }, (_, index) => dataUrlAt(index)),
  }
}

function readVision(value: unknown, dataUrlAt: (index: number) => string): NoteVisionResult | null {
  if (value === null || value === undefined) return null
  const raw = asRecord(value)
  if (!raw) return null
  const images = readImages(raw.images, dataUrlAt)
  if (!images) return null
  return { images, warnings: stringArray(raw.warnings) }
}

function readContent(value: unknown, dataUrlAt: (index: number) => string): ParsedNoteContent | null {
  const raw = asRecord(value)
  if (!raw) return null
  if (!Array.isArray(raw.images) || !Array.isArray(raw.segments) || !Array.isArray(raw.characters)) return null
  if (!asRecord(raw.source) || !asRecord(raw.caption) || !asRecord(raw.style) || !asRecord(raw.structure)) {
    return null
  }
  const images = readImages(raw.images, dataUrlAt)
  if (!images) return null
  const content = { ...(raw as unknown as ParsedNoteContent), images }
  content.quality = assessNoteContent(content)
  return content
}

function readProject(value: unknown): ProjectRecord | null {
  const raw = asRecord(value)
  if (!raw) return null
  const id = nullableString(raw.id)
  const name = nullableString(raw.name)
  if (!id || !name) return null
  const createdAt = asNumber(raw.createdAt, Date.now())
  return {
    id,
    name,
    createdAt,
    updatedAt: asNumber(raw.updatedAt, createdAt),
    coverImageId: nullableString(raw.coverImageId),
    archived: raw.archived === 1 ? 1 : 0,
    schemaVersion: asInteger(raw.schemaVersion, 1),
  }
}

function readStoryboard(value: unknown): LabStoryboardResult | null {
  const raw = asRecord(value)
  if (!raw) return null
  const plan = asRecord(raw.plan)
  if (!plan || !Array.isArray(plan.pages)) return null
  const draft = sanitizeComicDraft(raw.draft)
  const panelFallback = plan.pages.reduce((sum, page) => {
    const panels = asRecord(page)?.panels
    return sum + (Array.isArray(panels) ? panels.length : 0)
  }, 0)
  return {
    plan: plan as unknown as LabStoryboardResult['plan'],
    draft: cleanStoryboardDraft(draft ?? createDefaultComicDraft()),
    pages: asInteger(raw.pages, plan.pages.length),
    panels: asInteger(raw.panels, panelFallback),
  }
}

function interruptedNodes(value: unknown): LabNodeId[] {
  const nodes = asRecord(asRecord(value)?.nodes)
  if (!nodes) return []
  return LAB_NODE_IDS.filter((node) => asRecord(nodes[node])?.status === 'running')
}

function formatRestoredAt(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '上次'
  try {
    return new Date(timestamp).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  } catch {
    return '上次'
  }
}

function missingImageCount(
  note: XhsNote | null,
  vision: NoteVisionResult | null,
  content: ParsedNoteContent | null,
): number {
  const indexes = new Set<number>()
  note?.images.forEach((dataUrl, index) => {
    if (!dataUrl) indexes.add(index)
  })
  for (const image of vision?.images ?? []) {
    if (!image.dataUrl) indexes.add(image.index)
  }
  for (const image of content?.images ?? []) {
    if (!image.dataUrl) indexes.add(image.index)
  }
  return indexes.size
}

export function decodeLabSession(stored: StoredLabSession): { patch: LabSessionPatch; notice: string } | null {
  if (stored.schemaVersion !== LAB_SESSION_VERSION) return null
  const raw = asRecord(stored.snapshot)
  if (!raw || raw.version !== LAB_SESSION_VERSION) return null
  if (!rawHasData(raw)) return null

  const byIndex = new Map(stored.images.map((image) => [image.index, image.dataUrl]))
  const dataUrlAt = (index: number) => byIndex.get(index) ?? ''

  const note = readPersistedNote(raw.note, dataUrlAt)
  const vision = readVision(raw.vision, dataUrlAt)
  const content = readContent(raw.content, dataUrlAt)
  const storyboard = readStoryboard(raw.storyboard)
  const project = readProject(raw.project)
  const flow = sanitizeLabFlow(raw.flow)

  const selectedCardId = nullableString(raw.selectedCardId)
  let selectedCandidateId = nullableString(raw.selectedCandidateId)
  if (selectedCardId) {
    selectedCandidateId = null
  } else if (selectedCandidateId && !content?.characters.some((item) => item.id === selectedCandidateId)) {
    selectedCandidateId = null
  }
  if (!selectedCardId && !selectedCandidateId && !asBoolean(raw.characterSkipped) && content?.characters[0]) {
    // 旧快照没有记录选择时，保持原解析默认候选，避免角色节点空着；明确跳过时不回填。
    selectedCandidateId = content.characters[0].id
  }

  const warnings = [
    ...stringArray(raw.warnings),
    ...(content?.quality.warnings ?? []),
    ...(vision?.warnings ?? []),
  ].filter((warning, index, list) => list.indexOf(warning) === index)
  const missing = missingImageCount(note, vision, content)
  const interrupted = interruptedNodes(raw.flow)
  const noticeParts = [`已恢复上次创作（${formatRestoredAt(stored.updatedAt)}）`]
  if (interrupted.length > 0) noticeParts.push('上次运行被刷新中断，请重新运行中断步骤')
  if (missing > 0) noticeParts.push(`${missing} 张配图未缓存，可重新解析`)

  return {
    patch: {
      link: asString(raw.link),
      note,
      vision,
      content,
      selectedCardId,
      selectedCandidateId,
      characterSkipped: asBoolean(raw.characterSkipped),
      characterDirty: asBoolean(raw.characterDirty),
      delivery: asEnum(raw.delivery, DELIVERY_MODES, 'verbatim'),
      styleOverride: asString(raw.styleOverride),
      negativeOverride: asString(raw.negativeOverride),
      manualCopy: asString(raw.manualCopy),
      manualSource: asBoolean(raw.manualSource),
      warnings,
      storyboard,
      project,
      savedReferences: asInteger(raw.savedReferences),
      referenceFailures: asInteger(raw.referenceFailures),
      flow,
      error: null,
      notice: noticeParts.join('；'),
      running: null,
      pickerOpen: false,
    },
    notice: noticeParts.join('；'),
  }
}
