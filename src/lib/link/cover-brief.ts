/** 封面建议解析：纯函数，不依赖网络模块，便于单测。 */
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { stripAuthorLines } from './author-filter.ts'
import {
  charCount,
  extractHashtags,
  formatMarkdownPublishBody,
  formatXhsTagsLine,
  LINK_COPY_MAX_CHARS,
  LINK_CORE_TAG_COUNT,
  mergeXhsTags,
  normalizeXhsTags,
  splitTitleAndTags,
  stripHashtags,
  XHS_PUBLISH_SPEC,
} from './publish-spec.ts'
import type { LinkCoverBrief, LinkCoverLine, LinkCoverLineRole } from './types'

const COVER_LINE_ROLES: LinkCoverLineRole[] = ['title', 'series', 'badge', 'other']
const MAX_COVER_LINES = 4
const MAX_CAPTION_ITEMS = 4

function readText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

/** 模型偶尔自己加粗或加列表符号时去掉，排版统一由程序生成。 */
function stripMarkdownWrapper(text: string): string {
  return text
    .replace(/^\*\*(.+)\*\*$/u, '$1')
    .replace(/^\s*[-*+]\s+/u, '')
    .trim()
}

function readRole(value: unknown): LinkCoverLineRole {
  return COVER_LINE_ROLES.includes(value as LinkCoverLineRole) ? (value as LinkCoverLineRole) : 'other'
}

/** 标签去重、去 #、只留最核心的 4 个；顺序保持模型给出的「系列 / 泛词 / 长尾」。 */
function normalizeTags(value: unknown): string[] {
  return normalizeXhsTags(
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [],
  ).slice(0, LINK_CORE_TAG_COUNT)
}

function parseCoverLines(value: unknown, tagsOut: string[] = []): LinkCoverLine[] {
  const lines: LinkCoverLine[] = []
  for (const item of Array.isArray(value) ? value : []) {
    const record = typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : null
    const raw = readText(record ? record.text : item, 60)
    if (!raw) continue
    const rawRole = record
      ? String(record.role ?? '')
          .trim()
          .toLowerCase()
      : ''
    if (rawRole === 'subtitle' || rawRole === '副标题') continue
    tagsOut.push(...extractHashtags(raw))
    const text = stripEpisodeCountLabel(stripHashtags(raw).slice(0, 40))
    if (!text || isNoiseCoverLine(text)) continue
    lines.push({ role: record ? readRole(record.role) : 'other', text, fromSource: record?.fromSource === true })
    if (lines.length >= 6) break
  }
  return lines
}

