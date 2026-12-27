/** 美甲工作台项目仓储：草稿整条存，读取时清洗并补齐槽位计划。 */

import { sanitizeNailConcept } from '../nail/concept.ts'
import { buildNailPlans, createNailDraft, mergeNailPlans } from '../nail/plan.ts'
import {
  DEFAULT_NAIL_SPEC,
  NAIL_LENGTHS,
  NAIL_PLATFORMS,
  NAIL_SHAPES,
  NAIL_SIZE_SYSTEMS,
  NAIL_SLOT_META,
} from '../nail/presets.ts'
import type {
  NailBatchInfo,
  NailCopy,
  NailDraft,
  NailMode,
  NailPlan,
  NailPlanStatus,
  NailPlatform,
  NailSlot,
  NailSourceSize,
  NailSpec,
} from '../nail/types.ts'
import { getDB } from './core.ts'
import type { NailProjectRecord } from './types'

export const NAIL_SCHEMA_VERSION = 1

const SHAPE_VALUES = new Set(NAIL_SHAPES.map((item) => item.value))
const LENGTH_VALUES = new Set(NAIL_LENGTHS.map((item) => item.value))
const SIZE_VALUES = new Set(NAIL_SIZE_SYSTEMS.map((item) => item.value))
const PLATFORM_VALUES = new Set(NAIL_PLATFORMS.map((item) => item.id))
const STATUS_VALUES = new Set<NailPlanStatus>(['pending', 'generating', 'done', 'error'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, fallback = '', maxLength = 2_000): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : fallback
}

function readNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function readStringArray(value: unknown, max = 12): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    result.push(text)
    if (result.length >= max) break
  }
  return result
}

function sanitizeSpec(value: unknown): NailSpec {
  const record = isRecord(value) ? value : {}
  const shape = readString(record.shape, DEFAULT_NAIL_SPEC.shape, 40)
  const length = readString(record.length, DEFAULT_NAIL_SPEC.length, 40)
  const sizeSystem = readString(record.sizeSystem, DEFAULT_NAIL_SPEC.sizeSystem, 40)
  return {
    shape: SHAPE_VALUES.has(shape) ? shape : DEFAULT_NAIL_SPEC.shape,
    length: LENGTH_VALUES.has(length) ? length : DEFAULT_NAIL_SPEC.length,
    sizeSystem: SIZE_VALUES.has(sizeSystem) ? sizeSystem : DEFAULT_NAIL_SPEC.sizeSystem,
    sizes: readString(record.sizes, '', 300),
    palette: readString(record.palette, '', 300),
    style: readString(record.style, '', 300),
    decorations: readString(record.decorations, '', 500),
    notes: readString(record.notes, '', 1_000),
  }
}

