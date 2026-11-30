import { AppError } from './errors'

export interface FetchJsonOptions {
  headers?: Record<string, string>
  timeoutMs?: number
}

const MAX_ERROR_DETAIL = 300

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function looksLikeHtml(text: string, contentType: string): boolean {
  if (/text\/html/i.test(contentType)) return true
  return /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(text)
}

/** 网关错误页只保留标题，避免把整段 HTML 塞进错误信息。 */
function summarizeHtmlError(text: string, status: number, statusText: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1]
  const cleanTitle = title ? collapse(title.replace(/<[^>]+>/g, ' ')).slice(0, 120) : ''
  const label = cleanTitle || collapse(`${status} ${statusText || '未知错误'}`)
  return `上游网关返回 HTML 错误页（${label}），不是模型输出`
}

/** 从非 2xx 响应里提取可读细节，优先取 OpenAI 兼容的 error.message。 */
export async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text()
    if (!text) return response.statusText || '未知错误'
    const contentType = response.headers.get('content-type') ?? ''
    if (looksLikeHtml(text, contentType)) {
      return summarizeHtmlError(text, response.status, response.statusText)
    }
    try {
      const json = JSON.parse(text) as { error?: { message?: string; msg?: string } }
      return json.error?.message ?? json.error?.msg ?? collapse(text).slice(0, MAX_ERROR_DETAIL)
    } catch {
      return collapse(text).slice(0, MAX_ERROR_DETAIL)
    }
  } catch {
    return response.statusText || '未知错误'
  }
}

/** GET/POST 通用 JSON 请求：统一超时、HTTP 错误与网络错误。 */
export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const { headers, timeoutMs = 15_000 } = options
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...headers },
      signal: controller.signal,
    })

    if (!response.ok) {
      const detail = await readErrorDetail(response)
      throw new AppError({
        kind: 'http',
        status: response.status,
        message: `HTTP ${response.status}：${detail}`,
      })
    }

    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      const text = await response.text()
      throw new AppError({
        kind: 'http',
        status: response.status,
        message: '端点没有返回 JSON，可能是网关错误页或地址不对',
        detail: text.slice(0, 200),
      })
    }

    return (await response.json()) as T
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AppError({
        kind: 'timeout',
        message: `请求超时（${Math.round(timeoutMs / 1000)} 秒）`,
        cause: error,
      })
    }
    throw new AppError({
      kind: 'network',
      message: '网络请求失败：端点可能不可达，或没有允许浏览器跨域（CORS）',
      cause: error,
    })
  } finally {
    window.clearTimeout(timer)
  }
}
