/** 流式响应里的 JSON 小工具：类型收窄、数字读取、错误文案。 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseJson(text: string): unknown | null {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export function readString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

export function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** 从错误体或 event: error 里取一句可读原因。 */
export function readPayloadError(payload: unknown, event?: string | null): string | null {
  if (!isRecord(payload)) {
    return event === 'error' ? '流式请求返回错误' : null
  }

  const error = payload.error
  if (typeof error === 'string' && error.trim()) return error
  if (isRecord(error)) {
    const detail = error.message ?? error.msg ?? error.code
    if (typeof detail === 'string' && detail.trim()) return detail
    return '端点返回错误'
  }

  if (event === 'error') {
    const detail = payload.message ?? payload.msg ?? payload.code
    if (typeof detail === 'string' && detail.trim()) return detail
    return '流式请求返回错误'
  }

  return null
}