function sanitizeCopy(value: unknown): NailCopy {
  const record = isRecord(value) ? value : {}
  return {
    title: readString(record.title, '', 300),
    description: readString(record.description, '', 4_000),
    tags: readStringArray(record.tags, 12)
      .map((tag) => tag.replace(/^#+/, '').trim())
      .filter(Boolean),
  }
}

function sanitizeSourceSizes(value: unknown): Record<string, NailSourceSize> {
  if (!isRecord(value)) return {}
  const result: Record<string, NailSourceSize> = {}
  for (const [id, raw] of Object.entries(value)) {
    if (!isRecord(raw)) continue
    const width = readNumber(raw.width, 0)
    const height = readNumber(raw.height, 0)
    if (width > 0 && height > 0) result[id] = { width, height }
  }
  return result
}

function sanitizePlan(value: unknown, index: number): NailPlan | null {
  if (!isRecord(value)) return null
  const slot = readString(value.slot, '') as NailSlot
  const meta = NAIL_SLOT_META[slot]
  if (!meta) return null
  const status = readString(value.status, 'pending') as NailPlanStatus
  const width = readNumber(value.width, meta.defaultWidth)
  const height = readNumber(value.height, meta.defaultHeight)
  return {
    index: readNumber(value.index, index),
    slot,
    kind: meta.kind,
    title: readString(value.title, meta.title, 100),
    prompt: readString(value.prompt, '', 8_000),
    width: width > 0 ? Math.round(width) : meta.defaultWidth,
    height: height > 0 ? Math.round(height) : meta.defaultHeight,
    requestSize: readString(value.requestSize, `${meta.defaultWidth}x${meta.defaultHeight}`, 40),
    selected: value.selected !== false,
    status: STATUS_VALUES.has(status) && status !== 'generating' ? status : 'pending',
    error: readNullableString(value.error),
  }
}

function sanitizeBatch(value: unknown): NailBatchInfo | null {
  if (!isRecord(value)) return null
  const id = readString(value.id, '', 200)
  const name = readString(value.name, '', 200)
  const index = readNumber(value.index, -1)
  const size = readNumber(value.size, 0)
  if (!id || index < 0 || size <= 0) return null
  return {
    id,
    name: name || 'Nail Collection',
    index: Math.floor(index),
    size: Math.max(1, Math.floor(size)),
    createdAt: readString(value.createdAt, '', 80) || new Date().toISOString(),
  }
}

function sanitizeDraft(value: unknown, fallbackId: string): NailDraft {
  const record = isRecord(value) ? value : {}
  const mode: NailMode = record.mode === 'preview' ? 'preview' : 'listing'
  const base = createNailDraft(mode)
  const platform = readString(record.platform, base.platform) as NailPlatform
  const sourceSizes = sanitizeSourceSizes(record.sourceSizes)
  const handImageId = readNullableString(record.handImageId)
  const designImageIds = readStringArray(record.designImageIds, 3).filter((id) => id !== handImageId)
  const concept = designImageIds.length > 0 ? null : sanitizeNailConcept(record.concept)
  const batch = sanitizeBatch(record.batch)
  const rawPlans = Array.isArray(record.plans)
    ? record.plans.map((item, index) => sanitizePlan(item, index)).filter((item): item is NailPlan => item !== null)
    : []
  const draft: NailDraft = {
    ...base,
    id: readString(record.id, fallbackId, 200) || fallbackId,
    mode,
    name: readString(record.name, '', 200),
    brand: readString(record.brand, '', 200),
    sku: readString(record.sku, '', 120),
    platform: PLATFORM_VALUES.has(platform) ? platform : base.platform,
    language: 'en',
    spec: sanitizeSpec(record.spec),
    designPrompt: readString(record.designPrompt, '', 2_000),
    copy: sanitizeCopy(record.copy),
    designImageIds,
    handImageId,
    sourceSizes,
    includeBrandCard: record.includeBrandCard === true,
    concept,
    batch,
    plans: [],
    createdAt: readString(record.createdAt, base.createdAt, 80),
    updatedAt: readString(record.updatedAt, base.updatedAt, 80),
  }
  const expected = buildNailPlans(draft)
  return {
    ...draft,
    plans: rawPlans.length > 0 ? mergeNailPlans(rawPlans, expected) : expected,
  }
}

/** 读取时清洗项目；解析失败返回 null，避免一条坏数据拖垮历史列表。 */
export function sanitizeNailProject(value: unknown): NailProjectRecord | null {
  if (!isRecord(value)) return null
  const id = readString(value.id, '', 200)
  if (!id) return null
  const draft = sanitizeDraft(value.draft, id)
  const now = Date.now()
  return {
    id,
    mode: draft.mode,
    name: draft.name || draft.brand || draft.sku || 'Untitled Nail Project',
    createdAt: readNumber(value.createdAt, now),
    updatedAt: readNumber(value.updatedAt, now),
    schemaVersion: readNumber(value.schemaVersion, NAIL_SCHEMA_VERSION),
    draft,
  }
}

export async function listNailProjects(): Promise<NailProjectRecord[]> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('nailProjects', 'by-updated')
  return rows
    .map((row) => sanitizeNailProject(row))
    .filter((row): row is NailProjectRecord => row !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getNailProject(id: string): Promise<NailProjectRecord | null> {
  const db = await getDB()
  return sanitizeNailProject(await db.get('nailProjects', id))
}

export function toNailProjectRecord(draft: NailDraft, now = Date.now()): NailProjectRecord {
  return {
    id: draft.id,
    mode: draft.mode,
    name: draft.name || draft.brand || draft.sku || 'Untitled Nail Project',
    createdAt: Date.parse(draft.createdAt) || now,
    updatedAt: now,
    schemaVersion: NAIL_SCHEMA_VERSION,
    draft: { ...draft, updatedAt: new Date(now).toISOString() },
  }
}

export async function saveNailProject(draft: NailDraft): Promise<NailProjectRecord> {
  const record = toNailProjectRecord(draft)
  const db = await getDB()
  await db.put('nailProjects', record)
  return record
}

export interface NailRecipeEntry {
  code: string
  batchId: string
  projectId: string
}

/** 批量创建项目与配方历史放在同一事务里，避免只写入半批。 */
export async function saveNailBatchProjects(
  drafts: NailDraft[],
  entries: NailRecipeEntry[],
): Promise<NailProjectRecord[]> {
  const now = Date.now()
  const records = drafts.map((draft) => toNailProjectRecord(draft, now))
  const db = await getDB()
  const tx = db.transaction(['nailProjects', 'nailRecipeHistory'], 'readwrite')
  for (const record of records) await tx.objectStore('nailProjects').put(record)
  for (const entry of entries) await tx.objectStore('nailRecipeHistory').put({ ...entry, createdAt: now })
  await tx.done
  return records
}

export async function renameNailProject(id: string, name: string): Promise<void> {
  const db = await getDB()
  const record = sanitizeNailProject(await db.get('nailProjects', id))
  if (!record) return
  await db.put('nailProjects', {
    ...record,
    name,
    draft: { ...record.draft, name, updatedAt: new Date().toISOString() },
  })
}

export async function deleteNailProject(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['nailProjects', 'nailImages'], 'readwrite')
  await tx.objectStore('nailProjects').delete(id)
  const rows = await tx.objectStore('nailImages').index('by-project').getAll(id)
  for (const row of rows) await tx.objectStore('nailImages').delete(row.id)
  await tx.done
}
