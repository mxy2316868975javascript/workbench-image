/** 双格重绘历史记录：任务级完整快照（草稿 JSON + 图片所属 draftId）与列表摘要。 */

import { linkProjectKey } from '../link/project-key.ts'
import type { LinkSource } from '../link/types.ts'
import { isLegacyTextDraft, normalizeDraft, type RedrawDraft } from './draft.ts'

export type RedrawHistoryAction =
  | 'created'
  | 'question'
  | 'parsed'
  | 'generated'
  | 'cover'
  | 'cleared'
  | 'exported'
  | 'edited'

export const HISTORY_ACTION_LABELS: Record<RedrawHistoryAction, string> = {
  created: '新建工作流',
  question: '一句话起稿',
  parsed: '解析完成',
  generated: '生成完成',
  cover: '封面已生成',
  cleared: '已清空成图',
  exported: '已导出',
  edited: '已编辑',
}

export interface RedrawHistoryExport {
  filename: string
  exportedAt: string
}

export interface RedrawHistorySummary {
  id: string
  imageDraftId: string
  title: string
  author: string
  platform: LinkSource['platform'] | ''
  inputType: 'link' | 'question' | ''
  url: string
  contentId: string
  /** 同链接去重键：platform+contentId > platform+resolvedUrl > platform+url */
  linkKey?: string
  totalImages: number
  generatedImages: number
  composedImages: number
  coverGenerated: boolean
  hasPublish: boolean
  characterRefCount: number
  lastAction: RedrawHistoryAction
  lastExport: RedrawHistoryExport | null
  createdAt: number
  updatedAt: number
}

export interface RedrawHistoryRecord {
  id: string
  schemaVersion: 1
  imageDraftId: string
  createdAt: number
  updatedAt: number
  summary: RedrawHistorySummary
  draft: RedrawDraft
}

export interface HistorySnapshotCounts {
  generatedImages: number
  composedImages: number
  coverGenerated: boolean
  characterRefCount: number
  lastAction: RedrawHistoryAction
}

export interface HistorySummaryInput {
  id: string
  imageDraftId: string
  createdAt: number
  updatedAt: number
  draft: RedrawDraft
  counts: HistorySnapshotCounts
  lastExport?: RedrawHistoryExport | null
}

export function isHistoryAction(value: unknown): value is RedrawHistoryAction {
  return typeof value === 'string' && value in HISTORY_ACTION_LABELS
}

export function historyTitleOf(draft: RedrawDraft): string {
  const sourceTitle = draft.source?.title?.trim()
  if (sourceTitle) return sourceTitle
  const question = typeof draft.question === 'string' ? draft.question.trim() : ''
  if (question) {
    const chars = Array.from(question)
    return chars.length > 40 ? `${chars.slice(0, 40).join('')}…` : question
  }
  const first = draft.copy.find((item) => item.top.trim() || item.bottom.trim())
  return first?.top.trim() || first?.bottom.trim() || '未命名工作流'
}

/** 同链接历史记录匹配键；无 source 的提问/文章记录返回空字符串，不参与去重。 */
export function historyLinkKeyOf(draft: Pick<RedrawDraft, 'url' | 'source'>): string {
  const source = draft.source
  if (!source?.platform) return ''
  return linkProjectKey({
    platform: source.platform,
    contentId: source.contentId,
    resolvedUrl: source.resolvedUrl,
    url: source.url || draft.url || '',
  })
}

export function historyRecordDraftId(record: Pick<RedrawHistoryRecord, 'imageDraftId' | 'draft'>): string {
  return record.imageDraftId || record.draft.draftId || ''
}

export interface HistoryDedupePlan {
  keepIds: string[]
  removeIds: string[]
  removeDraftIds: string[]
}

function historyCompleteness(record: RedrawHistoryRecord): number {
  return (
    record.summary.composedImages * 100 +
    record.summary.generatedImages * 10 +
    (record.summary.coverGenerated ? 5 : 0) +
    (record.summary.hasPublish ? 2 : 0)
  )
}

/** 按链接分组：当前工作区记录优先保留，否则保留最近更新（同时间保留内容更完整）的一条。 */
export function planRedrawHistoryDedupe(
  records: RedrawHistoryRecord[],
  options: { preferId?: string } = {},
): HistoryDedupePlan {
  const groups = new Map<string, RedrawHistoryRecord[]>()
  const keep = new Set<string>()
  for (const record of records) {
    const key = historyLinkKeyOf(record.draft)
    if (!key) {
      keep.add(record.id)
      continue
    }
    const group = groups.get(key) ?? []
    group.push(record)
    groups.set(key, group)
  }
  for (const group of groups.values()) {
    if (group.length === 1) {
      keep.add(group[0]?.id ?? '')
      continue
    }
    const preferred = options.preferId ? group.find((item) => item.id === options.preferId) : undefined
    const winner =
      preferred ??
      [...group].sort(
        (a, b) =>
          b.updatedAt - a.updatedAt || historyCompleteness(b) - historyCompleteness(a) || b.createdAt - a.createdAt,
      )[0]
    if (winner) keep.add(winner.id)
  }
  const removeIds: string[] = []
  const keepDraftIds = new Set<string>()
  for (const record of records) {
    const id = record.id
    if (keep.has(id)) {
      const draftId = historyRecordDraftId(record)
      if (draftId) keepDraftIds.add(draftId)
    }
  }
  const removeDraftIds = new Set<string>()
  for (const record of records) {
    if (keep.has(record.id)) continue
    removeIds.push(record.id)
    const draftId = historyRecordDraftId(record)
    if (draftId && !keepDraftIds.has(draftId)) removeDraftIds.add(draftId)
  }
  return {
    keepIds: records.filter((record) => keep.has(record.id)).map((record) => record.id),
    removeIds,
    removeDraftIds: [...removeDraftIds],
  }
}

