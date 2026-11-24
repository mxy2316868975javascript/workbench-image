import type { GenParams, ImageRecord, LogLevel, Settings, TaskRecord } from '../lib/types'

export interface SubmitTaskResult {
  ok: boolean
  taskId?: string
  error?: string
}

/**
 * 业务工作区访问主生图能力的最小端口。
 * 业务 Store 不应依赖主 Store 的完整状态结构。
 */
export interface MainStorePort {
  isDemo(): boolean
  getSettings(): Settings
  getTask(id: string): TaskRecord | undefined
  getImage(id: string): ImageRecord | undefined
  log(level: LogLevel, text: string, imageId?: string): void
  submitTask(
    prompt: string,
    params: GenParams,
    count: number,
    refImages?: Blob[],
    meta?: { origin?: TaskRecord['origin']; reverseItemId?: string },
  ): SubmitTaskResult
  cancelTask(taskId: string): void
  getFullImage(imageId: string): Promise<ImageRecord | undefined>
}