/** 话题标签、栏目条、账号水印这类行不能当封面文字或图上文字。 */
export function isNoiseCoverLine(text: string): boolean {
  if (/[#＃]/.test(text)) return true
  if (/^\s*第\s*\d+\s*[集期季]\s*[|｜]/.test(text)) return true
  if (/(?:^|\s)(?:话题|标签|tags?)\s*[:：]/i.test(text)) return true
  return false
}

/** 识别原封面里必须保留的结构行：系列名、期数、条数、合集。 */
function isStructuralCoverLine(text: string): boolean {
  if (isNoiseCoverLine(text)) return false
  if (text.length > 32) return false
  return (
    /第\s*\d+\s*[期集季]/.test(text) ||
    /\d+\s*[个条]/.test(text) ||
    /\b(?:vol(?:ume)?|ep)\b/i.test(text) ||
    /合集/.test(text)
  )
}

function roleOfSourceLine(text: string): LinkCoverLineRole {
  if (/第\s*\d+\s*[期集季]/.test(text)) return 'badge'
  return 'series'
}

function lineKey(text: string): string {
  return text.toLowerCase().replace(/[\s·•,，。.!！?？:：;；\-—_/|()（）[\]【】]/g, '')
}

/** 默认不选标题时：优先沿用原封面自己的中文标题行，避免把平台原标题再当作第一行标题。 */
export function preferredOriginalCoverTitle(lines: string[]): string {
  const cleaned = stripAuthorLines(lines, '', []).map((line) => stripHashtags(line).trim())
  return (
    cleaned.find(
      (line) => line && /[\u3400-\u9fff]/.test(line) && Array.from(line).length >= 4 && !isNoiseCoverLine(line),
    ) ?? ''
  )
}

/** 封面实际展示/成图/交付的行：未开启期数时过滤 badge，stored coverLines 保持不动。 */
export function visibleCoverLines(brief: LinkCoverBrief | null | undefined): LinkCoverLine[] {
  if (!brief) return []
  return brief.includeIssue === true ? brief.coverLines : brief.coverLines.filter((line) => line.role !== 'badge')
}

/** 当前交付标题：选中的候选标题；显式不选时返回空串，由交付层回退原标题。 */
export function coverTitleOf(brief: LinkCoverBrief | null | undefined): string {
  if (!brief || brief.selectedTitle === null) return ''
  const candidate = splitTitleAndTags(brief.titles[brief.selectedTitle] ?? brief.titles[0] ?? '').title
  if (candidate) return candidate
  const lineTitle = brief.coverLines?.find((line) => line.role === 'title')?.text ?? ''
  return stripHashtags(lineTitle).trim()
}

/** 封面图上主标题行应显示的文字：不选候选标题时优先使用封面自己的标题行，避免把平台原标题塞进封面。 */
export function coverLineTitleOf(brief: LinkCoverBrief | null | undefined, sourceTitle: string): string {
  const cleanSourceTitle = splitTitleAndTags(sourceTitle).title
  if (!brief) return Array.from(cleanSourceTitle).slice(0, XHS_PUBLISH_SPEC.titleMax).join('')
  if (brief.selectedTitle === null) {
    const lineTitle = stripHashtags(brief.coverLines?.find((line) => line.role === 'title')?.text ?? '').trim()
    return Array.from(lineTitle || cleanSourceTitle)
      .slice(0, XHS_PUBLISH_SPEC.titleMax)
      .join('')
  }
  const title = coverTitleOf(brief)
  if (title) return title
  return (
    stripHashtags(brief.coverLines?.find((line) => line.role === 'title')?.text ?? '').trim() ||
    Array.from(cleanSourceTitle).slice(0, XHS_PUBLISH_SPEC.titleMax).join('')
  )
}

/** 编辑封面某一行；改到主标题行时同步候选标题，保证交付标题与封面文字一致。 */
export function editCoverLine(brief: LinkCoverBrief, index: number, text: string): LinkCoverBrief {
  const cleanText = stripEpisodeCountLabel(stripHashtags(text))
  const lines = brief.coverLines.map((line, itemIndex) => {
    if (itemIndex !== index) return line
    const limit = line.role === 'title' ? XHS_PUBLISH_SPEC.titleMax : 40
    return { ...line, text: Array.from(cleanText).slice(0, limit).join(''), fromSource: false }
  })
  const titleText = lines.find((line) => line.role === 'title')?.text.trim() ?? ''
  const titles = titleText
    ? brief.titles.map((item, itemIndex) => (itemIndex === brief.selectedTitle ? titleText : item))
    : brief.titles
  const tags = mergeXhsTags(brief.tags, extractHashtags(text)).tags.slice(0, LINK_CORE_TAG_COUNT)
  return { ...brief, titles, coverLines: lines, coverLine: lines[0]?.text ?? brief.coverLine, tags }
}

/** 同一角色只留一条：优先原封面行，避免中英文各写一遍。 */
function dedupeCoverLines(lines: LinkCoverLine[]): LinkCoverLine[] {
  const out: LinkCoverLine[] = []
  for (const line of lines) {
    if ((line.role as string) === 'subtitle') continue
    const text = line.text.trim()
    const key = lineKey(text)
    if (!key || (line.role !== 'title' && isNoiseCoverLine(text))) continue
    // 任何角色下重复的整行都只留一条。
    if (out.some((item) => lineKey(item.text) === key)) continue
    if (line.role === 'other') {
      out.push({ ...line, text })
      continue
    }
    const existingIndex = out.findIndex((item) => item.role === line.role)
    if (existingIndex < 0) {
      out.push({ ...line, text })
      continue
    }
    const existing = out[existingIndex]
    if (existing && !existing.fromSource && line.fromSource) out[existingIndex] = { ...line, text }
  }
  return out.slice(0, MAX_COVER_LINES)
}

/**
 * 标题不带总数：只删掉「6条…」这类前导条数，不猜本期有几条。
 * 条数只能由 countEpisodeFacts 从正文编号里数出来。
 */
function scopeTitleCount(lines: LinkCoverLine[]): LinkCoverLine[] {
  const titleIndex = lines.findIndex((line) => line.role === 'title')
  if (titleIndex < 0) return lines
  const title = lines[titleIndex]
  if (!title) return lines
  const match = title.text.match(/^(\d+)\s*[条个]\s*/)
  if (!match) return lines
  const rest = title.text.slice(match[0].length).replace(/^[，,、\s]+/, '')
  if (!rest) return lines
  return lines.map((line, index) => (index === titleIndex ? { ...line, text: rest } : line))
}

/** 从正文的 1./2./3. 编号里数本期条数；数不出来返回 null，绝不猜。 */
export function countEpisodeFacts(texts: string[]): number | null {
  const numbers = new Set<number>()
  for (const text of texts) {
    for (const line of text.split(/\n+/)) {
      const match = line.trim().match(/^(\d{1,3})\s*[.、)）:：]\s*\S/)
      if (!match) continue
      const value = Number(match[1])
      if (value >= 1 && value <= 200) numbers.add(value)
    }
  }
  if (numbers.size < 3 || !numbers.has(1)) return null
  const max = Math.max(...numbers)
  // 要求编号基本连续，避免把 1. / 500. 这种误当成清单。
  if (max < 3 || numbers.size < max * 0.8) return null
  return max
}

/** 全局移除封面上的「本期 N 条」文案；仅用于清理文案，不再补写条数。 */
export function stripEpisodeCountLabel(text: string): string {
  return text
    .replace(/\s*[·•]?\s*本期\s*\d+\s*[条个]/g, '')
    .replace(/(?:\s*[·•]\s*){2,}/g, ' · ')
    .replace(/^[·•\s]+|[·•\s]+$/g, '')
    .trim()
}

/**
 * 候选标题也做数字校验：前导「6个」和「第5条」只能来自可信条数。
 * 不知道本期条数时删掉这些数字，避免标题承诺一个不存在的事实。
 */
export function sanitizeCandidateTitles(titles: string[], episodeCount: number | null): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of titles) {
    let text = stripHashtags(raw).trim()
    if (!text) continue
    const lead = text.match(/^(\d{1,3})\s*[个条]\s*/)
    if (lead) {
      const value = Number(lead[1])
      if (episodeCount && value === episodeCount) {
        // 数字和正文一致，保留。
      } else if (episodeCount) {
        text = text.replace(lead[0], `${episodeCount}个`)
      } else {
        text = text.slice(lead[0].length)
      }
    }
    // 「第N条」只有 N 在可信范围内才保留。
    text = text.replace(/第\s*(\d{1,3})\s*条/g, (match, digits: string) => {
      const value = Number(digits)
      return episodeCount && value >= 1 && value <= episodeCount ? match : ''
    })
    text = text
      .replace(/^[，,、\s]+/, '')
      .replace(/[，,、]{2,}/g, '，')
      .replace(/[，,、]$/, '')
      .trim()
    if (!text) continue
    const key = lineKey(text)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text)
  }
  return out
}

