/** 链接拆解交付物：把标题、正文段落、标签、图片和摘要整理成可复制的结果。 */
import type { LinkDraft } from './types'
import { platformLabel } from './types.ts'

export interface LinkDeliveryImage {
  index: number
  /** 交付文件名，不含实际 data URL */
  source: string
  generated: string | null
}

export interface LinkDeliveryEnglish {
  title: string
  paragraphs: string[]
  tags: string[]
  summary: string
  insights: string[]
}

export interface LinkDelivery {
  title: string
  author: string
  platform: string
  url: string
  publishedAt: string
  paragraphs: string[]
  tags: string[]
  summary: string
  insights: string[]
  images: LinkDeliveryImage[]
  english: LinkDeliveryEnglish | null
  warnings: string[]
}

/** 统一从 source + noteContent + 生成结果派生交付物，避免各处各自兜底。 */
export function buildDelivery(draft: LinkDraft): LinkDelivery {
  const source = draft.source
  const segments =
    draft.noteContent?.segments
      .filter((segment) => segment.selected)
      .map((segment) => segment.text.trim())
      .filter(Boolean) ?? []
  const captionParagraphs = source?.caption
    ? source.caption
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
    : []
  const images = source?.imageUrls ?? []
  return {
    title: source?.title ?? '',
    author: source?.author ?? '',
    platform: source ? platformLabel(source.platform) : '未知平台',
    url: source?.url ?? '',
    publishedAt: source?.publishedAt ?? '',
    paragraphs: segments.length > 0 ? segments : captionParagraphs,
    tags: source?.tags ?? [],
    summary: draft.analysis?.summary ?? '',
    insights: draft.analysis?.insights ?? [],
    images: images.map((_, index) => ({
      index,
      source: `source-${index + 1}.png`,
      generated: draft.imagePlan.some((plan) => plan.index === index && plan.status === 'done')
        ? `generated-${index + 1}.png`
        : null,
    })),
    english: draft.translation
      ? {
          title: draft.translation.title,
          paragraphs: draft.translation.paragraphs.map((item) => item.text),
          tags: draft.translation.tags,
          summary: draft.translation.summary,
          insights: draft.translation.insights,
        }
      : null,
    warnings: draft.warnings,
  }
}

export function buildMarkdown(draft: LinkDraft): string {
  const delivery = buildDelivery(draft)
  const lines: string[] = [`# ${delivery.title || '链接拆解结果'}`, '']

  if (delivery.author) lines.push(`- 作者：${delivery.author}`)
  if (delivery.url) lines.push(`- 链接：${delivery.url}`)
  if (delivery.publishedAt) lines.push(`- 发布：${delivery.publishedAt}`)
  if (delivery.tags.length > 0) lines.push(`- 标签：${delivery.tags.join('、')}`)
  if (delivery.warnings.length > 0) lines.push('', `> ${delivery.warnings.join('；')}`)

  if (delivery.paragraphs.length > 0) {
    lines.push('', '## 正文', '')
    for (const paragraph of delivery.paragraphs) lines.push(paragraph, '')
  }
  if (delivery.summary) lines.push('## 摘要', '', delivery.summary, '')
  if (delivery.insights.length > 0) {
    lines.push('## 观察', '')
    for (const insight of delivery.insights) lines.push(`- ${insight}`)
    lines.push('')
  }
  if (delivery.images.length > 0) {
    lines.push('## 图片', '')
    for (const image of delivery.images) {
      lines.push(`- 第 ${image.index + 1} 张：${image.source}${image.generated ? ` / ${image.generated}` : ''}`)
    }
  }
  return lines.join('\n').trim()
}

export function buildEnglishMarkdown(draft: LinkDraft): string {
  const english = buildDelivery(draft).english
  if (!english) return ''
  const lines: string[] = [`# ${english.title || 'Untitled'}`, '']
  if (english.tags.length > 0) lines.push(`Tags: ${english.tags.join(', ')}`, '')
  if (english.paragraphs.length > 0) {
    lines.push('## Content', '')
    for (const paragraph of english.paragraphs) lines.push(paragraph, '')
  }
  if (english.summary) lines.push('## Summary', '', english.summary, '')
  if (english.insights.length > 0) {
    lines.push('## Insights', '')
    for (const insight of english.insights) lines.push(`- ${insight}`)
    lines.push('')
  }
  return lines.join('\n').trim()
}

export function buildJson(draft: LinkDraft): string {
  return JSON.stringify(buildDelivery(draft), null, 2)
}
