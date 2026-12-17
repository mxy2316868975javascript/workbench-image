/** 内容增长仓储：整条草稿存一个项目，读取时按 growth 清洗规则兜底。 */
import { sanitizeGrowthDraft } from '../growth/sanitize.ts'
import type { GrowthDraft } from '../growth/types.ts'
import { getDB } from './core.ts'
import type { GrowthProjectRecord } from './types.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function growthProjectTitleOf(draft: GrowthDraft): string {
  return draft.title.trim() || draft.nicheBrief?.niche.trim() || draft.nicheInput.trim() || '未命名项目'
}

export function sanitizeGrowthProject(value: unknown): GrowthProjectRecord | null {
  if (!isRecord(value)) return null
  if (!isRecord(value.draft)) return null
  const draft = sanitizeGrowthDraft(value.draft)
  const createdAt = Number(value.createdAt) || draft.createdAt || Date.now()
  const updatedAt = Number(value.updatedAt) || draft.updatedAt || createdAt
  return {
    id: readString(value.id) || draft.id,
    title: readString(value.title) || growthProjectTitleOf(draft),
    language: draft.language,
    createdAt,
    updatedAt,
    schemaVersion: draft.schemaVersion,
    draft: { ...draft, id: readString(value.id) || draft.id, createdAt, updatedAt },
  }
}

export async function listGrowthProjects(): Promise<GrowthProjectRecord[]> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('growthProjects', 'by-updated')
  return rows
    .map((row) => sanitizeGrowthProject(row))
    .filter((row): row is GrowthProjectRecord => row !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getGrowthProject(id: string): Promise<GrowthProjectRecord | null> {
  const db = await getDB()
  return sanitizeGrowthProject(await db.get('growthProjects', id))
}

export async function saveGrowthProject(draft: GrowthDraft): Promise<GrowthProjectRecord> {
  const now = Date.now()
  const nextDraft: GrowthDraft = { ...draft, updatedAt: now }
  const record: GrowthProjectRecord = {
    id: nextDraft.id,
    title: growthProjectTitleOf(nextDraft),
    language: nextDraft.language,
    createdAt: nextDraft.createdAt || now,
    updatedAt: now,
    schemaVersion: nextDraft.schemaVersion,
    draft: nextDraft,
  }
  const db = await getDB()
  await db.put('growthProjects', record)
  return record
}

/** 只改项目名，不动 updatedAt，避免改名改变历史排序。 */
export async function renameGrowthProject(id: string, name: string): Promise<void> {
  const db = await getDB()
  const record = await db.get('growthProjects', id)
  if (!record) return
  const draft = sanitizeGrowthDraft(record.draft)
  const title = name.slice(0, 120).trim()
  await db.put('growthProjects', {
    ...record,
    title: title || growthProjectTitleOf({ ...draft, title: '' }),
    draft: { ...draft, title },
  })
}

export async function deleteGrowthProjects(ids: string[]): Promise<void> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return
  const db = await getDB()
  const tx = db.transaction('growthProjects', 'readwrite')
  for (const id of unique) await tx.store.delete(id)
  await tx.done
}
