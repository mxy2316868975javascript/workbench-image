/**
 * 古风双格单页文案重写：只改一页，保留其他页。
 * 诗句必须给出处，古今对照必须遵守「人物大运未到的时候 / 也只能…」。
 */
import { contentToText, requestChatJson } from '../chat-client'
import { extractJson } from '../llm'
import {
  CLASSIC_MAX_CHARS,
  CLASSIC_MIN_CHARS,
  CLASSIC_MODE_LABELS,
  CLASSIC_TONE_LABELS,
  CLASSIC_FIGURE_POOL,
} from './classic-script'
import type { ClassicCopyMode, ClassicTone, ComicPage } from '../types'
import type { IllustrationSettings } from '../types'
import type { OperationTrace } from '../operation-log'

export interface ClassicPageRewriteResult {
  t1: string
  t2: string
  visualA: string
  visualB: string
  mode: 'contrast' | 'couplet'
  source?: string
  warnings: string[]
}

const REWRITE_SYSTEM_PROMPT = [
  '你是古风双格大字的单页重写编剧。只重写用户指定的这一页，不要输出其他页。',
  '整组主题和口吻保持不变；上下格每格 6-14 个汉字，一行，不加句号。',
  '',
  '## 句式',
  '- contrast 古今对照：上格必须严格是「{真实历史人物}大运未到的时候」；下格必须以「也只能」或「也只是」开头，接具体处境。',
  '- couplet 诗句拆句：上下格必须是同一句真实古诗/俗语/金句的上下半句，原句连续，不改写、不编造；必须返回 source（诗名/作者/出处）。',
  '- 当前页已经指定句式时，必须沿用；没有指定时按用户给的整体句式选择。',
  '',
  '## 人物池',
  ...CLASSIC_FIGURE_POOL.map((item) => `- ${item.name}：${item.lowPoint}`),
  '优先从池中选；用池外人物时必须是真实历史人物，并有明确的早年低谷。',
  '',
  '## 输出',
  '只输出 JSON，不要 markdown 围栏或解释：',
  '{"t1":"上格大字","t2":"下格大字","visualA":"上格无字画面","visualB":"下格无字画面","mode":"contrast|couplet","source":"诗句出处或人物典故"}',
].join('\n')

export function buildClassicRewriteUserPrompt(options: {
  title?: string
  page: ComicPage
  pageIndex: number
  pageCount: number
  copyMode?: ClassicCopyMode
  tone?: ClassicTone
  instruction?: string
  referenceCopy?: string
  sourceText?: string
}): string {
  const mode = options.copyMode ?? 'mixed'
  const tone = options.tone ?? 'wry'
  return [
    options.title?.trim() ? `主题：${options.title.trim()}` : '',
    `整组句式：${CLASSIC_MODE_LABELS[mode]}`,
    `整组口吻：${CLASSIC_TONE_LABELS[tone]}`,
    `第 ${options.pageIndex + 1} 页 / 共 ${options.pageCount} 页`,
    `当前上格：${options.page.top.line || '（空）'}`,
    `当前下格：${options.page.bottom.line || '（空）'}`,
    `当前上格画面：${options.page.top.visual || '（空）'}`,
    `当前下格画面：${options.page.bottom.visual || '（空）'}`,
    options.page.top.captionMode ? `当前页句式：${options.page.top.captionMode}` : '',
    options.instruction?.trim() ? `修改要求：${options.instruction.trim()}` : '',
    options.referenceCopy?.trim()
      ? [
          '参考文案（只模仿句式、节奏和口吻；不要照抄内容、人物或原句）：',
          options.referenceCopy.trim().slice(0, 1000),
        ].join('\n')
      : '',
    options.sourceText?.trim()
      ? ['原文（只做主题参考）：', options.sourceText.trim().slice(0, 1200)].join('\n')
      : '',
    '请只重写这一页，输出 JSON。',
  ]
    .filter(Boolean)
    .join('\n')
}

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function fitCaption(value: unknown, warnings: string[], label: string): string {
  const text = pick(value)
  const chars = Array.from(text)
  if (chars.length > CLASSIC_MAX_CHARS) {
    warnings.push(`${label}超过 ${CLASSIC_MAX_CHARS} 字，已截断`)
    return chars.slice(0, CLASSIC_MAX_CHARS).join('')
  }
  if (chars.length > 0 && chars.length < CLASSIC_MIN_CHARS) {
    warnings.push(`${label}少于 ${CLASSIC_MIN_CHARS} 字，建议再具体一点`)
  }
  return text
}

