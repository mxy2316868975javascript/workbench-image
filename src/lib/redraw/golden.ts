/** 贴文案金句提炼：把完整文案整理成最多 13 组「上格金句 + 下格承接」，适配双格模板宽度。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError, messageOf } from '../errors.ts'
import type { LinkSource } from '../link/types.ts'
import { extractJson } from '../openai/extract-json.ts'
import { estimateTitleLineCount } from './template.ts'

export interface GoldenQuote {
  index: number
  top: string
  bottom: string
}

export interface GoldenExtractInput {
  rawText: string
  title?: string
  signal?: AbortSignal
}

export interface GoldenExtractResult {
  title: string
  quotes: GoldenQuote[]
  warnings: string[]
  model: string
}

export const GOLDEN_TOP_MAX = 22
export const GOLDEN_BOTTOM_MAX = 24
export const GOLDEN_MAX_QUOTES = 13
export const GOLDEN_TEXT_MAX = 20000

function chars(text: string): string[] {
  return Array.from(text)
}

function cleanText(text: string): string {
  return text
    .replace(/#[^\s#]+/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/^[\s>*-]+|^\d+[.、)]\s*/g, '')
    .replace(/^["'“”‘’《》]+|["'“”‘’《》]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function clipLine(text: string, maxChars: number): string {
  const cleaned = cleanText(text)
    .replace(/[。；;]+$/g, '')
    .trim()
  if (!cleaned) return ''
  let list = chars(cleaned)
  if (list.length > maxChars) list = list.slice(0, maxChars)
  let value = list.join('').trim()
  while (value && estimateTitleLineCount(value) > 2 && list.length > 1) {
    list = list.slice(0, -1)
    value = list.join('').trim()
  }
  return value.replace(/[，,、：:\-—]+$/g, '').trim()
}

function clipTitle(text: string, fallback: string): string {
  const cleaned = cleanText(text)
  if (!cleaned) return fallback
  const list = chars(cleaned)
  return list.length <= 20 ? cleaned : list.slice(0, 20).join('').trim()
}

function fallbackBottom(index: number): string {
  const pool = ['把这句话收藏起来，慢慢消化。', '记住这一句，在需要的时候翻出来看看。', '把这句话转给同样需要的人。']
  return pool[index % pool.length] ?? pool[0] ?? '把这句话收藏起来，慢慢消化。'
}

export function buildGoldenPrompt(input: GoldenExtractInput): string {
  const rawText = chars(input.rawText.trim()).slice(0, 12000).join('')
  const requestedTitle = input.title?.trim()
  return `你是资深自媒体编辑。请从下面这篇完整文案中提炼适合做成「上下双格图文」的金句对，最多 ${GOLDEN_MAX_QUOTES} 组。

要求：
- 每组包含 top（上格金句）与 bottom（下格承接/解释/行动提示）。
- top：8–20 个字，最多不超过 ${GOLDEN_TOP_MAX} 个字；是能单独传播、可直接排进大标题的短金句，有反差、比喻或洞察。
- bottom：最多不超过 ${GOLDEN_BOTTOM_MAX} 个字；承接 top 的解释、因果、方法或下一步行动，不能是 top 的重复。
- 按「钩子 → 洞察 → 方法 → 收束」的顺序推进，让多组之间形成完整阅读节奏；每组观点不重复。
- 必须忠实原文：不编造原文没有的数据、研究、专家或结论；可以做口语化精炼与断句，但不能改变原意。
- 输出语言与原文一致；不要输出话题标签、emoji、标题符号、书名号以外的装饰。
- ${requestedTitle ? `内容标题沿用用户输入：${requestedTitle}` : '同时生成一个不超过 20 字的内容标题；提炼不出时使用第一组 top。'}
- 只输出 JSON，不要 Markdown 代码块、不要解释：
{"title":"...","quotes":[{"top":"...","bottom":"..."}]}

完整文案：
${rawText}`
}

export function parseGoldenResponse(raw: string, input: GoldenExtractInput): { title: string; quotes: GoldenQuote[] } {
  const data = extractJson(raw, '金句提炼')
  const root = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  const list = Array.isArray(data)
    ? data
    : Array.isArray(root.quotes)
      ? root.quotes
      : Array.isArray(root.items)
        ? root.items
        : []
  const quotes: GoldenQuote[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    if (quotes.length >= GOLDEN_MAX_QUOTES) break
    let rawTop = ''
    let rawBottom = ''
    if (typeof entry === 'string') {
      rawTop = entry
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const record = entry as Record<string, unknown>
      rawTop = typeof record.top === 'string' ? record.top : typeof record.title === 'string' ? record.title : ''
      rawBottom = typeof record.bottom === 'string' ? record.bottom : typeof record.text === 'string' ? record.text : ''
    }
    const top = clipLine(rawTop, GOLDEN_TOP_MAX)
    if (!top || seen.has(top)) continue
    seen.add(top)
    const bottom = clipLine(rawBottom, GOLDEN_BOTTOM_MAX) || clipLine(fallbackBottom(quotes.length), GOLDEN_BOTTOM_MAX)
    quotes.push({ index: quotes.length, top, bottom })
  }
  if (quotes.length === 0) {
    throw new AppError({ kind: 'validation', message: '金句提炼没有返回可用的 quotes' })
  }
  const requestedTitle = cleanText(input.title ?? '')
  const modelTitle = typeof root.title === 'string' ? root.title : ''
  const title = clipTitle(requestedTitle || modelTitle, quotes[0]?.top ?? '未命名工作流')
  return { title, quotes }
}

export function fallbackGoldenQuotes(rawText: string): GoldenQuote[] {
  const sentences = rawText
    .split(/[。！？!?；;\n]+/)
    .map((line) => cleanText(line))
    .filter((line) => chars(line).length >= 4)
  const quotes: GoldenQuote[] = []
  const seen = new Set<string>()
  for (let index = 0; index < sentences.length && quotes.length < GOLDEN_MAX_QUOTES; index += 2) {
    const top = clipLine(sentences[index] ?? '', GOLDEN_TOP_MAX)
    if (!top || seen.has(top)) continue
    seen.add(top)
    const next = sentences[index + 1]
    const bottom =
      (next ? clipLine(next, GOLDEN_BOTTOM_MAX) : '') || clipLine(fallbackBottom(quotes.length), GOLDEN_BOTTOM_MAX)
    quotes.push({ index: quotes.length, top, bottom })
  }
  if (quotes.length === 0) {
    const top = clipLine(rawText, GOLDEN_TOP_MAX) || '把这段话记下来'
    quotes.push({
      index: 0,
      top,
      bottom: clipLine(fallbackBottom(0), GOLDEN_BOTTOM_MAX),
    })
  }
  return quotes
}

/** 提取金句；文本接口异常时回退本地拆句，只有 abort 会抛错。 */
export async function extractGoldenCopy(input: GoldenExtractInput): Promise<GoldenExtractResult> {
  const rawText = input.rawText.trim()
  if (!rawText) throw new AppError({ kind: 'validation', message: '请先粘贴完整文案' })
  const boundedText = chars(rawText).slice(0, GOLDEN_TEXT_MAX).join('')
  const normalizedInput: GoldenExtractInput = { ...input, rawText: boundedText }
  const model = ENDPOINTS.text.model || '未配置'

  if (!isEndpointConfigured(ENDPOINTS.text)) {
    const quotes = fallbackGoldenQuotes(boundedText)
    return {
      title: clipTitle(input.title ?? '', quotes[0]?.top ?? '未命名工作流'),
      quotes,
      warnings: ['未配置文本模型：金句使用本地拆句兜底'],
      model: '本地兜底',
    }
  }

  try {
    const { chatJson } = await import('../openai/json.ts')
    const result = await chatJson(
      { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
      {
        model: ENDPOINTS.text.model,
        messages: [
          { role: 'system', content: '你只输出合法 JSON。忠实原文，不编造事实。' },
          { role: 'user', content: buildGoldenPrompt(normalizedInput) },
        ],
        temperature: 0.55,
        stream: true,
        extra: { thinking: { type: 'disabled' } },
      },
      {
        baseMaxTokens: 4000,
        maxMaxTokens: 8000,
        retryPrompt:
          '上次输出无法解析。请只输出 JSON：{"title":"...","quotes":[{"top":"...","bottom":"..."}]}，不要代码块，字符串用双引号。',
        signal: input.signal,
        logLabel: '金句提炼',
        connectTimeoutMs: 60_000,
        idleTimeoutMs: 180_000,
        parse: (raw) => parseGoldenResponse(raw, normalizedInput),
      },
    )
    const title = clipTitle(input.title ?? '', result.data.title || result.data.quotes[0]?.top || '未命名工作流')
    return { title, quotes: result.data.quotes, warnings: [], model }
  } catch (error) {
    if (input.signal?.aborted) throw error
    const quotes = fallbackGoldenQuotes(boundedText)
    return {
      title: clipTitle(input.title ?? '', quotes[0]?.top ?? '未命名工作流'),
      quotes,
      warnings: [`金句提炼失败，已用本地拆句兜底：${messageOf(error)}`],
      model: '本地兜底',
    }
  }
}

export interface LinkRawTextInput {
  source: LinkSource
  ocrItems?: Array<{ top: string; bottom: string }>
}

/** 把链接标题、正文、标签与原图 OCR 文本按顺序合并成完整素材，去掉空项和完全重复的文本。 */
export function buildLinkRawText(input: LinkRawTextInput): string {
  const { source, ocrItems = [] } = input
  const parts: string[] = []
  const seen = new Set<string>()
  const add = (raw: string) => {
    const text = raw.replace(/\s+/g, ' ').trim()
    if (!text) return
    const key = text.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    parts.push(text)
  }
  add(source.title)
  add(source.caption)
  const tags = (source.tags ?? []).map((tag) => `#${tag.trim().replace(/^#+/, '')}`).filter((tag) => tag.length > 1)
  if (tags.length > 0) add(tags.join(' '))
  for (const item of ocrItems) {
    add(item.top)
    add(item.bottom)
  }
  return parts.join('\n')
}
