/** 双格重绘历史仓储：记录存 redrawProjects，图片仍存在 linkImages（按 imageDraftId 关联）。 */

import {
  historyLinkKeyOf,
  historyRecordDraftId,
  isLegacyRedrawRecord,
  planRedrawHistoryDedupe,
  type RedrawHistoryExport,
  type RedrawHistoryRecord,
  type RedrawHistorySummary,
  sanitizeHistoryRecord,
  sortHistorySummaries,
} from '../redraw/history.ts'
import { getDB } from './core.ts'
import { listLinkImages } from './linkImages.ts'

/** 列表只返回摘要，不把大草稿读进内存。 */
export async function listRedrawHistory(): Promise<RedrawHistorySummary[]> {
  const rows = await (await getDB()).getAll('redrawProjects')
  const summaries: RedrawHistorySummary[] = []
  for (const row of rows) {
    const record = sanitizeHistoryRecord(row)
    if (record) summaries.push(record.summary)
  }
  return sortHistorySummaries(summaries)
}

export async function getRedrawHistoryRecord(id: string): Promise<RedrawHistoryRecord | null> {
  const row = await (await getDB()).get('redrawProjects', id)
  return sanitizeHistoryRecord(row)
}

export async function saveRedrawHistoryRecord(record: RedrawHistoryRecord): Promise<void> {
  await (await getDB()).put('redrawProjects', record)
}

/** 批量删除历史记录：记录行和所有关联 draftId 的图片在同一个事务里清理。 */
export async function deleteRedrawHistoryRecords(ids: string[]): Promise<void> {
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id.trim()))]
  if (unique.length === 0) return
  const db = await getDB()
  const tx = db.transaction(['redrawProjects', 'linkImages'], 'readwrite')
  const projectStore = tx.objectStore('redrawProjects')
  const imageStore = tx.objectStore('linkImages')
  const draftIds = new Set<string>()
  for (const id of unique) {
    const row = await projectStore.get(id)
    const record = sanitizeHistoryRecord(row)
    if (record) {
      const draftId = historyRecordDraftId(record)
      if (draftId) draftIds.add(draftId)
    }
    await projectStore.delete(id)
  }
  const imageIds = new Set<string>()
  for (const draftId of draftIds) {
    const images = await imageStore.index('by-draft').getAll(draftId)
    for (const image of images) imageIds.add(image.id)
  }
  for (const id of imageIds) await imageStore.delete(id)
  await tx.done
}

export async function deleteRedrawHistoryRecord(id: string): Promise<void> {
  await deleteRedrawHistoryRecords([id])
}

/** 启动时合并同一链接的重复历史：保留一条，删除其余记录及其不再被引用的图片。 */
export async function dedupeRedrawHistory(options: { preferId?: string } = {}): Promise<number> {
  const db = await getDB()
  const rows = await db.getAll('redrawProjects')
  const records: RedrawHistoryRecord[] = []
  for (const row of rows) {
    const record = sanitizeHistoryRecord(row)
    if (record) records.push(record)
  }
  const plan = planRedrawHistoryDedupe(records, options)
  if (plan.removeIds.length === 0) return 0
  const tx = db.transaction(['redrawProjects', 'linkImages'], 'readwrite')
  const projectStore = tx.objectStore('redrawProjects')
  const imageStore = tx.objectStore('linkImages')
  for (const id of plan.removeIds) await projectStore.delete(id)
  const imageIds = new Set<string>()
  for (const draftId of plan.removeDraftIds) {
    const images = await imageStore.index('by-draft').getAll(draftId)
    for (const image of images) imageIds.add(image.id)
  }
  for (const id of imageIds) await imageStore.delete(id)
  await tx.done
  return plan.removeIds.length
}

export async function findRedrawHistoryRecordByLinkKey(linkKey: string): Promise<RedrawHistoryRecord | null> {
  if (!linkKey) return null
  const rows = await (await getDB()).getAll('redrawProjects')
  const records: RedrawHistoryRecord[] = []
  for (const row of rows) {
    const record = sanitizeHistoryRecord(row)
    if (record) records.push(record)
  }
  const plan = planRedrawHistoryDedupe(records)
  const keepIds = new Set(plan.keepIds)
  return records.find((record) => keepIds.has(record.id) && historyLinkKeyOf(record.draft) === linkKey) ?? null
}

/** 清理已下线的「贴文案」和「贴链接提炼」历史任务，记录和图片一起删除。 */
export async function purgeLegacyRedrawHistory(): Promise<number> {
  const rows = await (await getDB()).getAll('redrawProjects')
  const ids: string[] = []
  for (const row of rows) {
    if (!isLegacyRedrawRecord(row)) continue
    const id = typeof row?.id === 'string' ? row.id : ''
    if (id) ids.push(id)
  }
  if (ids.length === 0) return 0
  await deleteRedrawHistoryRecords(ids)
  return ids.length
}

/** 非当前记录直接导出后只更新导出信息，不改草稿和图片。 */
export async function updateRedrawHistoryExport(
  id: string,
  lastExport: RedrawHistoryExport,
): Promise<RedrawHistorySummary | null> {
  const db = await getDB()
  const row = await db.get('redrawProjects', id)
  const record = sanitizeHistoryRecord(row)
  if (!record) return null
  const stamp = Date.parse(lastExport.exportedAt)
  const updatedAt = Number.isFinite(stamp) ? stamp : Date.now()
  const next: RedrawHistoryRecord = {
    ...record,
    updatedAt,
    summary: {
      ...record.summary,
      lastAction: 'exported',
      lastExport,
      updatedAt,
    },
  }
  await db.put('redrawProjects', next)
  return next.summary
}

/** 历史记录缩略图：优先封面成图（sample 100），否则取第一张内容成图；没有返回 null。 */
export async function getRedrawHistoryThumbnail(imageDraftId: string): Promise<Blob | null> {
  if (!imageDraftId) return null
  try {
    const images = await listLinkImages(imageDraftId)
    const samples = images.filter((row) => row.kind === 'sample')
    const cover = samples.find((row) => row.index === 100)
    const first = cover ?? samples.find((row) => row.index !== 100)
    return first?.blob ?? null
  } catch (error) {
    console.warn('[双格重绘] 读取历史缩略图失败', error)
    return null
  }
}
