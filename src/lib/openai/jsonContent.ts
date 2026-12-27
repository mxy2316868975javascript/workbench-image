import { hasCompleteJson } from './extract-json.ts'

export interface ChatJsonContentResult {
  content: string
  reasoning: string
  finishReason: string | null
}

export type ChatContentParse<T> = { ok: true; data: T; raw: string } | { ok: false; truncated: boolean; error: unknown }

/** 解析正文或 reasoning 里的 JSON；finish=length 时拒绝被截断的半截内容。 */
export function parseChatJsonContent<T>(result: ChatJsonContentResult, parse: (raw: string) => T): ChatContentParse<T> {
  let lastError: unknown = null
  let truncated = false

  const content = result.content.trim()
  if (content) {
    if (result.finishReason === 'length' && !hasCompleteJson(result.content)) {
      truncated = true
    } else {
      try {
        return { ok: true, data: parse(content), raw: content }
      } catch (error) {
        lastError = error
      }
    }
  }

  const reasoning = result.reasoning.trim()
  if (reasoning) {
    if (result.finishReason === 'length' && !hasCompleteJson(result.reasoning)) {
      truncated = true
    } else {
      try {
        return { ok: true, data: parse(reasoning), raw: reasoning }
      } catch (error) {
        if (!lastError) lastError = error
      }
    }
  }

  return { ok: false, truncated, error: lastError }
}
