/** 导出包仓储：保存导出记录与 manifest 快照，不重复存图片 Blob。 */
import { MAX_CAPTION_LENGTH, MAX_TAGS, MAX_TITLE_LENGTH } from '../content/constants.ts'
import type { AssetLicense, AssetType, ExportManifest, ExportPackage, PageRole, PostStatus } from '../content/types'
import { getDB } from './core.ts'

const PAGE_ROLES: readonly PageRole[] = ['cover', 'inner', 'ending']
const POST_STATUSES: readonly PostStatus[] = [
  'draft',
  'script_ready',
  'planned',
  'spec_ready',
  'rendered',
  'qa_pending',
  'approved',
  'exported',
  'blocked',
]
const ASSET_TYPES: readonly AssetType[] = ['background', 'prop', 'expression', 'pose', 'font', 'reference']
const LICENSES: readonly AssetLicense[] = ['owned', 'licensed', 'generated', 'unknown']
const QA_STATUSES = ['pending', 'passed', 'failed'] as const

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function text(raw: unknown, fallback = ''): string {
  return typeof raw === 'string' ? raw : fallback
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

function nonNegativeInteger(raw: unknown): number {
  return Math.max(0, Math.trunc(finiteNumber(raw, 0)))
}

function nullableId(raw: unknown): string | null {
  const value = trimmed(raw)
  return value || null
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

function sanitizeManifest(raw: unknown): ExportManifest | null {
  const record = asRecord(raw)
  if (!record) return null
  if (record.format !== 'workbench-content-post' || record.version !== 1) return null

  const post = asRecord(record.post)
  const ip = asRecord(record.ip)
  const qa = asRecord(record.qa)
  const pages: ExportManifest['pages'] = []
  if (Array.isArray(record.pages)) {
    for (const item of record.pages) {
      const page = asRecord(item)
      if (!page) continue
      const id = trimmed(page.id)
      if (!id) continue
      pages.push({
        id,
        role: oneOf(page.role, PAGE_ROLES, 'inner'),
        order: nonNegativeInteger(page.order),
        templateId: trimmed(page.templateId) || 'default-two-panel-v1',
        templateVersion: Math.max(1, Math.trunc(finiteNumber(page.templateVersion, 1))),
        imageId: trimmed(page.imageId) || '',
      })
    }
  }

  const images: ExportManifest['images'] = []
  if (Array.isArray(record.images)) {
    for (const item of record.images) {
      const image = asRecord(item)
      if (!image) continue
      const id = trimmed(image.id)
      const path = trimmed(image.path, 500)
      if (!id || !path) continue
      images.push({
        id,
        path,
        pageId: trimmed(image.pageId) || '',
        panelId: nullableId(image.panelId),
        width: nonNegativeInteger(image.width),
        height: nonNegativeInteger(image.height),
        license: oneOf(image.license, LICENSES, 'unknown'),
      })
    }
  }

  const assets: ExportManifest['assets'] = []
  if (Array.isArray(record.assets)) {
    for (const item of record.assets) {
      const asset = asRecord(item)
      if (!asset) continue
      const id = trimmed(asset.id)
      if (!id) continue
      assets.push({
        id,
        type: oneOf(asset.type, ASSET_TYPES, 'reference'),
        license: oneOf(asset.license, LICENSES, 'unknown'),
        source: text(asset.source),
      })
    }
  }

  return {
    format: 'workbench-content-post',
    version: 1,
    exportedAt: Math.max(0, finiteNumber(record.exportedAt, Date.now())),
    post: {
      id: trimmed(post?.id) || '',
      title: trimmed(post?.title, MAX_TITLE_LENGTH),
      version: Math.max(1, Math.trunc(finiteNumber(post?.version, 1))),
      status: oneOf(post?.status, POST_STATUSES, 'draft'),
    },
    pages,
    ip: {
      characterId: nullableId(ip?.characterId),
      profileId: nullableId(ip?.profileId),
    },
    images,
    assets,
    qa: {
      status: oneOf(qa?.status, QA_STATUSES, 'pending'),
      failed: nonNegativeInteger(qa?.failed),
      passed: nonNegativeInteger(qa?.passed),
    },
  }
}

export function sanitizeExportPackage(raw: unknown): ExportPackage | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  const postId = trimmed(record.postId)
  const manifest = sanitizeManifest(record.manifest)
  if (!id || !postId || !manifest) return null
  return {
    id,
    postId,
    imageIds: uniqueStrings(record.imageIds, 100),
    title: trimmed(record.title, MAX_TITLE_LENGTH),
    caption: trimmed(record.caption, MAX_CAPTION_LENGTH),
    tags: uniqueStrings(record.tags, MAX_TAGS),
    manifest,
    createdAt: Math.max(0, finiteNumber(record.createdAt, Date.now())),
  }
}

export async function saveExportPackage(pkg: ExportPackage): Promise<ExportPackage> {
  const clean = sanitizeExportPackage(pkg)
  if (!clean) throw new Error('导出包不合法，未保存')
  const db = await getDB()
  const tx = db.transaction('exportPackages', 'readwrite')
  const store = tx.objectStore('exportPackages')
  const existing = await store.get(clean.id)
  const next: ExportPackage = {
    ...clean,
    createdAt: existing ? Math.max(0, finiteNumber(existing.createdAt, clean.createdAt)) : clean.createdAt,
  }
  await store.put(next)
  await tx.done
  return next
}

export async function getExportPackage(id: string): Promise<ExportPackage | null> {
  return sanitizeExportPackage(await (await getDB()).get('exportPackages', id))
}

export async function listExportPackages(postId?: string): Promise<ExportPackage[]> {
  const db = await getDB()
  const rows = postId
    ? await db.getAllFromIndex('exportPackages', 'by-post', postId)
    : await db.getAllFromIndex('exportPackages', 'by-created')
  return rows
    .map(sanitizeExportPackage)
    .filter((pkg): pkg is ExportPackage => pkg !== null)
    .sort((left, right) => right.createdAt - left.createdAt)
}

export async function deleteExportPackage(id: string): Promise<void> {
  await (await getDB()).delete('exportPackages', id)
}
