export type QueueJob = () => void | Promise<void>

export interface ConcurrencyQueueOptions {
  getConcurrency: () => number
}

/**
 * 只负责并发调度，不感知业务状态、持久化、重试和日志。
 * 任务是否可执行、如何取消由调用方在 job 内判断或通过外部 AbortController 处理。
 */
export class ConcurrencyQueue {
  private readonly getConcurrency: () => number
  private readonly pendingJobs: QueueJob[] = []
  private runningCount = 0

  constructor(options: ConcurrencyQueueOptions) {
    this.getConcurrency = options.getConcurrency
  }

  get running(): number {
    return this.runningCount
  }

  get pending(): number {
    return this.pendingJobs.length
  }

  enqueue(job: QueueJob): void {
    this.pendingJobs.push(job)
    this.pump()
  }

  clear(): void {
    this.pendingJobs.length = 0
  }

  pump(): void {
    const max = Math.max(1, Math.round(this.getConcurrency()))
    while (this.runningCount < max && this.pendingJobs.length > 0) {
      const job = this.pendingJobs.shift()!
      this.runningCount++
      void Promise.resolve()
        .then(job)
        .catch(() => {
          // 业务错误由 job 自己收敛；队列只保证不会留下未处理 rejection。
        })
        .finally(() => {
          this.runningCount--
          this.pump()
        })
    }
  }
}
