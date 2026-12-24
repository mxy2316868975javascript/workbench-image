/** 链接拆解交付物：派生标题、正文段落、标签、图片和摘要。 */
import { formatDateTime } from '../date-time.ts'
import { coverTitleOf, visibleCoverLines } from './cover-brief.ts'
import { OUTRO_DEFAULT_FILE, OUTRO_IMAGE_LABEL, outroEnabled } from './outro.ts'
import { isCardStructure, quoteCardLayoutLabel } from './page-structure.ts'
import { isDeliverySelected, planSourceIndexes } from './plan-layout.ts'
import {
  buildLinkPublish,
  cleanLinkContent,
  isXhsOutputSize,
  LINK_COPY_MAX_CHARS,
  LINK_CORE_TAG_COUNT,
  type LinkPublishPayload,
  normalizeXhsTags,
  pickCoreTags,
  XHS_PUBLISH_SPEC,
} from './publish-spec.ts'
import type { LinkDraft, LinkImagePlan, LinkImageRole } from './types'
import { platformLabel } from './types.ts'

export interface LinkDeliveryPanel {
  position: string
  textLines: string[]
  illustration: string
  sourceImageIndexes: number[]
  sourceSegmentIds: string[]
}

export interface LinkDeliveryImage {
  index: number | null
  role: LinkImageRole | 'outro'
  /** 固定资源（如收尾图），不参与生成进度和缺图统计 */
  fixed?: boolean
  /** 输出页 layout（金句整页 / 金句上下双格 / 旧版上下双格等） */
  layout?: string
  /** 主要来源下标（取第一格来源；合成封面/无来源为 null） */
  sourceIndex: number | null
  /** 卡片所有来源原图下标（上下双格可来自不同原图） */
  sourceIndexes?: number[]
  /** 金句卡每格文字、画面和来源 */
  panels?: LinkDeliveryPanel[]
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
  /** 小红书发布载荷：标题/正文/话题/计数/校验，供预览复制和导出共用 */
  publish: LinkPublishPayload
}

export interface DeliveryOptions {
  /** 导出时由 pickGenerated 的结果传入，确保 result.json 和 manifest 一致 */
  generatedIndexes?: Set<number>
  /** 实际导出文件名（index → 文件名），让 Markdown/JSON 与 ZIP 内文件名一致 */
  generatedFiles?: Record<number, string>
  /** 固定收尾图在导出包里的文件名 */
  outroFile?: string
}

function deliveryLabel(plan: LinkImagePlan): string {
  if (plan.role === 'cover') return '封面'
  if (isCardStructure(plan.structure)) {
    const cardNumber = Math.max(1, plan.index)
    const layout = quoteCardLayoutLabel(plan.structure)
    const suffix = layout ? `（${layout}）` : ''
    return `卡片 ${cardNumber}${suffix}`
  }
  if (plan.sourceIndex !== null) return `第 ${plan.sourceIndex + 1} 张`
  return `第 ${plan.index + 1} 张`
}

function deliveryPanels(plan: LinkImagePlan): LinkDeliveryPanel[] | undefined {
  const panels = plan.structure?.panels ?? []
  if (panels.length === 0) return undefined
  return panels.map((panel) => ({
    position: panel.position,
    textLines: panel.textLineIndexes.map((lineIndex) => plan.textLines[lineIndex] ?? '').filter(Boolean),
    illustration: panel.content,
    sourceImageIndexes: panel.source?.imageIndexes.slice() ?? [],
    sourceSegmentIds: panel.source?.segmentIds.slice() ?? [],
  }))
}

