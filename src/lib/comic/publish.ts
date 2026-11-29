/**
 * 发布层：标题、正文、6 个标签、封面建议。
 * 没有文本端点或生成失败时用页面文案兜底，保证交付不断。
 */
import { extractJson } from '../llm'
import type { AdhdDeck, ComicPage, IllustrationPublish } from '../types'

export const PUBLISH_BIG_TAGS = ['#古风双格', '#图文', '#有道理的话']
export const PUBLISH_SMALL_TAGS = ['#诗句', '#国风', '#人物故事']
export const DEFAULT_PUBLISH_TAGS = [...PUBLISH_BIG_TAGS, ...PUBLISH_SMALL_TAGS]

/** 兜底文案只串页面原文，不引入与古风句式无关的现代口吻。 */
export function fallbackPublish(
  pages: ComicPage[],
  title?: string,
): IllustrationPublish {
  const lines = pages
    .map((page) => [page.top.line.trim(), page.bottom.line.trim()].filter(Boolean).join('，'))
    .filter(Boolean)
  const headline =
    title?.trim() ||
    pages[3]?.bottom.line?.trim() ||
    pages[3]?.top.line?.trim() ||
    pages[0]?.top.line?.trim() ||
    '双格图文'
  return {
    title: headline,
    body: lines.slice(0, 5).join('\n') || '暂无文案',
    tags: [...DEFAULT_PUBLISH_TAGS],
    coverIndex: 0,
    generatedAt: Date.now(),
  }
}

function normalizeTags(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,，、/]+/)
      : []
  const out: string[] = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const tag = item.trim().replace(/^#+/, '')
    if (!tag) continue
    const value = `#${tag}`
    if (!out.includes(value)) out.push(value)
  }
  return out
}

export function parsePublish(text: string, pages: ComicPage[]): IllustrationPublish {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回发布文案')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的发布文案不是合法 JSON')
  }
  const fallback = fallbackPublish(pages, typeof json.title === 'string' ? json.title : undefined)
  const title = typeof json.title === 'string' ? json.title.trim() : ''
  const body = typeof json.body === 'string' ? json.body.trim() : ''
  const tags = normalizeTags(json.tags)
  const cover = Number(json.coverIndex)
  return {
    title: title || fallback.title,
    body: body || fallback.body,
    tags:
      tags.length >= 6
        ? tags.slice(0, 8)
        : [...tags, ...DEFAULT_PUBLISH_TAGS.filter((tag) => !tags.includes(tag))].slice(0, 6),
    coverIndex: Number.isFinite(cover)
      ? Math.min(Math.max(0, Math.round(cover)), Math.max(0, pages.length - 1))
      : 0,
    generatedAt: Date.now(),
  }
}

export function countSentences(body: string): number {
  return body
    .split(/[。！？!?\n]+/)
    .map((item) => item.trim())
    .filter(Boolean).length
}

export interface PublishWarning {
  level: 'warn' | 'info'
  message: string
}

export function validatePublish(
  publish: IllustrationPublish,
  pages: ComicPage[],
): PublishWarning[] {
  const warnings: PublishWarning[] = []
  if (!publish.title.trim()) warnings.push({ level: 'warn', message: '标题为空' })
  const sentences = countSentences(publish.body)
  if (sentences < 3 || sentences > 5) {
    warnings.push({ level: 'warn', message: `正文 ${sentences} 句，建议 3-5 句` })
  }
  if (publish.tags.length !== 6) {
    warnings.push({
      level: 'warn',
      message: `标签 ${publish.tags.length} 个，建议 6 个（3 大词 + 3 小词）`,
    })
  }
  if (publish.coverIndex !== 0) {
    warnings.push({ level: 'info', message: '封面建议用第 1 页（画面悬念页）' })
  }
  const fourth = pages[3]
  if (fourth?.bottom.line && publish.title && !publish.title.includes(fourth.bottom.line.slice(0, 4))) {
    warnings.push({ level: 'info', message: '标题没有取自第 4 页，可考虑用第 4 页原句' })
  }
  return warnings
}

export function buildPublishMarkdown(
  publish: IllustrationPublish,
  pages: ComicPage[],
): string {
  const lines = [
    `# ${publish.title || '未命名发布文案'}`,
    '',
    '## 标题',
    '',
    publish.title,
    '',
    '## 正文',
    '',
    publish.body,
    '',
    '## 标签',
    '',
    publish.tags.join(' '),
    '',
    '## 封面',
    '',
    `第 ${publish.coverIndex + 1} 页`,
    '',
    '## 图片顺序',
    '',
  ]
  pages.forEach((page, index) => {
    lines.push(`${String(index + 1).padStart(2, '0')} · ${page.top.line} / ${page.bottom.line}`)
  })
  return `${lines.join('\n').trimEnd()}\n`
}

/** 双格逐页文案：供古风双格导出「文案.md」。 */
export function buildPagesMarkdown(title: string, pages: ComicPage[]): string {
  const lines = [`# ${title || '双格图文'}`, '', `> 上下双格 · ${pages.length} 页正文`, '']
  pages.forEach((page, index) => {
    lines.push(
      `## 第 ${index + 1} 页`,
      '',
      `- 上格：${page.top.line || '（空）'}`,
      `- 下格：${page.bottom.line || '（空）'}`,
    )
    if (page.top.visual) lines.push(`- 上格画面：${page.top.visual}`)
    if (page.bottom.visual) lines.push(`- 下格画面：${page.bottom.visual}`)
    lines.push('')
  })
  return lines.join('\n')
}

/** ADHD 卡片导出「行动清单.md」：按卡片顺序列行动、时间与完成标志。 */
export function buildAdhdMarkdown(deck: AdhdDeck): string {
  const lines = [`# ${deck.title || '行动清单'}`, '']
  if (deck.nextAction) lines.push(`**现在开始：** ${deck.nextAction}`, '')
  deck.cards.forEach((card, index) => {
    lines.push(
      `## 第 ${index + 1} 步 · ${card.action || '（空）'}`,
      '',
      card.timeEstimate ? `- 时间：${card.timeEstimate}` : '',
      ...card.bullets.map((bullet) => `- ${bullet}`),
      card.done ? `- 完成后：${card.done}` : '',
      '',
    )
  })
  return `${lines.filter((line) => line !== undefined).join('\n').trimEnd()}\n`
}