/** 从逐图文字/段落里抽出可引用的事实行：去编号、去太短或纯拼贴词，最多 12 条。 */
export function extractFacts(lines: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of lines) {
    const cleaned = stripHashtags(raw).trim()
    if (!cleaned || isNoiseCoverLine(cleaned)) continue
    const text = cleaned
      .replace(/^\d{1,3}\s*[.、)）:：]\s*/, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (text.length < 6 || text.length > 80) continue
    if ((text.match(/[\u4e00-\u9fa5]/g) ?? []).length < 4) continue
    const key = lineKey(text)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text)
    if (out.length >= 12) break
  }
  return out
}

/** 标题是否真的引用了某条事实：至少有一段 4 字以上的原文重合。 */
function isGroundedIn(title: string, factKeys: string[]): boolean {
  const clean = lineKey(title)
  if (clean.length < 4) return false
  for (const factKey of factKeys) {
    const max = Math.min(6, clean.length)
    for (let length = max; length >= 4; length -= 1) {
      for (let index = 0; index + length <= clean.length; index += 1) {
        if (factKey.includes(clean.slice(index, index + length))) return true
      }
    }
  }
  return false
}

function shortenFact(text: string, max = 24): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  const lastPunctuation = Math.max(...['，', '。', '；', '！', '？'].map((mark) => cut.lastIndexOf(mark)))
  return (lastPunctuation >= 8 ? cut.slice(0, lastPunctuation) : cut).trim()
}

