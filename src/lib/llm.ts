/**
 * 文本/视觉模型的通用小工具：从模型输出里提取 JSON，统一读取上游错误。
 * 漫画剧本与反推提示词共用，避免两套解析逻辑漂移。
 */

/** 剥掉 markdown 围栏，截取第一个 { 到最后一个 }，容忍模型前后带说明文字 */
export function extractJson<T = unknown>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  let raw = fenced ? fenced[1] : text
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1)
  return JSON.parse(raw) as T
}

/** 从非 2xx 响应里提取可读错误，优先取 OpenAI 兼容的 error.message */
export async function readApiError(res: Response): Promise<string> {
  let detail = res.statusText || '请求失败'
  try {
    const text = await res.text()
    try {
      const json = JSON.parse(text) as { error?: { message?: string; msg?: string } }
      detail = json?.error?.message ?? json?.error?.msg ?? detail
    } catch {
      if (text) detail = text.slice(0, 300)
    }
  } catch {
    /* 保留默认 */
  }
  return `HTTP ${res.status}：${detail}`
}
