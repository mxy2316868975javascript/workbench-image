/** 生成图文字校对：对生成图再做一次 OCR，与预期文字逐行比对。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { NoteVisionContext } from '../noteVision.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { chatJson } from '../openai/json.ts'
import { compareLines, type GlyphIssue, type TextVerifyResult } from './text-compare.ts'

export { findUnexpectedText, type TextVerifyResult } from './text-compare.ts'

const VERIFY_PROMPT = `你在校对一张图片里的文字，并检查汉字字形是否正确。
1. 逐字提取图片中出现的所有文字行，不要修改，不要补全，不要解释。
2. 逐字检查每个汉字的字形：缺笔少画（如少一点、少一横）、多笔、断笔、部件粘连、结构错误、写成形近字或残缺字，都算字形错误。即使能根据上下文猜出原本想写的字，也要把看到的错字记入 glyphErrors，不要自动纠正。
只输出 JSON：
{"lines": ["第一行", "第二行"], "glyphErrors": [{"char": "有问题的单字", "line": "它所在的整行原文", "detail": "具体问题，如右半部分少一点"}]}
没有字形错误时 glyphErrors 输出空数组。`

export async function verifyImageText(input: {
  dataUrl: string
  expectedLines: string[]
  /** 允许出现但不参与比对的行，例如配置的署名 */
  allowedLines?: string[]
  signal?: AbortSignal
}): Promise<TextVerifyResult> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法校对' })
  }
  const ctx: NoteVisionContext = {
    endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    model: ENDPOINTS.text.model,
    signal: input.signal,
  }
  const content: ChatContentPart[] = [
    { type: 'text', text: '逐字提取这张图片里的所有文字，按行输出，并检查每个字的字形是否规范完整。' },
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
      retryPrompt:
        '上次输出无法解析。请只输出 JSON：{"lines":["第一行","第二行"],"glyphErrors":[{"char":"错字","line":"所在行","detail":"字形问题"}]}。',
      parse: (raw) => {
        const value = extractJson(raw)
        const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
        const lines = Array.isArray(record.lines)
          ? record.lines.filter((line): line is string => typeof line === 'string')
          : []
        const glyphErrors: GlyphIssue[] = []
        if (Array.isArray(record.glyphErrors)) {
          for (const item of record.glyphErrors) {
            if (typeof item !== 'object' || item === null) continue
            const entry = item as Record<string, unknown>
            const char = typeof entry.char === 'string' ? entry.char.trim().slice(0, 4) : ''
            if (!char) continue
            const line = typeof entry.line === 'string' ? entry.line.trim().slice(0, 200) : ''
            const detail = typeof entry.detail === 'string' ? entry.detail.trim().slice(0, 120) : ''
            glyphErrors.push({ char, ...(line ? { line } : {}), ...(detail ? { detail } : {}) })
          }
        }
        return { lines, glyphErrors }
      },
      signal: ctx.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 120_000,
      logLabel: '链接拆解·文字校对',
    },
  )
  return compareLines(input.expectedLines, result.data.lines, input.allowedLines, result.data.glyphErrors)
}