function fallbackTitlesFromFacts(facts: string[], count: number): string[] {
  const score = (text: string): number =>
    (/(其实|不是|反而|竟然|居然|唯一|最|真相|错了)/.test(text) ? 2 : 0) + (/[？?]/.test(text) ? 1 : 0)
  return [...facts]
    .sort((left, right) => score(right) - score(left))
    .slice(0, count)
    .map((text) => shortenFact(text))
    .filter(Boolean)
}

/**
 * 候选标题必须落在真实素材上：重合不足 4 字的丢掉，
 * 数量不够时直接拿素材里最有反差的事实补位，不生成任何新信息。
 */
export function groundCoverTitles(titles: string[], facts: string[]): string[] {
  if (facts.length === 0) return titles
  const factKeys = facts.map((fact) => lineKey(fact))
  const kept = titles.filter((title) => isGroundedIn(title, factKeys))
  const fill = fallbackTitlesFromFacts(facts, kept.length === 0 ? 3 : 1)
  const out = [...kept]
  for (const item of fill) {
    const key = lineKey(item)
    if (!key || out.some((title) => lineKey(title) === key)) continue
    out.push(item)
    if (out.length >= 3) break
  }
  return out.slice(0, 3)
}

function cleanEpisodeCountLines(lines: LinkCoverLine[]): LinkCoverLine[] {
  const cleaned: LinkCoverLine[] = []
  for (const line of lines) {
    const text = stripEpisodeCountLabel(line.text)
    if (!text) continue
    cleaned.push(text === line.text ? line : { ...line, text })
  }
  return cleaned
}

/**
 * 把模型给的主标题和原封面的结构行合并成最终绘制行。
 * 原封面的系列名/期数优先保留；「本期 N 条」不生成，模型或原封面里已有的也会被清掉。
 */
export function mergeCoverLines(
  generated: LinkCoverLine[],
  sourceLines: string[],
  title: string,
  options: { preserveTitleCount?: boolean } = {},
): LinkCoverLine[] {
  const source = stripAuthorLines(sourceLines, '', []).map(stripEpisodeCountLabel).filter(Boolean)
  const generatedTitle = generated.find((line) => line.role === 'title') ?? generated[0]
  // 选中的候选标题优先，避免候选列表与封面图上绘制的标题各用一套文案。
  const mainTitle = stripEpisodeCountLabel(title.trim() || generatedTitle?.text.trim() || '')
  const titleKey = lineKey(mainTitle)
  const structural = source.filter(isStructuralCoverLine).filter((line) => {
    const key = lineKey(line)
    if (!key) return false
    // 已经包含在主标题里的结构行不再重复画一遍。
    return !(titleKey && (key.includes(titleKey) || titleKey.includes(key)))
  })
  const raw: LinkCoverLine[] = [
    ...(mainTitle ? [{ role: 'title' as const, text: mainTitle, fromSource: false }] : []),
    ...structural.map((text) => ({ role: roleOfSourceLine(text), text, fromSource: true })),
    ...cleanEpisodeCountLines(
      generated.filter(
        (line) => line !== generatedTitle && line.role !== 'title' && (line.role as string) !== 'subtitle',
      ),
    ).map((line) => ({ ...line, fromSource: line.fromSource })),
  ]
  const scoped = options.preserveTitleCount ? raw : scopeTitleCount(raw)
  const scopedTitleKey = lineKey(scoped.find((line) => line.role === 'title')?.text ?? mainTitle)
  const withoutTitleDuplicates = scoped.filter((line) => {
    if (line.role === 'title' || !scopedTitleKey) return true
    const key = lineKey(line.text)
    if (!key) return false
    // 结构行已经把主标题的意思重复一遍时丢掉，避免图上出现重复的一行。
    return !(scopedTitleKey.includes(key) || key.includes(scopedTitleKey))
  })
  return dedupeCoverLines(cleanEpisodeCountLines(withoutTitleDuplicates))
}