function deliveryImages(
  sourceUrls: string[],
  plan: LinkImagePlan[],
  generatedIndexes?: Set<number>,
  generatedFiles?: Record<number, string>,
): LinkDeliveryImage[] {
  const prefix = 'generated'
  return plan
    .slice()
    .sort((left, right) => left.index - right.index)
    .map((item) => {
      const explicitFile = generatedFiles?.[item.index]
      const hasGenerated = explicitFile
        ? true
        : generatedIndexes
          ? generatedIndexes.has(item.index)
          : item.status === 'done' || item.status === 'sample'
      const sourceIndexes = planSourceIndexes(item)
      const primarySource = sourceIndexes[0] ?? item.sourceIndex
      const panels = deliveryPanels(item)
      return {
        index: item.index,
        role: item.role,
        ...(item.structure?.layout ? { layout: item.structure.layout } : {}),
        sourceIndex: primarySource,
        ...(sourceIndexes.length > 0 ? { sourceIndexes } : {}),
        ...(panels ? { panels } : {}),
        label: deliveryLabel(item),
        sourceUrl:
          item.sourceUrl ||
          (primarySource === null || primarySource === undefined ? '' : (sourceUrls[primarySource] ?? '')),
        generated: hasGenerated ? (explicitFile ?? `${prefix}-${item.index + 1}.png`) : null,
      }
    })
}

function finalizePublish(
  draft: LinkDraft,
  base: Omit<LinkDelivery, 'publish'>,
  options: { markdown?: boolean } = {},
): LinkDelivery {
  const extraWarnings: string[] = []
  const size = draft.generationConfig?.size
  if (size && !isXhsOutputSize(size)) {
    extraWarnings.push(`当前图片规格 ${size} 不是小红书 3:4（${XHS_PUBLISH_SPEC.outputSize}），建议重新生成后再发布`)
  }
  const images = base.images
  const cleaned = cleanLinkContent({
    title: base.title,
    titleFallbacks: [
      draft.source?.title ?? '',
      draft.coverBrief?.titles[0] ?? '',
      (draft.source?.caption ?? '').split(/[。\n]/)[0]?.trim() ?? '',
    ],
    hook: base.hook,
    paragraphs: base.paragraphs,
    cta: base.cta,
    coverLines: base.coverLines,
    tags: base.tags,
  })
  const markdown = options.markdown === true
  // 封面建议生成的正文按 100 字预算排版，只使用封面建议自己的前 4 个核心标签，
  // 避免原标题/原正文里的话题再次合并进来把正文撑过 100 字。
  const tagContext = {
    title: draft.source?.title ?? base.title,
    caption: [draft.source?.caption ?? '', draft.noteContent?.caption.cleaned ?? '', ...(base.paragraphs ?? [])].join(
      '\n',
    ),
    extraText: (base.coverLines ?? []).join('\n'),
    tags: base.tags ?? [],
  }
  const markdownTags = normalizeXhsTags(base.tags ?? []).slice(0, LINK_CORE_TAG_COUNT)
  const tags = markdown && markdownTags.length > 0 ? markdownTags : pickCoreTags(cleaned.tags, tagContext)
  const publish = buildLinkPublish({
    title: cleaned.title,
    hook: cleaned.hook,
    paragraphs: cleaned.paragraphs,
    cta: cleaned.cta,
    tags,
    imageCount: images.length,
    missingImages: images.filter((image) => !image.generated && !image.fixed).length,
    extraWarnings: [...extraWarnings, ...cleaned.warnings],
    markdown,
  })
  return {
    ...base,
    title: cleaned.title,
    hook: cleaned.hook,
    paragraphs: cleaned.paragraphs,
    cta: cleaned.cta,
    coverLines: cleaned.coverLines,
    tags: publish.tags,
    publish,
  }
}

/** 统一从 source + noteContent / coverBrief 派生交付物。 */
export function buildDelivery(draft: LinkDraft, options: DeliveryOptions = {}): LinkDelivery {
  const source = draft.source
  const images = source?.imageUrls ?? []
  const plan = (draft.imagePlan ?? []).filter(isDeliverySelected)
  const platform = source ? platformLabel(source.platform) : '未知平台'
  const platformCode = source?.platform ?? ''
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
  const deliveryImagesList = deliveryImages(images, plan, options.generatedIndexes, options.generatedFiles)
  if (outroEnabled(draft)) {
    deliveryImagesList.push({
      index: null,
      role: 'outro',
      fixed: true,
      sourceIndex: null,
      label: OUTRO_IMAGE_LABEL,
      sourceUrl: '',
      generated: options.outroFile ?? OUTRO_DEFAULT_FILE,
    })
  }
  return finalizePublish(
    draft,
    {
      title: coverTitle || source?.title || '',
      author: source?.author ?? '',
      platform,
      platformCode,
      url: source?.url ?? '',
      publishedAt: source?.publishedAt ?? '',
      hook: coverBrief?.hook ?? '',
      coverLines: visibleCoverLines(coverBrief)
        .map((line) => line.text)
        .filter(Boolean),
      paragraphs,
      cta: coverBrief?.cta ?? '',
      tags: coverBrief?.tags.length ? coverBrief.tags : (source?.tags ?? []),
      summary: draft.analysis?.summary ?? '',
      insights: draft.analysis?.insights ?? [],
      images: deliveryImagesList,
      warnings: draft.warnings,
    },
    { markdown: Boolean(coverBrief?.caption.length) },
  )
}

