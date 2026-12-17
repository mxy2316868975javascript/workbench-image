/** 链接拆解仓储：草稿整条存，作品信息和分析都在 draft 里；读取时做一次清洗。 */

import { isNoiseCoverLine } from '../link/cover-brief.ts'
import type { TextVerifyResult } from '../link/text-compare.ts'
import {
  DEFAULT_GENERATION_CONFIG,
  type GenerationConfig,
  type LinkAnalysis,
  type LinkCoverBrief,
  type LinkCoverDetection,
  type LinkCoverLine,
  type LinkCoverLineRole,
  type LinkCoverMode,
  type LinkDraft,
  type LinkImagePlan,
  type LinkImageRole,
  type LinkPageStructure,
  type LinkSource,
  type LinkTranslation,
} from '../link/types.ts'
import type { ParsedNoteContent } from '../noteContent.ts'
import { getDB } from './core.ts'
import type { LinkProjectRecord } from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function sanitizeSource(value: unknown): LinkSource | null {
  if (!isRecord(value)) return null
  if (value.platform !== 'xhs' && value.platform !== 'douyin') return null
  const stats = isRecord(value.stats) ? value.stats : {}
  return {
    platform: value.platform,
    url: readString(value.url),
    resolvedUrl: readString(value.resolvedUrl),
    contentId: readString(value.contentId),
    title: readString(value.title),
    author: readString(value.author),
    authorId: readString(value.authorId),
    publishedAt: readString(value.publishedAt),
    stats: {
      likes: typeof stats.likes === 'number' ? stats.likes : null,
      collects: typeof stats.collects === 'number' ? stats.collects : null,
      comments: typeof stats.comments === 'number' ? stats.comments : null,
      shares: typeof stats.shares === 'number' ? stats.shares : null,
    },
    tags: readStringArray(value.tags).slice(0, 12),
    caption: readString(value.caption).slice(0, 5_000),
    imageUrls: readStringArray(value.imageUrls),
    coverUrl: readString(value.coverUrl),
    videoUrl: readString(value.videoUrl),
  }
}

function sanitizeAnalysis(value: unknown): LinkAnalysis | null {
  if (!isRecord(value)) return null
  return {
    summary: readString(value.summary),
    insights: readStringArray(value.insights),
    source: value.source === 'llm' ? 'llm' : 'rules',
    model: readString(value.model),
    createdAt: readString(value.createdAt),
  }
}

function sanitizeNoteContent(value: unknown): ParsedNoteContent | null {
  if (!isRecord(value)) return null
  const content = value as unknown as ParsedNoteContent
  const images = Array.isArray(content.images) ? content.images.map((image) => ({ ...image, dataUrl: '' })) : []
  const caption = isRecord(content.caption) ? { cleaned: readString(content.caption.cleaned) } : { cleaned: '' }
  const segments = Array.isArray(content.segments)
    ? content.segments.map((segment) => {
        const item: Record<string, unknown> = { ...segment }
        delete item.originalText
        delete item.imageIds
        return item
      })
    : []
  const rest: Record<string, unknown> = { ...value }
  delete rest.source
  delete rest.style
  return { ...rest, caption, images, segments } as unknown as ParsedNoteContent
}

function sanitizeStructure(value: unknown, textLineCount: number): LinkPageStructure | undefined {
  if (!isRecord(value)) return undefined
  const layout = readString(value.layout).trim().slice(0, 80)
  const textPlacement = readString(value.textPlacement).trim().slice(0, 200)
  if (!layout || !textPlacement || !Array.isArray(value.panels)) return undefined
  const panels: LinkPageStructure['panels'] = []
  for (const item of value.panels.slice(0, 10)) {
    if (!isRecord(item)) continue
    const position = readString(item.position).trim().slice(0, 40)
    const content = readString(item.content).trim().slice(0, 300)
    if (!position || !content) continue
    const rawIndexes = Array.isArray(item.textLineIndexes) ? item.textLineIndexes.map((entry) => Number(entry)) : []
    const textLineIndexes = [
      ...new Set(rawIndexes.filter((entry) => Number.isInteger(entry) && entry >= 0 && entry < textLineCount)),
    ].sort((left, right) => left - right)
    panels.push({ position, content, textLineIndexes })
  }
  if (panels.length === 0) return undefined
  const declared = Number(value.panelCount)
  if (Number.isFinite(declared) && Math.trunc(declared) !== panels.length) return undefined
  return { layout, panelCount: panels.length, panels, textPlacement }
}