export function parseCoverBrief(raw: string): LinkCoverBrief {
  const value = extractJson(raw)
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const rawTitles = (Array.isArray(record.titles) ? record.titles : [])
    .map((item) => readText(item, 80))
    .filter(Boolean)
  const titleTags: string[] = []
  const titles: string[] = []
  for (const rawTitle of rawTitles) {
    const split = splitTitleAndTags(rawTitle)
    titleTags.push(...split.tags)
    if (!split.title) continue
    if (titles.includes(split.title)) continue
    titles.push(split.title)
    if (titles.length >= 3) break
  }
  if (titles.length === 0) throw new AppError({ kind: 'validation', message: '模型没有返回可用的封面标题' })
  if (titles.some((title) => Array.from(title).length > XHS_PUBLISH_SPEC.titleMax)) {
    throw new AppError({
      kind: 'validation',
      message: `封面标题超过 ${XHS_PUBLISH_SPEC.titleMax} 字，请缩短候选标题后重试`,
    })
  }
  const coverLineTags: string[] = []
  const coverLines = dedupeCoverLines(
    cleanEpisodeCountLines(scopeTitleCount(parseCoverLines(record.coverLines, coverLineTags))),
  )
  const hookSplit = splitTitleAndTags(readText(record.hook, 80))
  const hook = stripMarkdownWrapper(hookSplit.title)
  const captionSplits = (Array.isArray(record.caption) ? record.caption : [])
    .map((item) => splitTitleAndTags(readText(item, 120)))
    .filter((item) => item.title)
    .slice(0, MAX_CAPTION_ITEMS)
  const caption = captionSplits.map((item) => stripMarkdownWrapper(item.title)).filter(Boolean)
  const ctaSplit = splitTitleAndTags(readText(record.cta, 60))
  const cta = stripMarkdownWrapper(ctaSplit.title)
  const tags = mergeXhsTags(
    normalizeTags(record.tags),
    titleTags,
    coverLineTags,
    hookSplit.tags,
    captionSplits.flatMap((item) => item.tags),
    ctaSplit.tags,
  ).tags.slice(0, LINK_CORE_TAG_COUNT)
  const coverVisual = readText(record.coverVisual, 400)
  const missing: string[] = []
  if (coverLines.length === 0) missing.push('coverLines')
  if (!hook) missing.push('hook')
  if (caption.length === 0) missing.push('caption')
  if (tags.length === 0) missing.push('tags')
  // 输出被截断时 extractJson 会修成半截 JSON，这里必须拦住并让 chatJson 提预算重试。
  // coverVisual 允许为空：确认封面时会回退到原封面的画面描述。
  if (missing.length > 0) {
    throw new AppError({ kind: 'validation', message: `封面建议不完整，缺少：${missing.join('、')}` })
  }
  const markdownParts = formatMarkdownPublishBody({ hook, paragraphs: caption, cta })
  const publishBody = [...markdownParts, formatXhsTagsLine(tags)].filter(Boolean).join('\n\n')
  const publishChars = charCount(publishBody)
  if (publishChars > LINK_COPY_MAX_CHARS) {
    throw new AppError({
      kind: 'validation',
      message: `发布正文 ${publishChars} 字，超过 ${LINK_COPY_MAX_CHARS} 字上限，请压缩标题、要点和标签`,
    })
  }
  const modelCoverLine = stripEpisodeCountLabel(splitTitleAndTags(readText(record.coverLine, 60)).title)
  return {
    titles,
    coverLine: modelCoverLine && !isNoiseCoverLine(modelCoverLine) ? modelCoverLine : coverLines[0]?.text || '',
    coverLines,
    coverVisual,
    hook,
    caption,
    cta,
    tags,
    // 默认不选候选标题，沿用原标题；用户仍可在封面节点手动选一条。
    selectedTitle: null,
    // 期数默认不显示，badge 行继续保存在 coverLines 里作为备份。
    includeIssue: false,
  }
}
