/** 生成历史仓储：记录每次生成的参数、图片 id 和一致性分数。 */
import { getDB } from './core'
import type { GenerationRecord } from './types'

export async function addGeneration(record: GenerationRecord): Promise<void> {
  const db = await getDB()
  await db.put('generationHistory', record)
}

export async function updateGeneration(id: string, patch: Partial<Omit<GenerationRecord, 'id'>>): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('generationHistory', 'readwrite')
  const store = tx.objectStore('generationHistory')
  const existing = await store.get(id)
  if (existing) await store.put({ ...existing, ...patch })
  await tx.done
}

export async function listGenerationsByTarget(targetId: string, limit = 24): Promise<GenerationRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('generationHistory', 'by-target', targetId)
  return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
}

export async function listGenerationsByProject(projectId: string, limit = 100): Promise<GenerationRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('generationHistory', 'by-project', projectId)
  return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
}

export async function deleteGeneration(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('generationHistory', id)
}

export async function clearGenerationHistory(projectId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('generationHistory', 'readwrite')
  const index = tx.store.index('by-project')
  let cursor = await index.openCursor(IDBKeyRange.only(projectId))
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}

/** 每个目标只保留最近 N 条，避免历史无限增长。 */
export async function pruneGenerationHistory(targetId: string, keep = 12): Promise<string[]> {
  const rows = await listGenerationsByTarget(targetId, Number.MAX_SAFE_INTEGER)
  const stale = rows.slice(keep)
  if (stale.length === 0) return []
  const db = await getDB()
  const tx = db.transaction('generationHistory', 'readwrite')
  for (const row of stale) await tx.store.delete(row.id)
  await tx.done
  return stale.flatMap((row) => row.imageIds)
}

/** 重试落库成功后，把图片 id 补回它所属的生成历史。 */
export async function appendGenerationImage(id: string, imageId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('generationHistory', 'readwrite')
  const row = await tx.store.get(id)
  if (row && !row.imageIds.includes(imageId)) {
    await tx.store.put({ ...row, imageIds: [...row.imageIds, imageId] })
  }
  await tx.done
}

/** 页面关闭/刷新后把遗留的 running 记录收尾，已落库的 imageIds 仍可回放。 */
export async function markInterruptedGenerations(projectId: string): Promise<number> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('generationHistory', 'by-project', projectId)
  const stale = rows.filter((row) => row.status === 'running')
  if (stale.length === 0) return 0

  const now = Date.now()
  const tx = db.transaction('generationHistory', 'readwrite')
  for (const row of stale) {
    await tx.store.put({
      ...row,
      status: 'aborted',
      error: '页面关闭或刷新时中断',
      elapsedMs: now - row.createdAt,
    })
  }
  await tx.done
  return stale.length
}