export const LINK_SCHEMA_VERSION = 2

function sanitizeImagePlan(value: unknown): LinkImagePlan[] {
  if (!Array.isArray(value)) return []
  const plans: LinkImagePlan[] = []
  const seenIndexes = new Set<number>()
  for (const item of value) {
    if (!isRecord(item)) continue
    const index = Number(item.index)
    if (!Number.isFinite(index) || index < 0) continue
    const outputIndex = Math.trunc(index)
    if (seenIndexes.has(outputIndex)) continue
    seenIndexes.add(outputIndex)
    // generating 是内存态，页面刷新/崩溃后不应继续显示“生成中”；恢复成待生成。
    const status = item.status === 'sample' || item.status === 'done' || item.status === 'error' ? item.status : 'idle'
    const textLines = readStringArray(item.textLines)
      .filter((line) => line.trim() && !isNoiseCoverLine(line))
      .slice(0, 40)
    const structure = sanitizeStructure(item.structure, textLines.length)
    const role: LinkImageRole =
      item.role === 'cover' || item.role === 'page' ? item.role : outputIndex === 0 ? 'cover' : 'page'
    const rawSourceIndex = item.sourceIndex
    const sourceIndex =
      rawSourceIndex === null
        ? null
        : Number.isInteger(Number(rawSourceIndex)) && Number(rawSourceIndex) >= 0
          ? Number(rawSourceIndex)
          : outputIndex
    plans.push({
      index: outputIndex,
      role,
      sourceIndex,
      sourceUrl: readString(item.sourceUrl),
      illustration: readString(item.illustration),
      textLines,
      ...(structure ? { structure } : {}),
      imageId: readString(item.imageId) || null,
      status,
    })
  }
  return plans.sort((a, b) => a.index - b.index)
}

function sanitizeCoverDetection(value: unknown): LinkCoverDetection | null {
  if (!isRecord(value)) return null
  if (value.mode !== 'first-image-cover' && value.mode !== 'extra-cover') return null
  const mode = value.mode as LinkCoverMode
  const source = value.source === 'manual' ? 'manual' : 'auto'
  const confidence = Number(value.confidence)
  return {
    mode,
    source,
    reason: readString(value.reason).slice(0, 300),
    ...(Number.isFinite(confidence) ? { confidence: Math.min(1, Math.max(0, confidence)) } : {}),
    contentVersion: readString(value.contentVersion),
  }
}

function sanitizeTranslation(value: unknown): LinkTranslation | null {
  if (!isRecord(value)) return null
  const paragraphs = Array.isArray(value.paragraphs)
    ? value.paragraphs
        .filter(isRecord)
        .map((item) => ({ id: readString(item.id), text: readString(item.text) }))
        .filter((item) => item.id && item.text)
    : []
  const imageLines: Record<number, string[]> = {}
  if (isRecord(value.imageLines)) {
    for (const [key, lines] of Object.entries(value.imageLines)) {
      const index = Number(key)
      if (!Number.isFinite(index) || !Array.isArray(lines)) continue
      imageLines[index] = lines.filter((line): line is string => typeof line === 'string').slice(0, 40)
    }
  }
  const imageIllustrations: Record<number, string> = {}
  if (isRecord(value.imageIllustrations)) {
    for (const [key, text] of Object.entries(value.imageIllustrations)) {
      const index = Number(key)
      if (!Number.isFinite(index)) continue
      const illustration = readString(text).slice(0, 600)
      if (illustration) imageIllustrations[index] = illustration
    }
  }
  return {
    title: readString(value.title),
    paragraphs,
    tags: readStringArray(value.tags).slice(0, 12),
    summary: readString(value.summary),
    insights: readStringArray(value.insights).slice(0, 8),
    imageLines,
    imageIllustrations,
  }
}

