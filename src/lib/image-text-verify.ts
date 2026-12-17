/** 生成图文字校验（共享）：对生成图做一次 OCR，与预期文字逐行比对。 */
import { ENDPOINTS } from './endpoints.ts'
import { AppError } from './errors.ts'
import { compareLines, type TextVerifyResult } from './link/text-compare.ts'
import type { NoteVisionContext } from './noteVision.ts'
import type { ChatContentPart, ChatMessage } from './openai'
import { extractJson } from './openai/extract-json.ts'
import { chatJson } from './openai/json.ts'

export { findUnexpectedText, type TextVerifyResult } from './link/text-compare.ts'

const VERIFY_PROMPT = `你在校对一张图片里的文字。逐字提取图片中出现的所有文字行，不要修改，不要补全，不要解释。
只输出 JSON：
{"lines": ["第一行", "第二行"]}`

export async function verifyImageText(input: {
  dataUrl: string
  expectedLines: string[]
  /** 允许出现但不参与比对的行，例如配置的署名 */
  allowedLines?: string[]
  signal?: AbortSignal
  /** 模型调用日志里显示的任务名 */
  logLabel?: string
}): Promise<TextVerifyResult> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法校对' })
  }
  const ctx: NoteVisionContext = {
    endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    model: ENDPOINTS.text.model,
    signal: input.signal,
  }
  const content: ChatContentPart[] = [
    { type: 'text', text: '逐字提取这张图片里的所有文字，按行输出。' },
    { type: 'image_url', image_url: { url: input.dataUrl, detail: 'high' } },
  ]
  const messages: ChatMessage[] = [
    { role: 'system', content: VERIFY_PROMPT },
    { role: 'user', content },
  ]
  const result = await chatJson(
    ctx.endpoint,
    {
      model: ctx.model,
      messages,
      temperature: 0.1,
      stream: false,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 2_000,
      maxMaxTokens: 4_000,
      retryPrompt: '上次输出无法解析。请只输出 JSON：{"lines":["第一行","第二行"]}。',
      parse: (raw) => {
        const value = extractJson(raw)
        const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
        return Array.isArray(record.lines)
          ? record.lines.filter((line): line is string => typeof line === 'string')
          : []
      },
      signal: ctx.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 120_000,
      logLabel: input.logLabel ?? '文字校对',
    },
  )
  return compareLines(input.expectedLines, result.data, input.allowedLines)
}
