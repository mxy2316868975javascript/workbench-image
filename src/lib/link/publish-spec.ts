/** 小红书发布规格：标题/正文/话题/图片限制与统一发布载荷。纯函数，便于单测和跨导出复用。 */

export const XHS_PUBLISH_SPEC = {
  platform: 'xiaohongshu' as const,
  platformLabel: '小红书',
  titleMax: 20,
  bodyMax: 1000,
  tagsMax: 10,
  tagMaxLength: 20,
  imageMax: 18,
  aspectRatio: '3:4' as const,
  outputWidth: 1080,
  outputHeight: 1440,
  /** 图片接口兼容的竖版 3:4 请求尺寸，与 outputWidth x outputHeight 同比例 */
  requestSize: '1152x1536',
  outputSize: '1080x1440',
}

/** 链接拆解交付正文的字数目标：整段含话题和 Markdown 符号不超过 100 字。 */
export const LINK_COPY_MAX_CHARS = 100

/** 交付产物只保留最核心的 4 个标签；平台 tagsMax 仍是 10。 */
export const LINK_CORE_TAG_COUNT = 4

/** 单篇封面固定占 1 张，因此最多可选 17 张内容卡片参与交付。 */
export const XHS_CONTENT_CARD_MAX = XHS_PUBLISH_SPEC.imageMax - 1

/** 附加固定收尾图时，内容卡片上限再减 1 张（封面 + 收尾图占 2 张）。 */
export function xhsContentCardMax(appendOutro: boolean): number {
  return XHS_CONTENT_CARD_MAX - (appendOutro ? 1 : 0)
}

/** 新计划默认只勾选前 3 张内容卡片参与交付，先快速看效果；用户可在批量节点勾选更多。 */
export const XHS_DEFAULT_CONTENT_CARDS = 3

export interface LinkPublishCounts {
  title: number
  body: number
  bodyWithTags: number
  tags: number
  images: number
}

export interface LinkPublishPayload {
  platform: typeof XHS_PUBLISH_SPEC.platform
  title: string
  body: string
  tags: string[]
  tagsLine: string
  bodyWithTags: string
  counts: LinkPublishCounts
  warnings: string[]
  errors: string[]
}

export interface LinkPublishSource {
  title: string
  hook?: string
  paragraphs?: string[]
  cta?: string
  tags?: string[]
  imageCount?: number
  missingImages?: number
  extraWarnings?: string[]
  /** 封面建议生成的正文按「加粗标题 + 要点列表」的 Markdown 排版 */
  markdown?: boolean
}

export interface NormalizedTagsResult {
  tags: string[]
  droppedByLimit: boolean
  trimmedLength: boolean
}

export interface CleanLinkContentInput {
  title?: string
  titleFallbacks?: string[]
  hook?: string
  paragraphs?: string[]
  cta?: string
  coverLines?: string[]
  tags?: readonly string[]
}

export interface CleanLinkSourceResult {
  title: string
  caption: string
  tags: string[]
  warnings: string[]
}

/** 抓取/读库/重新清洗共用的源笔记文本：拆出标题与正文中的话题并合并到 tags。 */
export function cleanLinkSource(input: {
  title?: string
  caption?: string
  tags?: readonly string[]
}): CleanLinkSourceResult {
  const titleSplit = splitTitleAndTags(input.title ?? '')
  const captionSplit = splitTitleAndTags(input.caption ?? '')
  const tagsResult = mergeXhsTags(input.tags, titleSplit.tags, captionSplit.tags)
  const warnings: string[] = []
  if (tagsResult.droppedByLimit) {
    warnings.push(`标签超过 ${XHS_PUBLISH_SPEC.tagsMax} 个，发布版只保留前 ${XHS_PUBLISH_SPEC.tagsMax} 个`)
  }
  if (tagsResult.trimmedLength) {
    warnings.push(`有标签超过 ${XHS_PUBLISH_SPEC.tagMaxLength} 字，发布版已截断`)
  }
  const title =
    titleSplit.title ||
    captionSplit.title
      .split(/[\n。！？!?]/)
      .map((line) => line.trim())
      .find(Boolean) ||
    ''
  return {
    title,
    caption: captionSplit.title,
    tags: tagsResult.tags,
    warnings: [...new Set(warnings)],
  }
}

export interface CleanLinkContentResult {
  title: string
  hook: string
  paragraphs: string[]
  cta: string
  coverLines: string[]
  tags: string[]
  warnings: string[]
}