function sanitizeSampleCheck(value: unknown): TextVerifyResult | null {
  if (!isRecord(value)) return null
  const mismatched = Array.isArray(value.mismatched)
    ? value.mismatched
        .filter(isRecord)
        .map((item) => ({ expected: readString(item.expected), actual: readString(item.actual) }))
        .filter((item) => item.expected || item.actual)
        .slice(0, 40)
    : []
  return {
    matched: value.matched === true,
    missing: readStringArray(value.missing).slice(0, 40),
    extra: readStringArray(value.extra).slice(0, 40),
    mismatched,
  }
}

function sanitizeGenerationConfig(value: unknown): GenerationConfig {
  if (!isRecord(value)) return { ...DEFAULT_GENERATION_CONFIG }
  return {
    styleNote: readString(value.styleNote).slice(0, 200),
    useReference: value.useReference === true,
    coverUseReference: value.coverUseReference !== false,
    size: readString(value.size) || DEFAULT_GENERATION_CONFIG.size,
    signature: typeof value.signature === 'string' ? value.signature.slice(0, 40) : DEFAULT_GENERATION_CONFIG.signature,
  }
}

function sanitizeCoverLines(value: unknown): LinkCoverLine[] {
  if (!Array.isArray(value)) return []
  const roles: LinkCoverLineRole[] = ['title', 'subtitle', 'series', 'badge', 'other']
  const lines: LinkCoverLine[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const text = readString(item.text).trim().slice(0, 40)
    if (!text || isNoiseCoverLine(text)) continue
    const role = roles.includes(item.role as LinkCoverLineRole) ? (item.role as LinkCoverLineRole) : 'other'
    lines.push({ role, text, fromSource: item.fromSource === true })
    if (lines.length >= 6) break
  }
  return lines
}

function sanitizeCoverSource(value: unknown): LinkDraft['coverSource'] {
  if (!isRecord(value)) return null
  const ocrVersion = readString(value.ocrVersion)
  return {
    lines: readStringArray(value.lines).slice(0, 40),
    illustration: readString(value.illustration).slice(0, 600),
    ...(ocrVersion ? { ocrVersion } : {}),
  }
}

function sanitizeCoverBrief(value: unknown): LinkCoverBrief | null {
  if (!isRecord(value)) return null
  const titles = readStringArray(value.titles)
    .map((title) => title.trim())
    .filter(Boolean)
    .slice(0, 3)
  if (titles.length === 0) return null
  const rawSelected = value.selectedTitle
  let selectedTitle: number | null = 0
  if (rawSelected === null || rawSelected === -1) {
    selectedTitle = null
  } else if (rawSelected !== undefined) {
    const selected = Number(rawSelected)
    if (Number.isFinite(selected)) selectedTitle = Math.min(Math.max(0, Math.trunc(selected)), titles.length - 1)
  }
  return {
    titles,
    coverLine: readString(value.coverLine).slice(0, 40),
    coverLines: sanitizeCoverLines(value.coverLines),
    coverVisual: readString(value.coverVisual).slice(0, 400),
    hook: readString(value.hook).slice(0, 200),
    caption: readStringArray(value.caption).slice(0, 4),
    cta: readString(value.cta).slice(0, 200),
    tags: readStringArray(value.tags).slice(0, 8),
    selectedTitle,
  }
}

