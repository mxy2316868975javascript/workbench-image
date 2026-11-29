/**
 * 古风双格「保留原文」：本地把原文按标点拆成上下句，一字不改；
 * 文本模型只负责给每页写无字画面。
 */
import { contentToText, requestChatJson } from '../chat-client'
import { extractJson } from '../llm'
import { CLASSIC_MAX_CHARS } from './classic-script'
import type { ComicPage, IllustrationSettings } from '../types'
import type { OperationTrace } from '../operation-log'

export interface ClassicCoupletPair {
  t1: string
  t2: string
}

/** 按句号/分号分句，再按逗号分小句；长句按 14 字切块，保证每句都是原文子串。 */
export function splitClassicCouplets(text: string, pageCount?: number): ClassicCoupletPair[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []

  const clauses: string[] = []
  for (const sentence of normalized.split(/[。！？!?；;\n]+/)) {
    for (const raw of sentence.split(/[，,、]/)) {
      const clause = raw.trim()
      if (!clause) continue
      const chars = Array.from(clause)
      if (chars.length <= CLASSIC_MAX_CHARS) {
        clauses.push(clause)
        continue
      }
      for (let start = 0; start < chars.length; start += CLASSIC_MAX_CHARS) {
        const chunk = chars.slice(start, start + CLASSIC_MAX_CHARS).join('').trim()
        if (chunk) clauses.push(chunk)
      }
    }
  }

  const pairs: ClassicCoupletPair[] = []
  for (let index = 0; index < clauses.length; index += 2) {
    pairs.push({ t1: clauses[index], t2: clauses[index + 1] ?? '' })
  }
  const limit = pageCount && pageCount > 0 ? Math.floor(pageCount) : pairs.length
  return pairs.slice(0, limit)
}

export function buildExtractPages(pairs: ClassicCoupletPair[]): ComicPage[] {
  const now = Date.now()
  return pairs.map((pair, index) => ({
    id: `cp_extract_${now}_${index}`,
    top: { line: pair.t1, visual: '', updatedAt: now + index * 2 },
    bottom: { line: pair.t2, visual: '', updatedAt: now + index * 2 + 1 },
  }))
}

const VISUAL_SYSTEM_PROMPT = [
  '你是古风双格插画的画面编剧。下面每页的上下句已经固定，绝对不能改写。',
  '只为每页写 visualA / visualB：同一个圆脸古装小女孩在做什么、穿什么、场景和道具。',
  '角色固定：圆脸、齐刘海、深色丸子头或双髻、小眼睛、圆脸颊、半睁眼面无表情；按页面内容换朝代服装。',
  '画面里只出现主角一个角色；主体放在画面下方，顶部约 20% 留白；写清这一格的表情（好奇、无奈、困惑、委屈、平静等），不要每格都面无表情；不要写任何文字、标题、标注、对话气泡或水印。',
  '只输出 JSON，不要 markdown 围栏或解释：',
  '{"pages":[{"visualA":"上格无字画面","visualB":"下格无字画面"}]}',
].join('\n')

export function buildExtractVisualUserPrompt(options: {
  pages: ComicPage[]
  sourceText: string
  title?: string
}): string {
  const lines: string[] = []
  if (options.title?.trim()) lines.push(`主题：${options.title.trim()}`, '')
  options.pages.forEach((page, index) => {
    lines.push(
      `第 ${index + 1} 页`,
      `上句（固定）：${page.top.line || '（空）'}`,
      `下句（固定）：${page.bottom.line || '（空）'}`,
      '',
    )
  })
  lines.push('原文（只做画面参考）：', options.sourceText.trim().slice(0, 1200))
  return lines.join('\n')
}

export function fallbackClassicVisuals(pairs: ClassicCoupletPair[]): ClassicCoupletPair[] {
  return pairs.map((pair) => ({
    t1: pair.t1
      ? `同一个圆脸古装小女孩，穿古装，在与「${pair.t1}」相配的场景里，画面偏下，顶部留白`
      : '同一个圆脸古装小女孩，穿古装，站在简单背景前，画面偏下，顶部留白',
    t2: pair.t2
      ? `同一个圆脸古装小女孩，换一套服装，在与「${pair.t2}」相配的场景里，画面偏下，顶部留白`
      : '同一个圆脸古装小女孩，安静站着，画面偏下，顶部留白',
  }))
}

export interface ClassicVisualResult {
  /** 与 pages 顺序一致，只含画面描述 */
  visuals: ClassicCoupletPair[]
  warning?: string
}

export async function generateClassicVisuals(options: {
  pages: ComicPage[]
  sourceText: string
  title?: string
  textSettings: IllustrationSettings
  signal?: AbortSignal
  trace?: OperationTrace
}): Promise<ClassicVisualResult> {
  const pairs = options.pages.map((page) => ({ t1: page.top.line, t2: page.bottom.line }))
  const base = options.textSettings.textBaseUrl.trim().replace(/\/+$/, '')
  if (!base) {
    return { visuals: fallbackClassicVisuals(pairs), warning: '没有配置文本端点，画面已用通用描述兜底' }
  }
  try {
    const choice = await requestChatJson({
      baseUrl: base,
      apiKey: options.textSettings.textApiKey,
      model: options.textSettings.textModel,
      messages: [
        { role: 'system', content: VISUAL_SYSTEM_PROMPT },
        {
          role: 'user',
          content: buildExtractVisualUserPrompt({
            pages: options.pages,
            sourceText: options.sourceText,
            title: options.title,
          }),
        },
      ],
      temperature: 0.8,
      maxTokens: 8000,
      signal: options.signal,
      trace: options.trace,
    })
    if (choice.finishReason === 'length') {
      return { visuals: fallbackClassicVisuals(pairs), warning: '画面描述被 max_tokens 截断，已用通用描述兜底' }
    }
    const json = extractJson<Record<string, unknown>>(contentToText(choice.content))
    const rawPages = Array.isArray(json.pages) ? json.pages : []
    const visuals = pairs.map((pair, index) => {
      const raw = rawPages[index]
      const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
      const visualA = typeof obj.visualA === 'string' ? obj.visualA.trim() : ''
      const visualB = typeof obj.visualB === 'string' ? obj.visualB.trim() : ''
      return {
        t1: visualA || `同一个圆脸古装小女孩，在「${pair.t1}」的场景里，画面偏下，顶部留白`,
        t2: visualB || `同一个圆脸古装小女孩，在「${pair.t2}」的场景里，画面偏下，顶部留白`,
      }
    })
    return { visuals }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { visuals: fallbackClassicVisuals(pairs), warning: `画面生成失败，已用通用描述兜底：${message}` }
  }
}
