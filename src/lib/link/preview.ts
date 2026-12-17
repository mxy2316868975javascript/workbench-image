/** 链接拆解交付物：按语言派生标题、正文段落、标签、图片和摘要。 */
import { coverTitleOf } from './cover-brief.ts'
import type { LinkImageLanguage } from './generate.ts'
import type { LinkDraft, LinkImagePlan, LinkImageRole } from './types'
import { platformLabel } from './types.ts'

export interface LinkDeliveryImage {
  index: number
  role: LinkImageRole
  /** 对应 source.imageUrls 下标；合成封面没有原图为 null */
  sourceIndex: number | null
  /** 页面展示/导出文案用的角色标签 */
  label: string
  /** 原图 URL；合成封面为空，导出包不包含原图文件 */
  sourceUrl: string
  /** 导出包里的生成图文件名 */
  generated: string | null
}

export interface LinkDelivery {
  title: string
  author: string
  /** 中文平台名，给界面展示 */
  platform: string
  /** xhs / douyin，给 manifest 和 JSON 消费方 */
  platformCode: string
  url: string
  publishedAt: string
  /** 正文首句钩子 */
  hook: string
  /** 封面上实际绘制的文字行 */
  coverLines: string[]
  paragraphs: string[]
  /** 结尾引导 */
  cta: string
  tags: string[]
  summary: string
  insights: string[]
  images: LinkDeliveryImage[]
  warnings: string[]
}

export interface DeliveryOptions {
  /** 导出时由 pickGenerated 的结果传入，确保 result.json 和 manifest 一致 */
  generatedIndexes?: Set<number>
}

function deliveryLabel(plan: LinkImagePlan, language: LinkImageLanguage): string {
  if (plan.role === 'cover') return language === 'en' ? 'Cover' : '封面'
  if (plan.sourceIndex !== null) {
    return language === 'en' ? `Image ${plan.sourceIndex + 1}` : `第 ${plan.sourceIndex + 1} 张`
  }
  return language === 'en' ? `Image ${plan.index + 1}` : `第 ${plan.index + 1} 张`
}

function deliveryImages(
  sourceUrls: string[],
  plan: LinkImagePlan[],
  language: LinkImageLanguage,
  generatedIndexes?: Set<number>,
): LinkDeliveryImage[] {
  const prefix = language === 'en' ? 'generated-en' : 'generated'
  return plan
    .slice()
    .sort((left, right) => left.index - right.index)
    .map((item) => {
      const hasGenerated = generatedIndexes
        ? generatedIndexes.has(item.index)
        : item.status === 'done' || item.status === 'sample'
      return {
        index: item.index,
        role: item.role,
        sourceIndex: item.sourceIndex,
        label: deliveryLabel(item, language),
        sourceUrl: item.sourceUrl || (item.sourceIndex === null ? '' : (sourceUrls[item.sourceIndex] ?? '')),
        generated: hasGenerated ? `${prefix}-${item.index + 1}.png` : null,
      }
    })
}