function sanitizeDraft(value: unknown): LinkDraft | null {
  if (!isRecord(value)) return null
  const id = readString(value.id)
  if (!id) return null
  const platform = value.platform === 'xhs' || value.platform === 'douyin' ? value.platform : null
  const source = sanitizeSource(value.source)
  return {
    id,
    projectName: readString(value.projectName).slice(0, 80),
    generationConfig: sanitizeGenerationConfig(value.generationConfig),
    platform,
    url: readString(value.url),
    source,
    analysis: sanitizeAnalysis(value.analysis),
    noteContent: sanitizeNoteContent(value.noteContent),
    authorTerms: readStringArray(value.authorTerms).slice(0, 20),
    coverBrief: sanitizeCoverBrief(value.coverBrief),
    coverVersion: readString(value.coverVersion),
    confirmedCoverVersion: readString(value.confirmedCoverVersion),
    coverSource: sanitizeCoverSource(value.coverSource),
    coverDetection: sanitizeCoverDetection(value.coverDetection),
    noteVisionVersion: readString(value.noteVisionVersion),
    imagePlan: sanitizeImagePlan(value.imagePlan),
    enImagePlan: sanitizeImagePlan(value.enImagePlan),
    translation: sanitizeTranslation(value.translation),
    translationVersion: readString(value.translationVersion),
    sampleVersion: readString(value.sampleVersion),
    confirmedSampleVersion: readString(value.confirmedSampleVersion),
    enSampleVersion: readString(value.enSampleVersion),
    confirmedEnSampleVersion: readString(value.confirmedEnSampleVersion),
    sampleCheck: sanitizeSampleCheck(value.sampleCheck),
    enSampleCheck: sanitizeSampleCheck(value.enSampleCheck),
    warnings: readStringArray(value.warnings).slice(0, 20),
    contentVersion: readString(value.contentVersion),
    analysisVersion: readString(value.analysisVersion),
    confirmedVersion: readString(value.confirmedVersion),
    previewedAt: readString(value.previewedAt),
    enPreviewedAt: readString(value.enPreviewedAt),
    createdAt: readString(value.createdAt) || new Date().toISOString(),
    updatedAt: readString(value.updatedAt) || new Date().toISOString(),
  }
}

export function sanitizeLinkProject(value: unknown): LinkProjectRecord | null {
  if (!isRecord(value)) return null
  const draft = sanitizeDraft(value.draft)
  if (!draft) return null
  return {
    id: readString(value.id) || draft.id,
    platform: draft.platform,
    url: draft.url,
    title: draft.projectName || draft.source?.title || readString(value.title) || '',
    author: draft.source?.author ?? '',
    createdAt: Number(value.createdAt) || Date.parse(draft.createdAt) || Date.now(),
    updatedAt: Number(value.updatedAt) || Date.now(),
    schemaVersion: Number(value.schemaVersion) || 1,
    draft,
  }
}

export async function listLinkProjects(): Promise<LinkProjectRecord[]> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('linkProjects', 'by-updated')
  return rows
    .map((row) => sanitizeLinkProject(row))
    .filter((row): row is LinkProjectRecord => row !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getLinkProject(id: string): Promise<LinkProjectRecord | null> {
  const db = await getDB()
  return sanitizeLinkProject(await db.get('linkProjects', id))
}

export async function saveLinkProject(draft: LinkDraft): Promise<LinkProjectRecord> {
  const now = Date.now()
  const record: LinkProjectRecord = {
    id: draft.id,
    platform: draft.platform,
    url: draft.url,
    title: draft.projectName || draft.source?.title || '',
    author: draft.source?.author ?? '',
    createdAt: Date.parse(draft.createdAt) || now,
    updatedAt: now,
    schemaVersion: LINK_SCHEMA_VERSION,
    draft: { ...draft, updatedAt: new Date(now).toISOString() },
  }
  const db = await getDB()
  await db.put('linkProjects', record)
  return record
}

/** 只改项目名，不动 updatedAt，避免改名改变去重排序。 */
export async function renameLinkProject(id: string, name: string): Promise<void> {
  const db = await getDB()
  const record = await db.get('linkProjects', id)
  if (!record) return
  const projectName = name.slice(0, 80)
  await db.put('linkProjects', {
    ...record,
    title: projectName || record.draft.source?.title || '',
    draft: { ...record.draft, projectName },
  })
}

export async function deleteLinkProjects(ids: string[]): Promise<void> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return
  const db = await getDB()
  const tx = db.transaction('linkProjects', 'readwrite')
  for (const id of unique) await tx.store.delete(id)
  await tx.done
}
