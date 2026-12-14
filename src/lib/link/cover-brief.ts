/** 封面建议解析：纯函数，不依赖网络模块，便于单测。 */
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { stripAuthorLines } from './author-filter.ts'
import type { LinkCoverBrief, LinkCoverLine, LinkCoverLineRole } from './types'

const COVER_LINE_ROLES: LinkCoverLineRole[] = ['title', 'subtitle', 'series', 'badge', 'other']
const MAX_COVER_LINES = 4

function readText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readRole(value: unknown): LinkCoverLineRole {
  return COVER_LINE_ROLES.includes(value as LinkCoverLineRole) ? (value as LinkCoverLineRole) : 'other'
}

/** 标签去重、去 #、限 5 个；顺序保持模型给出的「系列 / 泛词 / 长尾」。 */
function normalizeTags(value: unknown): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of Array.isArray(value) ? value : []) {
    const tag = readText(item, 20).replace(/^#/, '').trim()
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length >= 5) break
  }
  return tags
}

function parseCoverLines(value: unknown): LinkCoverLine[] {
  const lines: LinkCoverLine[] = []
  for (const item of Array.isArray(value) ? value : []) {
    const record = typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : null
    const text = readText(record ? record.text : item, 40)
    if (!text) continue
    lines.push({ role: record ? readRole(record.role) : 'other', text, fromSource: record?.fromSource === true })
    if (lines.length >= 6) break
  }
  return lines
}

/** 识别原封面里必须保留的结构行：系列名、期数、条数、合集。 */
function isStructuralCoverLine(text: string): boolean {
  return (
    /第\s*\d+\s*[期集季]/.test(text) ||
    /\d+\s*[个条]/.test(text) ||
    /\b(?:vol(?:ume)?|ep)\b/i.test(text) ||
    /合集/.test(text)
  )
}

function roleOfSourceLine(text: string): LinkCoverLineRole {
  if (/第\s*\d+\s*[期集季]/.test(text)) return 'badge'
  // 纯英文副标（如 500 Life Facts · Volume 1）单独占 subtitle，不要和中文系列挤同一角色。
  if (!/[\u4e00-\u9fa5]/.test(text) && /[A-Za-z]/.test(text)) return 'subtitle'
  return 'series'
}

function lineKey(text: string): string {
  return text.toLowerCase().replace(/[\s·•,，。.!！?？:：;；\-—_/|]/g, '')
}

/** 同一角色只留一条：优先原封面行，避免中英文各写一遍。 */
export function dedupeCoverLines(lines: LinkCoverLine[]): LinkCoverLine[] {
  const out: LinkCoverLine[] = []
  for (const line of lines) {
    const text = line.text.trim()
    const key = lineKey(text)
    if (!key) continue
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
export function scopeTitleCount(lines: LinkCoverLine[]): LinkCoverLine[] {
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

/** 去掉所有「本期 N 条」；有可信条数时再补一条，模型自己写的数字一律不认。 */
function normalizeCountText(text: string): string {
  return text
    .replace(/\s*[·•]?\s*本期\s*\d+\s*[条个]/g, '')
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
    let text = raw.trim()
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
    const text = raw
      .trim()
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

function applyVerifiedCount(lines: LinkCoverLine[], count: number | null): LinkCoverLine[] {
  const cleaned = lines.map((line) => ({ ...line, text: normalizeCountText(line.text) })).filter((line) => line.text)
  if (!count) return cleaned
  const label = `本期${count}条`
  const badgeIndex = cleaned.findIndex((line) => line.role === 'badge')
  if (badgeIndex >= 0) {
    const badge = cleaned[badgeIndex]
    if (badge) cleaned[badgeIndex] = { ...badge, text: badge.text ? `${badge.text}·${label}` : label }
    return cleaned
  }
  cleaned.push({ role: 'badge', text: label, fromSource: false })
  return cleaned
}

/**
 * 把模型给的主标题和原封面的结构行合并成最终绘制行。
 * 原封面的系列名/期数优先保留；条数只用正文里数出来的 episodeCount，模型写的本期 N 条会被清掉。
 */
export function mergeCoverLines(
  generated: LinkCoverLine[],
  sourceLines: string[],
  title: string,
  episodeCount: number | null = null,
): LinkCoverLine[] {
  const source = stripAuthorLines(sourceLines, '', [])
  const structural = source.filter(isStructuralCoverLine)
  const generatedTitle = generated.find((line) => line.role === 'title') ?? generated[0]
  const raw: LinkCoverLine[] = [
    { role: 'title', text: generatedTitle?.text || title, fromSource: false },
    ...structural.map((text) => ({ role: roleOfSourceLine(text), text, fromSource: true })),
    ...generated.filter((line) => line !== generatedTitle).map((line) => ({ ...line, fromSource: line.fromSource })),
  ]
  return dedupeCoverLines(applyVerifiedCount(scopeTitleCount(raw), episodeCount))
}

export function parseCoverBrief(raw: string): LinkCoverBrief {
  const value = extractJson(raw)
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const titles = (Array.isArray(record.titles) ? record.titles : [])
    .map((item) => readText(item, 40))
    .filter(Boolean)
    .slice(0, 3)
  if (titles.length === 0) throw new AppError({ kind: 'validation', message: '模型没有返回可用的封面标题' })
  const tags = normalizeTags(record.tags)
  const coverLines = dedupeCoverLines(applyVerifiedCount(scopeTitleCount(parseCoverLines(record.coverLines)), null))
  const caption = (Array.isArray(record.caption) ? record.caption : [])
    .map((item) => readText(item, 200))
    .filter(Boolean)
    .slice(0, 4)
  return {
    titles,
    coverLine: readText(record.coverLine, 40) || coverLines[0]?.text || '',
    coverLines,
    coverVisual: readText(record.coverVisual, 400),
    hook: readText(record.hook, 200),
    caption,
    cta: readText(record.cta, 200),
    tags,
    selectedTitle: 0,
  }
}
