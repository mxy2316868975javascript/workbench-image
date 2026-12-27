/** 美甲款式历史账本：持久化已用配方指纹，删除项目也不释放。 */

import { getDB } from './core.ts'

export async function listUsedRecipeCodes(): Promise<string[]> {
  const db = await getDB()
  const rows = await db.getAll('nailRecipeHistory')
  return rows.map((row) => row.code)
}

export async function recordNailRecipeHistory(
  entries: Array<{ code: string; batchId: string; projectId: string }>,
): Promise<void> {
  if (entries.length === 0) return
  const db = await getDB()
  const createdAt = Date.now()
  const tx = db.transaction('nailRecipeHistory', 'readwrite')
  for (const entry of entries) {
    await tx.store.put({ ...entry, createdAt })
  }
  await tx.done
}
