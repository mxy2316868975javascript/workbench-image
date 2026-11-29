import type { ReverseVisionCandidate } from '../../lib/reverse-vision'
import type { ReversePromptResult } from '../../lib/vision'
import { reverseErrorMessage, type ReverseErrorContext } from '../../lib/reverse-errors'
import type { ReverseItem, ReverseProject } from '../../lib/types'
import type { MainStorePort } from '../ports'

export type ReverseVisionOutcome =
  | { ok: true; result: ReversePromptResult }
  | { ok: false; aborted: boolean; message: string }

export interface RunReverseItemVisionInput {
  item: Pick<ReverseItem, 'sourceBlob'>
  candidates: ReverseVisionCandidate[]
  signal: AbortSignal
  /** 失败提示需要的模型信息 */
  errorContext?: Omit<ReverseErrorContext, 'imageCount' | 'probe'>
  reverse: (
    image: Blob,
    settings: ReverseVisionCandidate['settings'],
    options: { signal: AbortSignal },
  ) => Promise<ReversePromptResult>
}

/** 返回尚未完成反推的项目项，队列和去重集合仍由 ReverseStore 持有。 */
export function getPendingReverseItemIds(project: ReverseProject): string[] {
  return project.items
    .filter((item) => item.status !== 'ready' && item.status !== 'reversing')
    .map((item) => item.id)
}

/**
 * 执行单项反推并把异常归一化为可写回的结果。
 * 不触碰 Store 状态、日志或持久化，调用方继续掌握这些副作用的时序。
 */
export async function runReverseItemVision(
  input: RunReverseItemVisionInput,
  runWithFallback: <T>(
    candidates: ReverseVisionCandidate[],
    run: (candidate: ReverseVisionCandidate) => Promise<T>,
    onFallback?: (message: string) => void,
  ) => Promise<T>,
  onFallback?: (message: string) => void,
): Promise<ReverseVisionOutcome> {
  try {
    const result = await runWithFallback(
      input.candidates,
      (candidate) => input.reverse(input.item.sourceBlob, candidate.settings, { signal: input.signal }),
      onFallback,
    )
    return { ok: true, result }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    return {
      ok: false,
      aborted,
      message: aborted
        ? '反推已取消'
        : reverseErrorMessage(err, { imageCount: 1, ...input.errorContext }),
    }
  }
}

export interface ReverseRenderSubmission {
  ok: boolean
  taskId?: string
  imageIds?: string[]
  error?: string
}

/** 创建反推重绘任务，保持主 Store 作为任务和图片状态的唯一 owner。 */
export function submitReverseRender(
  project: Pick<ReverseProject, 'params'>,
  item: Pick<ReverseItem, 'id' | 'sourceBlob' | 'prompt'>,
  main: MainStorePort,
): ReverseRenderSubmission {
  const prompt = item.prompt.trim()
  if (!prompt) return { ok: false, error: 'Prompt 为空，不能重绘' }

  const result = main.submitTask(prompt, project.params, 1, [item.sourceBlob], {
    origin: 'reverse',
    reverseItemId: item.id,
  })
  if (!result.ok || !result.taskId) {
    return { ok: false, error: result.error ?? '提交重绘任务失败' }
  }

  return {
    ok: true,
    taskId: result.taskId,
    imageIds: main.getTask(result.taskId)?.imageIds ?? [],
  }
}
