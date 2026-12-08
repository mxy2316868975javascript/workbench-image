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