export function createHistoryIdentity(): { historyId: string; draftId: string } {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `h-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return { historyId: raw, draftId: `redraw:${raw}` }
}

export function buildHistorySummary(input: HistorySummaryInput): RedrawHistorySummary {
  const { draft, counts } = input
  return {
    id: input.id,
    imageDraftId: input.imageDraftId,
    title: historyTitleOf(draft),
    author: draft.source?.author?.trim() ?? '',
    platform: draft.source?.platform ?? '',
    inputType: draft.source ? 'link' : draft.question?.trim() ? 'question' : '',
    url: draft.source?.url || draft.url || '',
    contentId: draft.source?.contentId ?? '',
    linkKey: historyLinkKeyOf(draft),
    totalImages: draft.copy.length,
    generatedImages: Math.max(0, Math.min(draft.copy.length, Math.round(counts.generatedImages))),
    composedImages: Math.max(0, Math.min(draft.copy.length, Math.round(counts.composedImages))),
    coverGenerated: counts.coverGenerated,
    hasPublish: Boolean(draft.publish),
    characterRefCount: Math.max(0, Math.round(counts.characterRefCount)),
    lastAction: counts.lastAction,
    lastExport: input.lastExport ?? null,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  }
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function readNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function sanitizeLastExport(value: unknown): RedrawHistoryExport | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const filename = readString(record.filename)
  const exportedAt = readString(record.exportedAt)
  return filename && exportedAt ? { filename, exportedAt } : null
}

function sanitizeSummary(
  value: unknown,
  draft: RedrawDraft,
  id: string,
  imageDraftId: string,
  createdAt: number,
  updatedAt: number,
) {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const base = buildHistorySummary({
    id,
    imageDraftId,
    createdAt,
    updatedAt,
    draft,
    counts: {
      generatedImages: 0,
      composedImages: 0,
      coverGenerated: false,
      characterRefCount: 0,
      lastAction: 'parsed',
    },
  })
  return {
    ...base,
    id,
    imageDraftId: readString(record.imageDraftId, base.imageDraftId) || base.imageDraftId,
    title: readString(record.title, base.title) || base.title,
    author: readString(record.author, base.author),
    platform: record.platform === 'xhs' || record.platform === 'douyin' ? record.platform : base.platform,
    inputType:
      record.inputType === 'link' || record.inputType === 'question' || record.inputType === ''
        ? record.inputType
        : base.inputType,
    url: readString(record.url, base.url),
    contentId: readString(record.contentId, base.contentId),
    linkKey: base.linkKey || readString(record.linkKey),
    totalImages: Math.max(0, readNumber(record.totalImages, base.totalImages)),
    generatedImages: Math.max(0, readNumber(record.generatedImages, 0)),
    composedImages: Math.max(0, readNumber(record.composedImages, 0)),
    coverGenerated: record.coverGenerated === true,
    hasPublish: record.hasPublish === true || base.hasPublish,
    characterRefCount: Math.max(0, readNumber(record.characterRefCount, 0)),
    lastAction: isHistoryAction(record.lastAction) ? record.lastAction : 'edited',
    lastExport: sanitizeLastExport(record.lastExport),
    createdAt,
    updatedAt,
  }
}

/** 已下线的「贴文案」和「贴链接提炼」历史任务：草稿带 textSource 或摘要标为 text。 */
export function isLegacyRedrawRecord(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const record = raw as Record<string, unknown>
  const summary =
    record.summary && typeof record.summary === 'object' && !Array.isArray(record.summary)
      ? (record.summary as Record<string, unknown>)
      : null
  return summary?.inputType === 'text' || isLegacyTextDraft(record.draft)
}

/** 读库时清洗整条记录：草稿走 normalizeDraft，摘要字段缺失时按草稿补默认值。 */
export function sanitizeHistoryRecord(raw: unknown): RedrawHistoryRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const id = readString(record.id).trim()
  if (!id) return null
  const draft = normalizeDraft(record.draft)
  draft.historyId = id
  const imageDraftId = readString(record.imageDraftId).trim() || draft.draftId
  draft.draftId = imageDraftId
  const draftUpdated = Date.parse(draft.updatedAt)
  const createdAt = readNumber(record.createdAt, Number.isFinite(draftUpdated) ? draftUpdated : 0)
  const updatedAt = readNumber(record.updatedAt, createdAt)
  const summary = sanitizeSummary(record.summary, draft, id, imageDraftId, createdAt, updatedAt)
  return { id, schemaVersion: 1, imageDraftId, createdAt, updatedAt, summary, draft }
}

export function sortHistorySummaries(items: RedrawHistorySummary[]): RedrawHistorySummary[] {
  return [...items].sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt)
}
