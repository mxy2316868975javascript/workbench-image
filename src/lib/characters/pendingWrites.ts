export interface PendingWritesTracker {
  track(promise: Promise<unknown>): void
  wait(): Promise<void>
}

/** 跟踪未完成的异步写库；保存或放弃前等待它们结束，避免迟到写入覆盖正式记录。 */
export function createPendingWritesTracker(): PendingWritesTracker {
  const pending = new Set<Promise<unknown>>()
  return {
    track(promise) {
      const settled = Promise.resolve(promise)
        .catch(() => {})
        .finally(() => {
          pending.delete(settled)
        })
      pending.add(settled)
    },
    async wait() {
      while (pending.size > 0) {
        await Promise.allSettled([...pending])
      }
    },
  }
}
