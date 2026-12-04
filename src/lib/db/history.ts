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
