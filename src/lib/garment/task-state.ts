/** 部件/改款任务的展示状态：由主 store 的任务与图片记录派生 */
import type { ImageRecord, TaskRecord } from '../types'
import type { GarmentGenerationStatus } from './types'

export interface TaskState {
  status: GarmentGenerationStatus
  text: string
  tone: 'muted' | 'accent' | 'success' | 'danger'
  progress: number
  images: ImageRecord[]
}

export function taskStateOf(
  task: TaskRecord | undefined,
  fallback: GarmentGenerationStatus,
  images: Record<string, ImageRecord>,
): TaskState {
  const list = task?.imageIds.map((id) => images[id]).filter((image): image is ImageRecord => !!image) ?? []
  const progress =
    list.length > 0
      ? Math.round(list.reduce((sum, image) => sum + (image.status === 'done' ? 100 : image.progress), 0) / list.length)
      : 0
  if (!task) {
    return {
      status: fallback,
      text: fallback === 'done' ? '完成' : fallback === 'failed' ? '失败' : fallback === 'generating' ? '生成中' : '未生成',
      tone: fallback === 'done' ? 'success' : fallback === 'failed' ? 'danger' : fallback === 'generating' ? 'accent' : 'muted',
      progress: fallback === 'done' ? 100 : 0,
      images: list,
    }
  }
  if (task.status === 'running') return { status: 'generating', text: '生成中', tone: 'accent', progress, images: list }
  if (task.status === 'completed') return { status: 'done', text: '完成', tone: 'success', progress: 100, images: list }
  return { status: 'failed', text: task.status === 'cancelled' ? '已取消' : '失败', tone: 'danger', progress, images: list }
}
