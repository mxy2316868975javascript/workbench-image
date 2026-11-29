/**
 * 文本/视觉模型的通用小工具：从模型输出里提取 JSON，统一读取上游错误。
 * 漫画剧本与反推提示词共用，避免两套解析逻辑漂移。
 */

/** 带 HTTP 状态的错误，供操作日志提取 httpStatus；message 保持原有可读格式 */
export class LlmHttpError extends Error {
  readonly status: number
  readonly detail: string

  constructor(status: number, detail: string) {
    super(`HTTP ${status}：${detail}`)
    this.name = 'LlmHttpError'
    this.status = status
    this.detail = detail
  }
}

/** 剥掉 markdown 围栏，截取第一个 { 到最后一个 }，容忍模型前后带说明文字 */
export function extractJson<T = unknown>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  let raw = fenced ? fenced[1] : text
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1)
  return JSON.parse(raw) as T
}

const MAX_ERROR_DETAIL = 300

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function looksLikeHtml(text: string, contentType: string | null): boolean {
  if (contentType && /text\/html/i.test(contentType)) return true
  return /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(text)
}

/** 网关错误页只保留标题，避免把整段 HTML 塞进错误信息 */
export function summarizeHtmlError(text: string, status: number, statusText: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1]
  const cleanTitle = title ? collapse(title.replace(/<[^>]+>/g, ' ')).slice(0, 120) : ''
  const label = cleanTitle || collapse(`${status} ${statusText || '未知错误'}`)
  return `上游网关返回 HTML 错误页（${label}），不是模型输出`
}

/** 从非 2xx 响应里提取可读细节，优先取 OpenAI 兼容的 error.message */
export async function readApiErrorDetail(res: Response): Promise<string> {
  let detail = res.statusText || '请求失败'
  try {
    const text = await res.text()
    const contentType = res.headers.get('content-type')
    if (looksLikeHtml(text, contentType)) {
      return summarizeHtmlError(text, res.status, res.statusText)
    }
    try {
      const json = JSON.parse(text) as { error?: { message?: string; msg?: string } }
      detail = json?.error?.message ?? json?.error?.msg ?? detail
    } catch {
      if (text.trim()) detail = collapse(text).slice(0, MAX_ERROR_DETAIL)
    }
  } catch {
    /* 保留默认 */
  }
  return detail
}

/** 从非 2xx 响应里提取可读错误，优先取 OpenAI 兼容的 error.message */
export async function readApiError(res: Response): Promise<string> {
  return `HTTP ${res.status}：${await readApiErrorDetail(res)}`
}