export function parseClassicPageRewrite(
  text: string,
  fallbackMode: 'contrast' | 'couplet',
): ClassicPageRewriteResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回重写结果')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('重写结果不是合法 JSON，请重试')
  }
  const warnings: string[] = []
  const t1 = fitCaption(json.t1, warnings, '上格')
  const t2 = fitCaption(json.t2, warnings, '下格')
  const visualA = pick(json.visualA)
  const visualB = pick(json.visualB)
  if (!t1 || !t2 || !visualA || !visualB) {
    throw new Error('重写结果缺少大字或画面')
  }
  const mode: 'contrast' | 'couplet' =
    json.mode === 'contrast' || json.mode === 'couplet' ? json.mode : fallbackMode
  const source = pick(json.source)
  if (mode === 'contrast') {
    if (!/大运未到的时候$/.test(t1)) warnings.push('上格应严格写成「人物大运未到的时候」')
    if (!/^(也只能|也只是)/.test(t2)) warnings.push('下格应以「也只能」或「也只是」开头')
  } else if (!source) {
    warnings.push('诗句缺少出处，请补 source')
  }
  return { t1, t2, visualA, visualB, mode, source: source || undefined, warnings }
}

export async function rewriteClassicPageCopy(options: {
  textSettings: IllustrationSettings
  page: ComicPage
  pageIndex: number
  pageCount: number
  title?: string
  copyMode?: ClassicCopyMode
  tone?: ClassicTone
  instruction?: string
  referenceCopy?: string
  sourceText?: string
  signal?: AbortSignal
  trace?: OperationTrace
}): Promise<ClassicPageRewriteResult> {
  const base = options.textSettings.textBaseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置正文配图的文本端点')
  const fallbackMode: 'contrast' | 'couplet' =
    options.page.top.captionMode ??
    (options.copyMode === 'contrast' ? 'contrast' : 'couplet')
  const choice = await requestChatJson({
    baseUrl: base,
    apiKey: options.textSettings.textApiKey,
    model: options.textSettings.textModel,
    messages: [
      { role: 'system', content: REWRITE_SYSTEM_PROMPT },
      {
        role: 'user',
        content: buildClassicRewriteUserPrompt({
          title: options.title,
          page: options.page,
          pageIndex: options.pageIndex,
          pageCount: options.pageCount,
          copyMode: options.copyMode,
          tone: options.tone,
          instruction: options.instruction,
          referenceCopy: options.referenceCopy,
          sourceText: options.sourceText,
        }),
      },
    ],
    temperature: 0.85,
    maxTokens: 2000,
    signal: options.signal,
    trace: options.trace,
  })
  if (choice.finishReason === 'length') {
    throw new Error('重写结果被 max_tokens 截断，请重试')
  }
  const required: 'contrast' | 'couplet' | undefined =
    options.page.top.captionMode ??
    (options.copyMode === 'contrast'
      ? 'contrast'
      : options.copyMode === 'couplet'
        ? 'couplet'
        : undefined)
  const result = parseClassicPageRewrite(contentToText(choice.content), fallbackMode)
  const looksContrast = /大运未到的时候$/.test(result.t1) || /^(也只能|也只是)/.test(result.t2)
  if (required === 'couplet' && looksContrast) {
    throw new Error('这一页要求诗句拆句，模型却写成了历史人物对照，请重试')
  }
  if (required === 'contrast' && !looksContrast) {
    throw new Error('这一页要求古今对照，模型却写成了别的句式，请重试')
  }
  return { ...result, mode: required ?? result.mode }
}
