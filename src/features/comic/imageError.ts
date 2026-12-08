/** 图片批量生成的致命错误识别：额度/鉴权/上游审核失败时停止整批，不要逐格重试。 */

import { AppError } from '../../lib/errors.ts'

const FATAL_PATTERN =
  /HTTP\s*(401|403)|额度|余额|quota|insufficient|API Key|权限|unauthorized|forbidden|上游图片任务失败|需要审核/i

function errorText(error: unknown): string {
  if (error instanceof AppError) return `${error.message} ${error.detail ?? ''}`
  if (error instanceof Error) return error.message
  return String(error)
}

export function isFatalImageError(error: unknown): boolean {
  if (error instanceof AppError && (error.status === 401 || error.status === 403)) return true
  return FATAL_PATTERN.test(errorText(error))
}

/** 把上游错误翻译成用户能行动的文案，同时保留原始 message/detail 供排查。 */
export function describeFatalImageError(error: unknown): AppError {
  const raw = errorText(error).trim()
  const quota = /额度|余额|quota|insufficient/i.test(raw)
  const auth = /HTTP\s*(401|403)|API Key|权限|unauthorized|forbidden/i.test(raw)
  const message = quota
    ? '图片端点额度不足，请充值或更换 API Key；这不是提示词问题。'
    : auth
      ? '图片端点鉴权失败（HTTP 401/403），请检查 API Key 或权限；这不是提示词问题。'
      : '图片端点拒绝了本次任务（上游失败/需要审核），已停止批量生成；请单独重试该格并调整提示词。'
  return new AppError({
    kind: 'http',
    status: error instanceof AppError ? error.status : undefined,
    message,
    detail: raw,
  })
}
