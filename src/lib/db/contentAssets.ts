/** 素材仓储：记录素材元数据和授权，二进制仍由内容图片或外部文件承载。 */
import { DEFAULT_USER_ID, DEFAULT_WORKSPACE_ID, MAX_TAGS } from '../content/constants.ts'
import type { AssetLicense, AssetRef, AssetType } from '../content/types'
import { getDB } from './core.ts'

const ASSET_TYPES: readonly AssetType[] = ['background', 'prop', 'expression', 'pose', 'font', 'reference']
const LICENSES: readonly AssetLicense[] = ['owned', 'licensed', 'generated', 'unknown']

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function trimmed(raw: unknown, max = 120): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : ''
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

function finiteNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
}

function uniqueStrings(raw: unknown, cap: number): string[] {
  if (!Array.isArray(raw)) return []
  const values: string[] = []
  for (const item of raw) {
    const value = trimmed(item)
    if (!value || values.includes(value)) continue
    values.push(value)
    if (values.length >= cap) break
  }
  return values
}

export function sanitizeContentAsset(raw: unknown): AssetRef | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  const name = trimmed(record.name, 120)
  if (!id || !name) return null
  const now = Date.now()
  const createdAt = Math.max(0, finiteNumber(record.createdAt, now))
  return {
    id,
    workspaceId: trimmed(record.workspaceId) || DEFAULT_WORKSPACE_ID,
    createdBy: trimmed(record.createdBy) || DEFAULT_USER_ID,
    updatedBy: trimmed(record.updatedBy) || DEFAULT_USER_ID,
    visibility: oneOf(record.visibility, ['private', 'workspace', 'public'] as const, 'private'),
    type: oneOf(record.type, ASSET_TYPES, 'reference'),
    name,
    tags: uniqueStrings(record.tags, MAX_TAGS),
    license: oneOf(record.license, LICENSES, 'unknown'),
    source: trimmed(record.source, 500),
    fileId: trimmed(record.fileId) || '',
    createdAt,
    updatedAt: Math.max(createdAt, finiteNumber(record.updatedAt, createdAt)),
  }
}

export async function saveContentAsset(asset: AssetRef): Promise<AssetRef> {
  const clean = sanitizeContentAsset(asset)
  if (!clean) throw new Error('素材不合法，未保存')
  const db = await getDB()
  const tx = db.transaction('contentAssets', 'readwrite')
  const store = tx.objectStore('contentAssets')
  const existing = await store.get(clean.id)
  const next: AssetRef = {
    ...clean,
    createdAt: existing ? Math.max(0, finiteNumber(existing.createdAt, clean.createdAt)) : clean.createdAt,
    updatedAt: Date.now(),
  }
  await store.put(next)
  await tx.done
  return next
}

export async function getContentAsset(id: string): Promise<AssetRef | null> {
  return sanitizeContentAsset(await (await getDB()).get('contentAssets', id))
}

export async function listContentAssets(type?: AssetType): Promise<AssetRef[]> {
  const db = await getDB()
  const rows = type
    ? await db.getAllFromIndex('contentAssets', 'by-type', type)
    : await db.getAllFromIndex('contentAssets', 'by-updated')
  return rows
    .map(sanitizeContentAsset)
    .filter((asset): asset is AssetRef => asset !== null)
    .sort((left, right) => right.updatedAt - left.updatedAt)
}

export async function deleteContentAsset(id: string): Promise<void> {
  await (await getDB()).delete('contentAssets', id)
}
