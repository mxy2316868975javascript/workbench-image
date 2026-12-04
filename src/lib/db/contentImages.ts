/** 内容图片仓储：只接收 Blob，data URL 和字符串一律拒绝。 */
import { getDB } from './core.ts'
import type { ContentImageKind, ContentImageRecord } from './types'

const KINDS: readonly ContentImageKind[] = ['panel', 'candidate', 'composed', 'reference', 'export']

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function trimmed(raw: unknown, max = 120): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : ''
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

function nullableId(raw: unknown): string | null {
  const value = trimmed(raw)
  return value || null
}

function finiteNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
}

export function sanitizeContentImageRecord(raw: unknown): ContentImageRecord | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  const postId = trimmed(record.postId)
  const blob = record.blob
  if (!id || !postId || !(blob instanceof Blob)) return null

  const next: ContentImageRecord = {
    id,
    postId,
    pageId: nullableId(record.pageId),
    panelId: nullableId(record.panelId),
    kind: oneOf(record.kind, KINDS, 'panel'),
    blob,
    mime: trimmed(record.mime, 80) || blob.type || 'image/png',
    width: Math.max(0, Math.trunc(finiteNumber(record.width, 0))),
    height: Math.max(0, Math.trunc(finiteNumber(record.height, 0))),
    createdAt: Math.max(0, finiteNumber(record.createdAt, Date.now())),
  }
  if (typeof record.prompt === 'string') next.prompt = record.prompt
  if (typeof record.negativePrompt === 'string') next.negativePrompt = record.negativePrompt
  if (typeof record.seed === 'number' && Number.isFinite(record.seed)) next.seed = Math.trunc(record.seed)
  else if (record.seed === null) next.seed = null
  return next
}

export async function putContentImage(record: ContentImageRecord): Promise<ContentImageRecord> {
  const clean = sanitizeContentImageRecord(record)
  if (!clean) throw new Error('图片记录不合法：只接受带 postId 的 Blob')
  await (await getDB()).put('contentImages', clean)
  return clean
}

export async function getContentImage(id: string): Promise<ContentImageRecord | null> {
  return sanitizeContentImageRecord(await (await getDB()).get('contentImages', id))
}

export async function listContentImages(postId: string): Promise<ContentImageRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('contentImages', 'by-post', postId)
  return rows
    .map(sanitizeContentImageRecord)
    .filter((image): image is ContentImageRecord => image !== null)
    .sort((left, right) => left.createdAt - right.createdAt)
}

export async function deleteContentImagesByPost(postId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('contentImages', 'readwrite')
  let cursor = await tx.store.index('by-post').openCursor(IDBKeyRange.only(postId))
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}
