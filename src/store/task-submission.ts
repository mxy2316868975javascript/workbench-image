import type { GenParams, ImageRecord, TaskRecord, TaskSubmissionMeta } from '../lib/types'
import { uid } from '../lib/image-utils'

export interface BuildTaskSubmissionInput {
  prompt: string
  params: GenParams
  count: number
  refImages?: Blob[]
  model: string
  now?: number
  createId?: (prefix: string) => string
  meta?: TaskSubmissionMeta
}

export interface BuiltTaskSubmission {
  task: TaskRecord
  images: ImageRecord[]
}

/** 只构造任务和图片记录，不触碰 Store、IndexedDB 或队列。 */
export function buildTaskSubmission(input: BuildTaskSubmissionInput): BuiltTaskSubmission {
  const trimmed = input.prompt.trim()
  const count = Math.min(10, Math.max(1, Math.round(input.count)))
  const refs = input.refImages?.length ? input.refImages : undefined
  const now = input.now ?? Date.now()
  const createId = input.createId ?? uid
  const taskId = createId('t_')
  const imageIds: string[] = []
  const images: ImageRecord[] = []

  for (let index = 0; index < count; index++) {
    const id = createId('i_')
    imageIds.push(id)
    images.push({
      id,
      taskId,
      prompt: trimmed,
      params: input.params,
      status: 'pending',
      progress: 0,
      phase: '排队中',
      model: input.model,
      isEdit: !!refs,
      retryCount: 0,
      createdAt: now,
      logs: [],
    })
  }

  return {
    images,
    task: {
      id: taskId,
      prompt: trimmed,
      params: input.params,
      count,
      status: 'running',
      createdAt: now,
      imageIds,
      model: input.model,
      refImages: refs,
      origin: input.meta?.origin,
      reverseItemId: input.meta?.reverseItemId,
      ipId: input.meta?.ipId,
      illustrationProjectId: input.meta?.illustrationProjectId,
      illustrationShotId: input.meta?.illustrationShotId,
      garmentProjectId: input.meta?.garmentProjectId,
      garmentPartId: input.meta?.garmentPartId,
      garmentVariantId: input.meta?.garmentVariantId,
      outputAspect: input.meta?.outputAspect,
    },
  }
}