/** 统一从 source + noteContent / translation 派生交付物。 */
export function buildDelivery(
  draft: LinkDraft,
  language: LinkImageLanguage = 'zh',
  options: DeliveryOptions = {},
): LinkDelivery {
  const source = draft.source
  const images = source?.imageUrls ?? []
  const plan = (language === 'en' ? draft.enImagePlan : draft.imagePlan) ?? []
  const platform = source ? platformLabel(source.platform) : '未知平台'
  const platformCode = source?.platform ?? ''
  const selectedIds = new Set(
    draft.noteContent?.segments.filter((segment) => segment.selected).map((segment) => segment.id) ?? [],
  )

  if (language === 'en') {
    const translation = draft.translation
    const paragraphs =
      translation?.paragraphs
        .filter((item) => selectedIds.size === 0 || selectedIds.has(item.id))
        .map((item) => item.text) ?? []
    return {
      title: translation?.title ?? '',
      author: source?.author ?? '',
      platform,
      platformCode,
      url: source?.url ?? '',
      publishedAt: source?.publishedAt ?? '',
      hook: '',
      coverLines: [],
      paragraphs,
      cta: '',
      tags: translation?.tags ?? [],
      summary: translation?.summary ?? '',
      insights: translation?.insights ?? [],
      images: deliveryImages(images, plan, 'en', options.generatedIndexes),
      warnings: draft.warnings,
    }
  }

  const segments =
    draft.noteContent?.segments
      .filter((segment) => segment.selected)
      .map((segment) => segment.text.trim())
      .filter(Boolean) ?? []
  // 说明文案优先用清洗后的版本；没有再退回原来的 caption。
  const captionParagraphs = (draft.noteContent?.caption.cleaned || source?.caption || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
  const coverBrief = draft.coverBrief
  const coverTitle = coverTitleOf(coverBrief)
  // 有自动正文就用自动正文，否则回退到 OCR 段落和清洗后的说明文案。
  const paragraphs = coverBrief?.caption.length
    ? coverBrief.caption
    : segments.length > 0
      ? segments
      : captionParagraphs
  return {
    title: coverTitle || source?.title || '',
    author: source?.author ?? '',
    platform,
    platformCode,
    url: source?.url ?? '',
    publishedAt: source?.publishedAt ?? '',
    hook: coverBrief?.hook ?? '',
    coverLines: coverBrief?.coverLines.map((line) => line.text).filter(Boolean) ?? [],
    paragraphs,
    cta: coverBrief?.cta ?? '',
    tags: coverBrief?.tags.length ? coverBrief.tags : (source?.tags ?? []),
    summary: draft.analysis?.summary ?? '',
    insights: draft.analysis?.insights ?? [],
    images: deliveryImages(images, plan, 'zh', options.generatedIndexes),
    warnings: draft.warnings,
  }
}

function buildChineseMarkdown(delivery: LinkDelivery): string {
  const lines: string[] = [`# ${delivery.title || '链接拆解结果'}`, '']

  if (delivery.url) lines.push(`- 链接：${delivery.url}`)
  if (delivery.publishedAt) lines.push(`- 发布：${delivery.publishedAt}`)
  if (delivery.tags.length > 0) lines.push(`- 标签：${delivery.tags.join('、')}`)
  if (delivery.warnings.length > 0) lines.push('', `> ${delivery.warnings.join('；')}`)

  if (delivery.coverLines.length > 0) {
    lines.push('', '## 封面文案', '')
    for (const line of delivery.coverLines) lines.push(`- ${line}`)
  }

  const body = delivery.hook ? [delivery.hook, ...delivery.paragraphs] : delivery.paragraphs
  if (body.length > 0) {
    lines.push('', '## 正文', '')
    for (const paragraph of body) lines.push(paragraph, '')
  }
  if (delivery.cta) lines.push(delivery.cta, '')
  if (delivery.summary) lines.push('## 摘要', '', delivery.summary, '')
  if (delivery.insights.length > 0) {
    lines.push('## 观察', '')
    for (const insight of delivery.insights) lines.push(`- ${insight}`)
    lines.push('')
  }
  if (delivery.images.length > 0) {
    lines.push('## 图片', '')
    for (const image of delivery.images) {
      lines.push(`- ${image.label}：${image.generated ?? '未生成'}`)
    }
  }
  return lines.join('\n').trim()
}

function buildEnglishMarkdownFrom(delivery: LinkDelivery): string {
  const lines: string[] = [`# ${delivery.title || 'Untitled'}`, '']
  if (delivery.url) lines.push(`- URL: ${delivery.url}`)
  if (delivery.publishedAt) lines.push(`- Published: ${delivery.publishedAt}`)
  if (delivery.url || delivery.publishedAt) lines.push('')
  if (delivery.warnings.length > 0) lines.push(`> ${delivery.warnings.join('; ')}`, '')
  if (delivery.tags.length > 0) lines.push(`Tags: ${delivery.tags.join(', ')}`, '')
  if (delivery.paragraphs.length > 0) {
    lines.push('## Content', '')
    for (const paragraph of delivery.paragraphs) lines.push(paragraph, '')
  }
  if (delivery.summary) lines.push('## Summary', '', delivery.summary, '')
  if (delivery.insights.length > 0) {
    lines.push('## Insights', '')
    for (const insight of delivery.insights) lines.push(`- ${insight}`)
    lines.push('')
  }
  if (delivery.images.length > 0) {
    lines.push('## Images', '')
    for (const image of delivery.images) {
      lines.push(`- ${image.label}: ${image.generated ?? 'not generated'}`)
    }
  }
  return lines.join('\n').trim()
}

export function buildMarkdownFromDelivery(delivery: LinkDelivery, language: LinkImageLanguage = 'zh'): string {
  return language === 'en' ? buildEnglishMarkdownFrom(delivery) : buildChineseMarkdown(delivery)
}

export function buildJsonFromDelivery(delivery: LinkDelivery): string {
  return JSON.stringify(delivery, null, 2)
}

export function buildMarkdown(
  draft: LinkDraft,
  language: LinkImageLanguage = 'zh',
  options: DeliveryOptions = {},
): string {
  return buildMarkdownFromDelivery(buildDelivery(draft, language, options), language)
}

export function buildJson(draft: LinkDraft, language: LinkImageLanguage = 'zh', options: DeliveryOptions = {}): string {
  return buildJsonFromDelivery(buildDelivery(draft, language, options))
}
