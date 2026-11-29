/**
 * 轮询主任务队列直到完成。
 * IP 快速创建和古风双格的“第一格参考图”都需要等一张图落盘，
 * 抽成纯函数，便于复用和单测。
 */
import type { TaskRecord } from './types'

export interface TaskWaitOptions {
  intervalMs?: number
  timeoutMs?: number
  isCancelled?: () => boolean
}

export type TaskWaitResult =
  | { ok: true; task: TaskRecord }
  | { ok: false; error: string; cancelled?: boolean }

export async function waitForTaskCompletion(
  getTask: (id: string) => TaskRecord | undefined,
  taskId: string,
  options: TaskWaitOptions = {},
): Promise<TaskWaitResult> {
  const intervalMs = options.intervalMs ?? 800
  const timeoutMs = options.timeoutMs ?? 180_000
  const startedAt = Date.now()

  for (;;) {
    if (options.isCancelled?.()) {
      return { ok: false, error: '已取消', cancelled: true }
    }
    const task = getTask(taskId)
    if (!task) return { ok: false, error: '找不到生成任务，请重试' }
    if (task.status === 'completed' || task.status === 'partial') {
      return { ok: true, task }
    }
    if (task.status === 'failed') {
      return { ok: false, error: '生成失败，可重试' }
    }
    if (task.status === 'cancelled') {
      return { ok: false, error: '生成已取消', cancelled: true }
    }
    if (Date.now() - startedAt >= timeoutMs) {
      return { ok: false, error: '生成超时，可重试' }
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
}
