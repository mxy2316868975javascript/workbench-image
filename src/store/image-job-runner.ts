import type { ImageRecord, LogLevel, Settings, TaskRecord } from '../lib/types'
import { generateOne } from '../lib/generator'
import { makeThumbBlob } from '../lib/image-utils'

export interface ImageJobRunnerInput {
  image: ImageRecord
  task?: TaskRecord
  attempt: number
  startedAt: number
  signal: AbortSignal
  getSettings: () => Settings
  getCurrentImage: (imageId: string) => ImageRecord | undefined
  patchImage: (image: ImageRecord) => void
  updateProgress: (imageId: string, progress: number, phase: string) => void
  putImage: (image: ImageRecord) => Promise<void>
  refreshTaskStatus: (taskId: string) => void
  refreshStorage: () => void
  log: (level: LogLevel, text: string, imageId?: string) => void
  enqueueRetry: (imageId: string, attempt: number) => void
  generate?: typeof generateOne
  makeThumb?: typeof makeThumbBlob
}

/** 执行单张图片的完整生命周期，状态发布和队列 owner 由 Store 注入。 */
export async function runImageJob(input: ImageJobRunnerInput): Promise<void> {
  const generate = input.generate ?? generateOne
  const makeThumb = input.makeThumb ?? makeThumbBlob
  const imageId = input.image.id

  try {
    const result = await generate({
      settings: input.getSettings(),
      prompt: input.image.prompt,
      params: input.image.params,
      signal: input.signal,
      referenceImages: input.task?.refImages,
      log: (level, text) => input.log(level, text, imageId),
      onProgress: (progress, phase) => input.updateProgress(imageId, progress, phase),
      onPartial: () => { /* 当前端点无局部帧，预留 */ },
    })

    if (!input.getCurrentImage(imageId)) return // 运行中被删除
    const thumbBlob = await makeThumb(result.blob)
    const done: ImageRecord = {
      ...input.getCurrentImage(imageId)!,
      status: 'done',
      progress: 100,
      phase: '完成',
      blob: result.blob,
      thumbBlob,
      mime: result.mime,
      width: result.width,
      height: result.height,
      revisedPrompt: result.revisedPrompt,
      usage: result.usage,
      remoteUrl: result.remoteUrl,
      durationMs: Date.now() - input.startedAt,
      doneAt: Date.now(),
      error: undefined,
    }
    // 内存里剥离完整 Blob（缩略图足够渲染），完整 Blob 只存 IndexedDB
    input.patchImage({ ...done, blob: undefined })
    void (async () => {
      await input.putImage(done)
      input.refreshTaskStatus(input.image.taskId)
      input.refreshStorage()
    })()
  } catch (err) {
    if (!input.getCurrentImage(imageId)) return // 运行中被删除
    const aborted = (err as Error)?.name === 'AbortError'
    if (aborted) {
      const cancelled: ImageRecord = {
        ...input.getCurrentImage(imageId)!,
        status: 'cancelled',
        phase: '已取消',
        doneAt: Date.now(),
        durationMs: Date.now() - input.startedAt,
      }
      input.patchImage(cancelled)
      void input.putImage(cancelled).then(() => input.refreshTaskStatus(input.image.taskId))
      return
    }

    const canAutoRetry = input.getSettings().autoRetry && input.attempt === 1
    const msg = err instanceof Error ? err.message : String(err)
    if (canAutoRetry) {
      input.log('warn', `失败，将自动重试（1.5s 后）：${msg}`, imageId)
      const retrying: ImageRecord = {
        ...input.getCurrentImage(imageId)!,
        status: 'pending',
        progress: 0,
        phase: '等待重试',
        retryCount: input.attempt,
        error: msg,
      }
      input.patchImage(retrying)
      void input.putImage(retrying)
      setTimeout(() => {
        if (input.getCurrentImage(imageId)?.status === 'pending') {
          input.enqueueRetry(imageId, input.attempt + 1)
        }
      }, 1500)
      return
    }

    const failed: ImageRecord = {
      ...input.getCurrentImage(imageId)!,
      status: 'failed',
      phase: '失败',
      error: msg,
      doneAt: Date.now(),
      durationMs: Date.now() - input.startedAt,
    }
    input.patchImage(failed)
    void input.putImage(failed).then(() => input.refreshTaskStatus(input.image.taskId))
  }
}