function buildChineseMarkdown(delivery: LinkDelivery): string {
  const lines: string[] = [`# ${delivery.title || '链接拆解结果'}`, '']

  if (delivery.url) lines.push(`- 链接：${delivery.url}`)
  if (delivery.publishedAt) lines.push(`- 发布：${formatDateTime(delivery.publishedAt)}`)
  if (delivery.tags.length > 0) lines.push(`- 标签：${delivery.tags.join('、')}`)
  if (delivery.warnings.length > 0) lines.push('', `> ${delivery.warnings.join('；')}`)

  const publish = delivery.publish
  lines.push('', '## 小红书发布文案', '')
  lines.push(`- 标题（${publish.counts.title}/${XHS_PUBLISH_SPEC.titleMax}）：${publish.title || '无'}`)
  lines.push(`- 话题（${publish.counts.tags}/${LINK_CORE_TAG_COUNT}）：${publish.tagsLine || '无'}`)
  lines.push(`- 正文（${publish.counts.bodyWithTags}/${LINK_COPY_MAX_CHARS}）：`, '', publish.bodyWithTags || '无')
  for (const warning of publish.warnings) lines.push(`- 提示：${warning}`)
  for (const error of publish.errors) lines.push(`- 错误：${error}`)
  lines.push('')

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

/** 单篇发布说明：方便人工核对标题/正文/话题/字数/图片顺序。 */
export function buildPublishMarkdownFromDelivery(delivery: LinkDelivery): string {
  const publish = delivery.publish
  const lines: string[] = []
  lines.push('# 小红书发布文案', '')
  lines.push('## 标题', publish.title || '（无）', '')
  lines.push(`字数：${publish.counts.title}/${XHS_PUBLISH_SPEC.titleMax}`, '')
  lines.push('## 正文（可直接粘贴，含话题标签）', publish.bodyWithTags || '（无）', '')
  lines.push(`字数（正文+话题）：${publish.counts.bodyWithTags}/${LINK_COPY_MAX_CHARS}`, '')
  lines.push('## 话题', publish.tagsLine || '（无）', '')
  lines.push(`数量：${publish.counts.tags}/${LINK_CORE_TAG_COUNT}`, '')
  lines.push('## 图片顺序', ...delivery.images.map((image) => `- ${image.label}：${image.generated ?? '未生成'}`), '')
  lines.push(`图片数量：${publish.counts.images}/${XHS_PUBLISH_SPEC.imageMax}`, '')
  if (publish.warnings.length > 0) {
    lines.push('## 警告', ...publish.warnings.map((item) => `- ${item}`), '')
  }
  if (publish.errors.length > 0) {
    lines.push('## 错误', ...publish.errors.map((item) => `- ${item}`), '')
  }
  return lines.join('\n').trim()
}

export function buildMarkdownFromDelivery(delivery: LinkDelivery): string {
  return buildChineseMarkdown(delivery)
}

export function buildJsonFromDelivery(delivery: LinkDelivery): string {
  return JSON.stringify(delivery, null, 2)
}

export function buildMarkdown(draft: LinkDraft, options: DeliveryOptions = {}): string {
  return buildMarkdownFromDelivery(buildDelivery(draft, options))
}

export function buildJson(draft: LinkDraft, options: DeliveryOptions = {}): string {
  return buildJsonFromDelivery(buildDelivery(draft, options))
}
