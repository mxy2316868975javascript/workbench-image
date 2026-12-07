/** 独立生图历史仓储：生成参数进 drawGenerations，结果图和参考图 Blob 进 drawImages。 */

import { createDrawParams, normalizeDrawForm } from '../draw/types.ts'
import { getDB } from './core.ts'
import type { DrawGenerationRecord, DrawImageKind, DrawImageRecord } from './types'

const IMAGE_KINDS: readonly DrawImageKind[] = ['result', 'reference']

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function text(raw: unknown, max = 200): string {
  return typeof raw === 'string' ? raw.slice(0, max) : ''
}

function idList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const values = raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  return Array.from(new Set(values))
}

function finite(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
}

function readSeed(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
  return Math.max(0, Math.min(2 ** 32 - 1, Math.trunc(raw)))
}

function readKind(raw: unknown): DrawImageKind {
  return typeof raw === 'string' && (IMAGE_KINDS as readonly string[]).includes(raw) ? (raw as DrawImageKind) : 'result'
}

/** 坏字段回退默认值；id 缺失或参数完全不可识别时返回 null。 */
export function sanitizeDrawGeneration(raw: unknown): DrawGenerationRecord | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = text(record.id, 120).trim()
  if (!id) return null

  return {
    id,
    model: text(record.model, 200).trim(),
    prompt: text(record.prompt, 4000),
    negativePrompt: text(record.negativePrompt, 2000),
    seed: readSeed(record.seed),
    params: createDrawParams(normalizeDrawForm(record.params)),
    coverThumb:
      typeof record.coverThumb === 'string' && record.coverThumb.startsWith('data:image/') ? record.coverThumb : null,
    imageIds: idList(record.imageIds),
    referenceIds: idList(record.referenceIds),
    elapsedMs:
      typeof record.elapsedMs === 'number' && Number.isFinite(record.elapsedMs)
        ? Math.max(0, Math.trunc(record.elapsedMs))
        : null,
    createdAt: Math.max(0, finite(record.createdAt, Date.now())),
  }
}

export function sanitizeDrawImage(raw: unknown): DrawImageRecord | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = text(record.id, 120).trim()
  const generationId = text(record.generationId, 120).trim()
  const blob = record.blob
  if (!id || !generationId || !(blob instanceof Blob)) return null

  return {
    id,
    generationId,
    kind: readKind(record.kind),
    blob,
    mime: text(record.mime, 80) || blob.type || 'image/png',
    width: Math.max(0, Math.trunc(finite(record.width, 0))),
    height: Math.max(0, Math.trunc(finite(record.height, 0))),
    createdAt: Math.max(0, finite(record.createdAt, Date.now())),
  }
}

/** 元数据与图片 Blob 在同一个事务里写入；图片 generationId 统一对齐到记录 id。 */
export async function saveDrawGeneration(
  generation: DrawGenerationRecord,
  images: DrawImageRecord[],
): Promise<DrawGenerationRecord> {
  const clean = sanitizeDrawGeneration(generation)
  if (!clean) throw new Error('生图历史记录不合法')
  const cleanImages = images
    .map(sanitizeDrawImage)
    .filter((image): image is DrawImageRecord => image !== null)
    .map((image) => ({ ...image, generationId: clean.id }))

  const db = await getDB()
  const tx = db.transaction(['drawGenerations', 'drawImages'], 'readwrite')
  await tx.objectStore('drawGenerations').put(clean)
  for (const image of cleanImages) await tx.objectStore('drawImages').put(image)
  await tx.done
  return clean
}

export async function listDrawGenerations(limit = 24): Promise<DrawGenerationRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('drawGenerations', 'by-created')
  return rows
    .map(sanitizeDrawGeneration)
    .filter((row): row is DrawGenerationRecord => row !== null)
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, Math.max(0, limit))
}

export interface DrawGenerationDetail {
  generation: DrawGenerationRecord
  images: DrawImageRecord[]
  references: DrawImageRecord[]
}

export async function getDrawGeneration(id: string): Promise<DrawGenerationDetail | null> {
  const db = await getDB()
  const generation = sanitizeDrawGeneration(await db.get('drawGenerations', id))
  if (!generation) return null

  const rows = (await db.getAllFromIndex('drawImages', 'by-generation', id))
    .map(sanitizeDrawImage)
    .filter((image): image is DrawImageRecord => image !== null)
    .sort((left, right) => left.createdAt - right.createdAt)

  return {
    generation,
    images: rows.filter((image) => image.kind === 'result'),
    references: rows.filter((image) => image.kind === 'reference'),
  }
}

export async function deleteDrawGeneration(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['drawGenerations', 'drawImages'], 'readwrite')
  await tx.objectStore('drawGenerations').delete(id)
  let cursor = await tx.objectStore('drawImages').index('by-generation').openCursor(IDBKeyRange.only(id))
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}

export async function clearDrawGenerations(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['drawGenerations', 'drawImages'], 'readwrite')
  await tx.objectStore('drawGenerations').clear()
  await tx.objectStore('drawImages').clear()
  await tx.done
}

/** 只保留最近 keep 组，删除更旧的记录及其 Blob；返回删除组数。 */
export async function pruneDrawGenerations(keep = 24): Promise<number> {
  const rows = await listDrawGenerations(Number.MAX_SAFE_INTEGER)
  const stale = rows.slice(Math.max(0, keep))
  if (stale.length === 0) return 0

  const db = await getDB()
  const tx = db.transaction(['drawGenerations', 'drawImages'], 'readwrite')
  for (const row of stale) {
    await tx.objectStore('drawGenerations').delete(row.id)
    let cursor = await tx.objectStore('drawImages').index('by-generation').openCursor(IDBKeyRange.only(row.id))
    while (cursor) {
      await cursor.delete()
      cursor = await cursor.continue()
    }
  }
  await tx.done
  return stale.length
}
