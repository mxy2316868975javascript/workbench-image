/** 合并高频进度回调：首个值立即写入，之后每个窗口最多写一次，始终落最新值。 */
export interface ProgressThrottle<T> {
  push: (value: T) => void
  /** 丢弃挂起的值并停止后续写入，用于请求结束、失败或中止。 */
  dispose: () => void
}

export function createProgressThrottle<T>(apply: (value: T) => void, intervalMs = 100): ProgressThrottle<T> {
  let pending: { value: T } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let started = false
  let disposed = false

  const flush = () => {
    timer = null
    if (disposed) return

    const next = pending
    pending = null
    if (next) apply(next.value)
  }

  return {
    push(value) {
      if (disposed) return

      if (!started) {
        started = true
        apply(value)
        timer = setTimeout(flush, intervalMs)
        return
      }

      pending = { value }
      if (timer === null) timer = setTimeout(flush, intervalMs)
    },
    dispose() {
      disposed = true
      pending = null
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    },
  }
}

/** 等待任务结束并保证 dispose，避免失败路径残留定时器。 */
export async function withProgress<T, P>(throttle: ProgressThrottle<P>, task: () => Promise<T>): Promise<T> {
  try {
    return await task()
  } finally {
    throttle.dispose()
  }
}