const HASHTAG_TOKEN_PATTERN = /[#＃]([^#＃\s[\]【】，。！？、；：,.!?;:）)】\]」』]+)(?:[[【][^\]】]*[\]】][#＃]?)?/gu

function cleanTagText(raw: string): string {
  let tag = raw
    .trim()
    .replace(/^[#＃]+/, '')
    .replace(/\s+/g, '')
  tag = tag.replace(/[[【][^\]】]*[\]】][#＃]?$/u, '')
  tag = tag.replace(/^[（(【[「『"'“‘]+/u, '')
  tag = tag.replace(/[，。！？、；：,.!?;:）)】\]」』"'”’]+$/u, '')
  return tag
}

/** 从标题/正文中提取 # 或 ＃ 话题，兼容 #话题[话题]# 与连续话题。 */
export function extractHashtags(text: string): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const match of text.matchAll(HASHTAG_TOKEN_PATTERN)) {
    const tag = cleanTagText(match[1] ?? '')
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags
}

/** 移除文本内的话题片段，保留正文并清理遗留空白/悬空分隔符。 */
export function stripHashtags(text: string): string {
  return text
    .replace(HASHTAG_TOKEN_PATTERN, '')
    .replace(/[ \t\u3000]{2,}/g, ' ')
    .replace(/[ \t\u3000]+\n/g, '\n')
    .replace(/\n[ \t\u3000]+/g, '\n')
    .trim()
    .replace(/^[|｜·•\-—:：,，、]+/u, '')
    .replace(/[|｜·•\-—:：,，、]+$/u, '')
    .trim()
}

export function splitTitleAndTags(text: string): { title: string; tags: string[] } {
  return { title: stripHashtags(text), tags: extractHashtags(text) }
}

export function charCount(text: string): number {
  return Array.from(text).length
}

export function normalizeXhsTitle(title: string): { title: string; truncated: boolean; originalLength: number } {
  const cleaned = splitTitleAndTags(title).title
  const chars = Array.from(cleaned)
  if (chars.length <= XHS_PUBLISH_SPEC.titleMax) {
    return { title: cleaned, truncated: false, originalLength: chars.length }
  }
  return {
    title: chars.slice(0, XHS_PUBLISH_SPEC.titleMax).join('').trimEnd(),
    truncated: true,
    originalLength: chars.length,
  }
}

function normalizeTagsDetailed(tags: readonly string[]): NormalizedTagsResult {
  const seen = new Set<string>()
  const result: string[] = []
  let droppedByLimit = false
  let trimmedLength = false
  for (const raw of tags) {
    if (typeof raw !== 'string') continue
    let tag = cleanTagText(raw)
    if (!tag) continue
    const chars = Array.from(tag)
    if (chars.length > XHS_PUBLISH_SPEC.tagMaxLength) {
      tag = chars.slice(0, XHS_PUBLISH_SPEC.tagMaxLength).join('')
      trimmedLength = true
    }
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    if (result.length >= XHS_PUBLISH_SPEC.tagsMax) {
      droppedByLimit = true
      continue
    }
    result.push(tag)
  }
  return { tags: result, droppedByLimit, trimmedLength }
}

export function normalizeXhsTags(tags: readonly string[]): string[] {
  return normalizeTagsDetailed(tags).tags
}

export interface CoreTagContext {
  /** 原笔记标题：标题里出现的话题权重最高 */
  title?: string
  /** 正文/说明文案，用于统计话题出现次数 */
  caption?: string
  /** 其他可检索文本，例如 OCR 段落或封面行 */
  extraText?: string
  /** 原标签列表：已存在的标签加基础分 */
  tags?: readonly string[]
}

/**
 * 交付标签核心度：标题命中 +3，原标签已有 +2，正文/OCR 出现每次 +1（封顶 3）；
 * 同分保留原顺序，只取前 4 个。未传上下文时等同于按原顺序取前 4。
 */
export function pickCoreTags(candidates: readonly string[], context: CoreTagContext = {}): string[] {
  const normalized = normalizeXhsTags(candidates)
  if (normalized.length <= LINK_CORE_TAG_COUNT) return normalized
  const title = context.title ?? ''
  const body = [context.caption ?? '', context.extraText ?? ''].filter(Boolean).join('\n')
  const sourceKeys = new Set(normalizeXhsTags(context.tags ?? []).map((tag) => tag.toLowerCase()))
  const countIn = (text: string, tag: string): number => {
    if (!text) return 0
    const pattern = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return (text.match(new RegExp(pattern, 'gi')) ?? []).length
  }
  return normalized
    .map((tag, index) => ({
      tag,
      index,
      score:
        (countIn(title, tag) > 0 ? 3 : 0) +
        (sourceKeys.has(tag.toLowerCase()) ? 2 : 0) +
        Math.min(3, countIn(body, tag)),
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, LINK_CORE_TAG_COUNT)
    .map((item) => item.tag)
}

export function mergeXhsTags(...groups: Array<readonly string[] | undefined>): NormalizedTagsResult {
  const flat: string[] = []
  for (const group of groups) {
    if (!group) continue
    flat.push(...group)
  }
  return normalizeTagsDetailed(flat)
}

export function formatXhsTagsLine(tags: readonly string[]): string {
  return normalizeXhsTags(tags)
    .map((tag) => `#${tag}`)
    .join(' ')
}

/** 生成正文的 Markdown 排版：加粗标题 + 要点列表 + 可选收尾。 */
export function formatMarkdownPublishBody(input: {
  hook?: string
  paragraphs?: readonly string[]
  cta?: string
}): string[] {
  const parts: string[] = []
  const hook = input.hook?.trim()
  if (hook) parts.push(`**${hook}**`)
  const bullets = (input.paragraphs ?? []).map((item) => item.trim()).filter(Boolean)
  if (bullets.length > 0) parts.push(bullets.map((item) => `- ${item}`).join('\n'))
  const cta = input.cta?.trim()
  if (cta) parts.push(cta)
  return parts
}

function truncateChars(text: string, max: number): string {
  if (max <= 0) return ''
  const chars = Array.from(text)
  if (chars.length <= max) return text
  if (max === 1) return '…'
  return `${chars
    .slice(0, max - 1)
    .join('')
    .trimEnd()}…`
}

function joinBodyParts(parts: string[]): string {
  return parts.filter(Boolean).join('\n\n')
}

/**
 * 统一文本清洗入口：标题、hook、正文、CTA、封面行不含话题，原话题合并到 tags。
 * titleFallbacks 按顺序作为标题回退；全部为空时再回退 hook/首段正文。
 */
export function cleanLinkContent(input: CleanLinkContentInput): CleanLinkContentResult {
  const warnings: string[] = []
  const titleSplit = splitTitleAndTags(input.title ?? '')
  const fallbackSplits = (input.titleFallbacks ?? []).map((value) => splitTitleAndTags(value))
  const hookSplit = splitTitleAndTags(input.hook ?? '')
  const paragraphSplits = (input.paragraphs ?? []).map((value) => splitTitleAndTags(value))
  const ctaSplit = splitTitleAndTags(input.cta ?? '')
  const coverSplits = (input.coverLines ?? []).map((value) => splitTitleAndTags(value))

  const title =
    titleSplit.title ||
    fallbackSplits.find((item) => item.title)?.title ||
    hookSplit.title ||
    paragraphSplits.find((item) => item.title)?.title ||
    ''
  if (!title) warnings.push('标题为空，发布前请补充标题')

  const tagsResult = mergeXhsTags(
    input.tags,
    titleSplit.tags,
    fallbackSplits.flatMap((item) => item.tags),
    hookSplit.tags,
    paragraphSplits.flatMap((item) => item.tags),
    ctaSplit.tags,
    coverSplits.flatMap((item) => item.tags),
  )
  if (tagsResult.droppedByLimit) {
    warnings.push(`标签超过 ${XHS_PUBLISH_SPEC.tagsMax} 个，发布版只保留前 ${XHS_PUBLISH_SPEC.tagsMax} 个`)
  }
  if (tagsResult.trimmedLength) {
    warnings.push(`有标签超过 ${XHS_PUBLISH_SPEC.tagMaxLength} 字，发布版已截断`)
  }
  const paragraphs = paragraphSplits.map((item) => item.title).filter(Boolean)
  const coverLines = coverSplits.map((item) => item.title).filter(Boolean)
  return {
    title,
    hook: hookSplit.title,
    paragraphs,
    cta: ctaSplit.title,
    coverLines,
    tags: tagsResult.tags,
    warnings: [...new Set(warnings)],
  }
}

/**
 * 从交付字段生成小红书发布载荷。
 * 完整标题/正文仍保留在 LinkDelivery 原字段中；这里的截断只影响发布版，并明确给出 warnings。
 */
export function buildLinkPublish(input: LinkPublishSource): LinkPublishPayload {
  const cleaned = cleanLinkContent({
    title: input.title,
    hook: input.hook,
    paragraphs: input.paragraphs,
    cta: input.cta,
    tags: input.tags,
  })
  const warnings = [...(input.extraWarnings ?? []), ...cleaned.warnings]
  const errors: string[] = []
  const titleResult = normalizeXhsTitle(cleaned.title)
  if (titleResult.truncated) {
    warnings.push(`标题超过 ${XHS_PUBLISH_SPEC.titleMax} 字，发布版已截断为前 ${XHS_PUBLISH_SPEC.titleMax} 字`)
  }

  const tags = cleaned.tags
  const tagsLine = tags.map((tag) => `#${tag}`).join(' ')

  const markdown = input.markdown === true
  const leadParts = markdown
    ? formatMarkdownPublishBody({ hook: cleaned.hook, paragraphs: cleaned.paragraphs })
    : [cleaned.hook, ...cleaned.paragraphs].filter(Boolean)
  const cta = cleaned.cta
  let lead = joinBodyParts(leadParts)
  let body = joinBodyParts([lead, cta])
  let bodyWithTags = joinBodyParts([body, tagsLine])

  if (charCount(bodyWithTags) > XHS_PUBLISH_SPEC.bodyMax) {
    warnings.push(
      `正文超过 ${XHS_PUBLISH_SPEC.bodyMax} 字，发布版已按段落截断；完整正文仍保留在 result.json/result.md 中`,
    )
    const fixed = joinBodyParts([cta, tagsLine])
    const separatorForFixed = fixed ? 2 : 0
    const fixedLength = charCount(fixed)
    let remaining = XHS_PUBLISH_SPEC.bodyMax - fixedLength - separatorForFixed
    const kept: string[] = []
    for (const part of leadParts) {
      const separator = kept.length > 0 ? 2 : 0
      const available = remaining - separator
      if (available <= 0) break
      const partLength = charCount(part)
      if (partLength <= available) {
        kept.push(part)
        remaining = available - partLength
      } else {
        if (available >= 2) kept.push(truncateChars(part, available))
        remaining = 0
        break
      }
    }
    lead = kept.join('\n\n')
    body = joinBodyParts([lead, cta])
    bodyWithTags = joinBodyParts([body, tagsLine])
    if (charCount(bodyWithTags) > XHS_PUBLISH_SPEC.bodyMax) {
      // 极端情况：单段 CTA + 话题行本身就超限，兜底硬截断。
      bodyWithTags = truncateChars(bodyWithTags, XHS_PUBLISH_SPEC.bodyMax)
      body = truncateChars(body, Math.min(charCount(body), XHS_PUBLISH_SPEC.bodyMax))
    }
  }

  if (markdown && charCount(bodyWithTags) > LINK_COPY_MAX_CHARS) {
    warnings.push(`发布正文 ${charCount(bodyWithTags)} 字，超过 ${LINK_COPY_MAX_CHARS} 字目标，请精简标题、要点或标签`)
  }

  const imageCount = Math.max(0, Math.trunc(input.imageCount ?? 0))
  const missingImages = Math.max(0, Math.trunc(input.missingImages ?? 0))
  if (imageCount === 0) errors.push('没有可发布的图片')
  if (imageCount > XHS_PUBLISH_SPEC.imageMax) {
    errors.push(`小红书单篇最多 ${XHS_PUBLISH_SPEC.imageMax} 张图片，当前有 ${imageCount} 张，请拆分成多篇`)
  }
  if (missingImages > 0) {
    warnings.push(`还有 ${missingImages} 张图片未生成，发布前请补齐`)
  }

  return {
    platform: XHS_PUBLISH_SPEC.platform,
    title: titleResult.title,
    body,
    tags,
    tagsLine,
    bodyWithTags,
    counts: {
      title: charCount(titleResult.title),
      body: charCount(body),
      bodyWithTags: charCount(bodyWithTags),
      tags: tags.length,
      images: imageCount,
    },
    warnings: [...new Set(warnings)],
    errors: [...new Set(errors)],
  }
}

export function isXhsOutputSize(size: string | undefined): boolean {
  return (size ?? '').trim() === XHS_PUBLISH_SPEC.outputSize
}

/** 输出包里的图片顺序名：01-cover、02-page-01、03-page-02…… */
export function xhsImageFileName(index: number, role: 'cover' | 'page' | 'outro', extension: string): string {
  const position = String(index + 1).padStart(2, '0')
  if (role === 'cover') return `${position}-cover.${extension}`
  if (role === 'outro') return `${position}-outro.${extension}`
  const page = String(Math.max(0, index - 1) + 1).padStart(2, '0')
  return `${position}-page-${page}.${extension}`
}
