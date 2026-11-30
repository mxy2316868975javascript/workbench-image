/** 统一错误类型：网络层与仓储层抛出它，UI 只负责展示。 */

export type AppErrorKind = 'network' | 'http' | 'timeout' | 'aborted' | 'storage' | 'validation' | 'unknown'

export interface AppErrorOptions {
  kind: AppErrorKind
  message: string
  status?: number
  detail?: string
  cause?: unknown
}

export class AppError extends Error {
  readonly kind: AppErrorKind
  readonly status?: number
  readonly detail?: string

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause })
    this.name = 'AppError'
    this.kind = options.kind
    this.status = options.status
    this.detail = options.detail
  }
}

/** 把任意异常转成可展示的文案。 */
export function messageOf(error: unknown): string {
  if (error instanceof AppError) return error.message
  if (error instanceof Error) return error.message
  return String(error)
}
