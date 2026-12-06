/** 拼豆作品仓储：作品元数据 + 归一化原图分表存；删除时同一事务级联。 */
import { AppError } from '../errors.ts'
import { normalizePerlerConfig, type PerlerConfig, type PerlerProjectSummary } from '../perler/types.ts'
import { getDB } from './core.ts'
import type { PerlerProjectRecord, PerlerSourceRecord } from './types'

export const PERLER_SCHEMA_VERSION = 1
const MAX_NAME = 80
const MAX_THUMB_CHARS = 600_000

function projectId(): string {
  return `perler-${crypto.randomUUID()}`
}

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().slice(0, MAX_NAME) : ''
  return name || '未命名拼豆'
}

function sanitizeSummary(raw: unknown): PerlerProjectSummary | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const colors = typeof record.colors === 'number' && Number.isFinite(record.colors) ? Math.max(0, record.colors) : 0
  const beads = typeof record.beads === 'number' && Number.isFinite(record.beads) ? Math.max(0, record.beads) : 0
  if (colors <= 0 || beads <= 0) return null
  return { colors, beads }
}

export function sanitizePerlerProject(raw: unknown): PerlerProjectRecord | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id : ''
  if (!id) return null
  const now = Date.now()
  const createdAt = typeof record.createdAt === 'number' && Number.isFinite(record.createdAt) ? record.createdAt : now
  const updatedAt =
    typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? record.updatedAt : createdAt
  const thumb = typeof record.thumbDataUrl === 'string' ? record.thumbDataUrl : ''
  const thumbDataUrl = thumb.startsWith('data:image/') && thumb.length <= MAX_THUMB_CHARS ? thumb : null

  return {
    id,
    name: cleanName(record.name),
    createdAt,
    updatedAt,
    schemaVersion: PERLER_SCHEMA_VERSION,
    config: normalizePerlerConfig(record.config),
    thumbDataUrl,
    summary: sanitizeSummary(record.summary),
  }
}

export function sanitizePerlerSource(raw: unknown): PerlerSourceRecord | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const projectIdValue = typeof record.projectId === 'string' ? record.projectId : ''
  const blob = record.blob
  if (!projectIdValue || !(blob instanceof Blob) || blob.size === 0) return null
  const width = typeof record.width === 'number' && record.width > 0 ? Math.round(record.width) : 0
  const height = typeof record.height === 'number' && record.height > 0 ? Math.round(record.height) : 0
  if (!width || !height) return null
  return {
    projectId: projectIdValue,
    blob,
    mime: typeof record.mime === 'string' && record.mime ? record.mime : blob.type || 'image/webp',
    width,
    height,
    fileName: typeof record.fileName === 'string' ? record.fileName.slice(0, 200) : '',
    updatedAt:
      typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? record.updatedAt : Date.now(),
  }
}

export interface CreatePerlerProjectInput {
  name?: string
  config: PerlerConfig
  source: {
    blob: Blob
    mime: string
    width: number
    height: number
    fileName: string
  }
  thumbDataUrl?: string | null
  summary?: PerlerProjectSummary | null
}

/** 新建作品：作品记录和原图放在同一个事务里，避免出现只有元数据的空作品。 */
export async function createPerlerProject(input: CreatePerlerProjectInput): Promise<PerlerProjectRecord> {
  const now = Date.now()
  const id = projectId()
  const project: PerlerProjectRecord = {
    id,
    name: cleanName(input.name),
    createdAt: now,
    updatedAt: now,
    schemaVersion: PERLER_SCHEMA_VERSION,
    config: normalizePerlerConfig(input.config),
    thumbDataUrl: input.thumbDataUrl ?? null,
    summary: sanitizeSummary(input.summary),
  }
  const source: PerlerSourceRecord = {
    projectId: id,
    blob: input.source.blob,
    mime: input.source.mime || input.source.blob.type || 'image/webp',
    width: Math.max(1, Math.round(input.source.width)),
    height: Math.max(1, Math.round(input.source.height)),
    fileName: input.source.fileName.slice(0, 200),
    updatedAt: now,
  }

  const db = await getDB()
  const tx = db.transaction(['perlerProjects', 'perlerSources'], 'readwrite')
  await Promise.all([
    tx.objectStore('perlerProjects').put(project),
    tx.objectStore('perlerSources').put(source),
    tx.done,
  ])
  return project
}

export async function listPerlerProjects(): Promise<PerlerProjectRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('perlerProjects', 'by-updated')
  return rows
    .map(sanitizePerlerProject)
    .filter((project): project is PerlerProjectRecord => project !== null)
    .reverse()
}

export async function getPerlerProject(id: string): Promise<PerlerProjectRecord | null> {
  return sanitizePerlerProject(await (await getDB()).get('perlerProjects', id))
}

export async function getPerlerSource(id: string): Promise<PerlerSourceRecord | null> {
  return sanitizePerlerSource(await (await getDB()).get('perlerSources', id))
}

export async function loadPerlerProject(
  id: string,
): Promise<{ project: PerlerProjectRecord; source: PerlerSourceRecord | null } | null> {
  const db = await getDB()
  const tx = db.transaction(['perlerProjects', 'perlerSources'], 'readonly')
  const [rawProject, rawSource] = await Promise.all([
    tx.objectStore('perlerProjects').get(id),
    tx.objectStore('perlerSources').get(id),
  ])
  await tx.done
  const project = sanitizePerlerProject(rawProject)
  if (!project) return null
  return { project, source: sanitizePerlerSource(rawSource) }
}

/** 只在参数/名称/缩略图变化时调用，不重写原图 Blob。 */
export async function savePerlerProject(project: PerlerProjectRecord): Promise<PerlerProjectRecord> {
  const sanitized = sanitizePerlerProject(project)
  if (!sanitized) {
    throw new AppError({ kind: 'validation', message: '拼豆作品数据无效，保存失败' })
  }
  const record: PerlerProjectRecord = {
    ...sanitized,
    createdAt: sanitized.createdAt,
    updatedAt: Date.now(),
  }
  await (await getDB()).put('perlerProjects', record)
  return record
}

export async function renamePerlerProject(id: string, name: string): Promise<PerlerProjectRecord | null> {
  const project = await getPerlerProject(id)
  if (!project) return null
  return savePerlerProject({ ...project, name: cleanName(name) })
}

export async function deletePerlerProject(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['perlerProjects', 'perlerSources'], 'readwrite')
  await Promise.all([tx.objectStore('perlerProjects').delete(id), tx.objectStore('perlerSources').delete(id), tx.done])
}
