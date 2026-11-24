/** 历史列表预览的纯派生逻辑：按任务顺序收集每个任务的第一张完成封面。 */
import type { ImageRecord, TaskRecord } from './types'

export function collectHistoryCoverIds(
  taskIds: string[],
  tasks: Record<string, TaskRecord>,
  images: Record<string, ImageRecord>,
): string[] {
  const coverIds: string[] = []
  for (const taskId of taskIds) {
    const task = tasks[taskId]
    if (!task) continue
    const coverId = task.imageIds.find((imageId) => images[imageId]?.status === 'done')
    if (coverId) coverIds.push(coverId)
  }
  return coverIds
}
