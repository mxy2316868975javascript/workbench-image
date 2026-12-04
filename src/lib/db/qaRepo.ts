/** QA 记录仓储：按 post 归档；残缺记录读取时跳过，不阻塞列表。 */
import type { QACategory, QACheck, QACheckStatus, QARecord, QASeverity } from '../content/types'
import { getDB } from './core.ts'

const CATEGORIES: readonly QACategory[] = ['content', 'visual', 'layout', 'license', 'platform', 'duplicate']
const CHECK_STATUSES: readonly QACheckStatus[] = ['pending', 'passed', 'failed', 'na']
const SEVERITIES: readonly QASeverity[] = ['high', 'medium', 'low']
const RECORD_STATUSES = ['pending', 'passed', 'failed'] as const

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function text(raw: unknown): string {
  return typeof raw === 'string' ? raw : ''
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

function nullableNumber(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null
}

function nullableId(raw: unknown): string | null {
  const value = trimmed(raw)
  return value || null
}

function sanitizeCheck(raw: unknown, index: number): QACheck | null {
  const record = asRecord(raw)
  if (!record) return null
  return {
    id: trimmed(record.id) || `check-${index + 1}`,
    label: trimmed(record.label, 200) || `检查项 ${index + 1}`,
    category: oneOf(record.category, CATEGORIES, 'content'),
    mode: record.mode === 'auto' ? 'auto' : 'manual',
    severity: oneOf(record.severity, SEVERITIES, 'medium'),
    status: oneOf(record.status, CHECK_STATUSES, 'pending'),
    detail: nullableId(record.detail),
  }
}

export function sanitizeQARecord(raw: unknown): QARecord | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  const postId = trimmed(record.postId)
  if (!id || !postId) return null

  const checks: QACheck[] = []
  if (Array.isArray(record.checks)) {
    for (const [index, item] of record.checks.slice(0, 200).entries()) {
      const check = sanitizeCheck(item, index)
      if (check) checks.push(check)
    }
  }

  const createdAt = Math.max(0, finiteNumber(record.createdAt, Date.now()))
  return {
    id,
    postId,
    pageId: nullableId(record.pageId),
    checks,
    status: oneOf(record.status, RECORD_STATUSES, 'pending'),
    notes: text(record.notes),
    createdAt,
    checkedAt: nullableNumber(record.checkedAt),
  }
}

export async function saveQARecord(record: QARecord): Promise<QARecord> {
  const clean = sanitizeQARecord(record)
  if (!clean) throw new Error('QA 记录不合法，未保存')
  const db = await getDB()
  const tx = db.transaction('qaRecords', 'readwrite')
  const store = tx.objectStore('qaRecords')
  const existing = await store.get(clean.id)
  const next: QARecord = {
    ...clean,
    createdAt: existing ? Math.max(0, finiteNumber(existing.createdAt, clean.createdAt)) : clean.createdAt,
  }
  await store.put(next)
  await tx.done
  return next
}

export async function getQARecord(id: string): Promise<QARecord | null> {
  return sanitizeQARecord(await (await getDB()).get('qaRecords', id))
}

export async function listQARecordsByPost(postId: string): Promise<QARecord[]> {
  const rows = await (await getDB()).getAllFromIndex('qaRecords', 'by-post', postId)
  return rows
    .map(sanitizeQARecord)
    .filter((record): record is QARecord => record !== null)
    .sort((left, right) => (right.checkedAt ?? right.createdAt) - (left.checkedAt ?? left.createdAt))
}

export async function deleteQARecordsByPost(postId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('qaRecords', 'readwrite')
  let cursor = await tx.store.index('by-post').openCursor(IDBKeyRange.only(postId))
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}
