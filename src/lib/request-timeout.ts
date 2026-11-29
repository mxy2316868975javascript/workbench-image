/**
 * 给长文本/视觉请求加客户端超时：模型推理慢时不能无限转圈。
 * 超时与外部取消都会 abort，但调用方可以通过 timedOut() 区分文案。
 */
export interface TimeoutSignal {
  signal: AbortSignal
  dispose: () => void
  timedOut: () => boolean
}

export function createTimeoutSignal(source: AbortSignal | undefined, timeoutMs: number): TimeoutSignal {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const forwardAbort = () => controller.abort()
  if (source) {
    if (source.aborted) controller.abort()
    else source.addEventListener('abort', forwardAbort, { once: true })
  }
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer)
      source?.removeEventListener('abort', forwardAbort)
    },
    timedOut: () => timedOut,
  }
}
