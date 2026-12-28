/** 双格重绘历史仓储：记录存 redrawProjects，图片仍存在 linkImages（按 imageDraftId 关联）。 */

import {
  isLegacyRedrawRecord,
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

/** 删除记录时把图片一起清掉：redrawProjects 行 + linkImages 同一 draftId 的全部行，一个事务完成。 */
export async function deleteRedrawHistoryRecord(id: string, imageDraftId?: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['redrawProjects', 'linkImages'], 'readwrite')
  const projectStore = tx.objectStore('redrawProjects')
  const imageStore = tx.objectStore('linkImages')
  const row = await projectStore.get(id)
  const record = sanitizeHistoryRecord(row)
  const draftId = imageDraftId ?? record?.imageDraftId ?? ''
  await projectStore.delete(id)
  if (draftId) {
    const images = await imageStore.index('by-draft').getAll(draftId)
    for (const image of images) await imageStore.delete(image.id)
  }
  await tx.done
}

/** 清理已下线的「贴文案」和「贴链接提炼」历史任务，记录和图片一起删除。 */
export async function purgeLegacyRedrawHistory(): Promise<number> {
  const rows = await (await getDB()).getAll('redrawProjects')
  let removed = 0
  for (const row of rows) {
    if (!isLegacyRedrawRecord(row)) continue
    await deleteRedrawHistoryRecord(row.id, row.imageDraftId || row.draft?.draftId)
    removed += 1
  }
  return removed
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
