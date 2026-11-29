import type { ImageRecord, LogLevel, Settings, TaskRecord } from '../lib/types'
import { generateOne } from '../lib/generator'
import type { OperationTracer } from '../lib/operation-log'
import { makeThumbBlob, padToAspect } from '../lib/image-utils'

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
  /** 正文配图 16:9 补边；测试可注入 */
  padAspect?: typeof padToAspect
  /** 由主 store 创建并负责最终 finish/fail/cancel */
  trace?: OperationTracer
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
      trace: input.trace,
    })

    if (!input.getCurrentImage(imageId)) {
      input.trace?.cancel('运行中被删除')
      return
    }

    // 正文配图：Prompt 仍写 16:9，输出层只补白不裁剪。
    let outputBlob = result.blob
    let outputWidth = result.width
    let outputHeight = result.height
    if (input.task?.outputAspect === '16:9') {
      const pad = input.padAspect ?? padToAspect
      try {
        const padded = await pad(outputBlob, 16 / 9)
        outputBlob = padded.blob
        outputWidth = padded.width
        outputHeight = padded.height
        if (padded.padded) input.log('info', '已补白到 16:9', imageId)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        input.log('warn', `16:9 补白失败，保留原图：${msg}`, imageId)
      }
    }

    const thumbBlob = await makeThumb(outputBlob)
    const current = input.getCurrentImage(imageId)
    if (!current) {
      input.trace?.cancel('运行中被删除')
      return
    }
    const done: ImageRecord = {
      ...current,
      status: 'done',
      progress: 100,
      phase: '完成',
      blob: outputBlob,
      thumbBlob,
      mime: outputBlob.type || result.mime,
      width: outputWidth,
      height: outputHeight,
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
      try {
        await input.putImage(done)
        input.trace?.event('info', 'persist', '图片已写入本地数据库', {
          bytes: outputBlob.size,
          mime: outputBlob.type || result.mime,
        })
        input.trace?.finish({
          imageCount: 1,
          width: outputWidth,
          height: outputHeight,
          bytes: outputBlob.size,
          mime: outputBlob.type || result.mime,
          ...(result.usage ? { usage: result.usage } : {}),
          ...(result.revisedPrompt ? { preview: result.revisedPrompt } : {}),
        })
      } catch (err) {
        input.trace?.fail(err)
      } finally {
        input.refreshTaskStatus(input.image.taskId)
        input.refreshStorage()
      }
    })()
  } catch (err) {
    if (!input.getCurrentImage(imageId)) {
      input.trace?.cancel('运行中被删除')
      return
    }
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
      input.trace?.cancel('用户取消')
      void input.putImage(cancelled).then(() => input.refreshTaskStatus(input.image.taskId))
      return
    }

    const canAutoRetry = input.getSettings().autoRetry && input.attempt === 1
    const msg = err instanceof Error ? err.message : String(err)
    if (canAutoRetry) {
      input.log('warn', `失败，将自动重试（1.5s 后）：${msg}`, imageId)
      input.trace?.event('warn', 'retry', '失败，1.5 秒后自动重试', { attempt: input.attempt })
      input.trace?.fail(err)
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
    input.trace?.fail(err)
    void input.putImage(failed).then(() => input.refreshTaskStatus(input.image.taskId))
  }
}
