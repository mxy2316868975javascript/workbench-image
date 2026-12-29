/** 金句卡规划：从 noteContent 抽取带来源的原文金句，由模型决定单格整页/上下双格混排。纯逻辑可单测。 */
import { AppError } from '../errors.ts'
import type { ParsedNoteContent } from '../noteContent.ts'
import { extractJson } from '../openai/extract-json.ts'
import { stripAuthorLines } from './author-filter.ts'
import { isNoiseCoverLine } from './cover-brief.ts'
import { QUOTE_DOUBLE_LAYOUT, QUOTE_SINGLE_LAYOUT, validateCardStructure } from './page-structure.ts'
import { stripHashtags } from './publish-spec.ts'
import { DEFAULT_CONTENT_LAYOUT, type LinkContentLayout, type LinkPageStructure, type LinkSource } from './types.ts'

export const FACT_LINE_MAX_CHARS = 10
export const FACT_TITLE_LINE_MAX_CHARS = 14
export const FACT_TITLE_MAX_LINES = 3
export const FACT_PANEL_ILLUSTRATION_MAX_CHARS = 220

const NUMBERED_PREFIX = /^\s*(?:\d{1,3}\s*[.、)）:：](?!\d)|[（(]\s*\d{1,3}\s*[)）])\s*/u
const NUMBERED_LIST_PREFIX = /^\s*(?:\d{1,3}\s*[.、)）:：]|[（(]\s*\d{1,3}\s*[)）])\s*/u
const NUMBERED_LIST_LINE = /^\s*(?:\d{1,3}\s*[.、)）:：]|[（(]\s*\d{1,3}\s*[)）])\s*\S/u
const LEADING_PUNCTUATION = /^[，,。．.；;、：:！!？?…]+/u
const TRAILING_PUNCTUATION = /[，,。．.；;、：:！!？?…]+$/u
const MNEMONIC_TAIL = /[，,。．.；;、：:\s]*记得(?:特别|非常|很)?牢[。．.!！?？\s]*$/u
const MSG_PUNCTUATION = /[，,。！？!?；;、：:]/u

export interface FactCandidate {
  id: string
  text: string
  lines: string[]
  sourceImageIndexes: number[]
  sourceSegmentIds: string[]
}

export interface FactCardDraft {
  sourceIndex: number | null
  illustration: string
  textLines: string[]
  structure: LinkPageStructure
}

export interface CollectFactOptions {
  excludeImageIndexes?: number[]
  author?: string
  authorTerms?: string[]
}

interface SourceLine {
  text: string
  imageIndex: number | null
  segmentId: string | null
  blockIndex?: number
  blockType?: string
}

interface CleanSourceLine extends SourceLine {
  numbered: boolean
  listMode: boolean
  lineOrder: number
}

interface SourceUnit {
  text: string
  locationKey: string
  blockKey: string
  hasNumbered: boolean
  blockTypes: Set<string>
  imageIndexes: Set<number>
  segmentIds: Set<string>
}

interface FactGroup {
  text: string
  imageIndexes: Set<number>
  segmentIds: Set<string>
}

function normalizeFactText(text: string): string {
  return stripHashtags(text).replace(/\s+/g, ' ').trim()
}

/** OCR 标签、占位符、英文装饰词、纯数字/单位等非事实行。 */
function isLikelyNoiseLine(text: string): boolean {
  const value = text.trim()
  if (!value) return true
  if (/^[[【(（]?(?:无法辨认|无法识别|不可辨认|辨识不清|模糊|省略|略)[\]】)）]?$/u.test(value)) return true
  if (!/[\u3400-\u9fff]/u.test(value)) return true
  if (/^\d[\d,.，\s]*(?:万|亿|千|百|个|种|次|倍|%|％|升|分|秒|岁|年|天|月|周|米|克|斤|度)*$/u.test(value)) {
    return true
  }
  const compact = value.replace(/[\s\p{P}]/gu, '')
  if (compact.length > 0 && compact.length <= 6 && Array.from(compact).every((char) => char === compact[0])) {
    return true
  }
  return false
}

/** 去掉结尾助记尾巴但保留句末终止符，供“是否为真实续行”判断；主句文字保持原文。 */
function stripMnemonicTail(text: string): string {
  return text.replace(MNEMONIC_TAIL, '。').trim()
}

function cleanCandidateText(text: string): string {
  return normalizeFactText(text).replace(LEADING_PUNCTUATION, '').replace(TRAILING_PUNCTUATION, '').trim()
}

function hasTerminalPunctuation(text: string): boolean {
  return /[。！？!?][”’"』」）)\]]*$/u.test(text.trim())
}

function joinWrappedLines(lines: string[]): string {
  let text = ''
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (!text) {
      text = line
      continue
    }
    const boundary = /[A-Za-z0-9]$/.test(text) && /^[A-Za-z0-9]/.test(line) ? ' ' : ''
    text = `${text}${boundary}${line}`
  }
  return text
}

function isPunctuation(char: string): boolean {
  return MSG_PUNCTUATION.test(char)
}

/** 把一条事实按字数切成适合画进卡片的短行，只改换行不改文字；最终排版优先使用规划模型给的行。 */
export function wrapFactLines(text: string, maxChars = FACT_LINE_MAX_CHARS): string[] {
  const normalized = normalizeFactText(text)
  if (!normalized) return []
  const chars = Array.from(normalized)
  if (chars.length <= maxChars) return [normalized]
  const lines: string[] = []
  let offset = 0
  while (offset < chars.length) {
    const remaining = chars.slice(offset)
    if (remaining.length <= maxChars) {
      const tail = remaining.join('').trim()
      if (tail) lines.push(tail)
      break
    }
    const minCut = Math.max(1, Math.floor(maxChars / 2))
    let cut = -1
    let foundBoundary = false
    const searchFrom = Math.min(remaining.length - 1, maxChars - 1)
    for (let index = searchFrom; index >= minCut; index -= 1) {
      if (isPunctuation(remaining[index] ?? '')) {
        cut = index + 1
        foundBoundary = true
        break
      }
    }
    if (cut < 0) {
      cut = maxChars
      const restLength = remaining.length - cut
      if (restLength > 0 && restLength < 3) {
        const adjusted = remaining.length - 3
        if (adjusted >= minCut && adjusted < cut) cut = adjusted
      }
      // 不拆开连续的 ASCII 字母/数字（例如数字、单位、英文词）。
      const insideToken =
        cut > 0 &&
        cut < remaining.length &&
        /[A-Za-z0-9]/.test(remaining[cut - 1] ?? '') &&
        /[A-Za-z0-9]/.test(remaining[cut] ?? '')
      if (insideToken) {
        let tokenStart = cut
        while (tokenStart > 0 && /[A-Za-z0-9]/.test(remaining[tokenStart - 1] ?? '')) tokenStart -= 1
        let tokenEnd = cut
        while (tokenEnd < remaining.length && /[A-Za-z0-9]/.test(remaining[tokenEnd] ?? '')) tokenEnd += 1
        cut = tokenStart >= 2 ? tokenStart : tokenEnd
      }
    }
    if (foundBoundary) {
      // 断点后的连续标点留在上一行，避免下一行以标点开头。
      while (cut < remaining.length && isPunctuation(remaining[cut] ?? '')) cut += 1
    } else {
      while (cut < remaining.length && isPunctuation(remaining[cut] ?? '')) {
        const previousIsAscii = /[A-Za-z0-9]/.test(remaining[cut - 1] ?? '')
        if (previousIsAscii || cut <= minCut) {
          cut += 1
        } else {
          cut -= 1
        }
      }
    }
    const part = remaining.slice(0, cut).join('').trim()
    if (part) lines.push(part)
    offset += cut
  }
  return lines.length > 0 ? lines : [normalized]
}

function isAwkwardTitleBreak(previous: string, next: string): boolean {
  if (!previous || !next) return false
  if (/^[，,。．.；;、：:！!？?…]/.test(next)) return true
  if (/[A-Za-z0-9]/.test(previous) && /[A-Za-z0-9]/.test(next)) return true
  const numeric = /[0-9零一二三四五六七八九十百千万亿]/
  const measure = /[发个只条张本杯碗种次倍岁位名头匹件台辆架艘座间句段篇章集期季分秒米克升]/
  if (numeric.test(previous) && (numeric.test(next) || measure.test(next))) return true
  if (measure.test(previous) && /[\u3400-\u9fff]/.test(next)) return true
  return false
}

/** 与 validateTitleLines 保持同一套单行约束，避免折行结果自身通不过校验。 */
function isValidTitleSegment(line: string): boolean {
  if (!line) return false
  if (Array.from(line).length > FACT_TITLE_LINE_MAX_CHARS) return false
  if (LEADING_PUNCTUATION.test(line)) return false
  if (!/[^\s，,。．.；;、：:！!？?…“”‘’"'（）()【】[\]《》<>]/u.test(line)) return false
  if (/[。！？!?…]+$/u.test(line)) return false
  return true
}

interface BalancedTitlePlan {
  lines: string[]
  score: number
}

/** 在固定行数下搜索合法断点：每行不超过 14 字、不以标点开头、不拆数字/量词组合。 */
function findBalancedTitleLines(chars: string[], lineCount: number, maxChars: number): string[] | null {
  const total = chars.length
  const memo = new Map<string, BalancedTitlePlan | null>()
  const solve = (start: number, linesLeft: number): BalancedTitlePlan | null => {
    const key = `${start}:${linesLeft}`
    const cached = memo.get(key)
    if (cached !== undefined) return cached
    const remaining = total - start
    if (linesLeft <= 0 || remaining < linesLeft || remaining > linesLeft * maxChars) {
      memo.set(key, null)
      return null
    }
    if (linesLeft === 1) {
      const line = chars.slice(start).join('').trim()
      const plan = isValidTitleSegment(line) ? { lines: [line], score: 0 } : null
      memo.set(key, plan)
      return plan
    }
    const ideal = Math.ceil(remaining / linesLeft)
    const minLength = Math.max(1, remaining - (linesLeft - 1) * maxChars)
    const maxLength = Math.min(maxChars, remaining - (linesLeft - 1))
    let best: BalancedTitlePlan | null = null
    for (let length = minLength; length <= maxLength; length += 1) {
      const cut = start + length
      const previous = chars[cut - 1] ?? ''
      const next = chars[cut] ?? ''
      const line = chars.slice(start, cut).join('').trim()
      if (!isValidTitleSegment(line)) continue
      const rest = solve(cut, linesLeft - 1)
      if (!rest) continue
      // 不拆数字/量词只是偏好；无其他合法断点时仍允许，避免整次规划失败。
      let score = rest.score - Math.abs(length - ideal) * 2
      if (isPunctuation(previous)) score += 10
      if (isAwkwardTitleBreak(previous, next)) score -= 1000
      if (!best || score > best.score) best = { lines: [line, ...rest.lines], score }
    }
    memo.set(key, best)
    return best
  }
  return solve(0, lineCount)?.lines ?? null
}

function balancedTitleLines(text: string, maxChars = FACT_TITLE_LINE_MAX_CHARS): string[] {
  const chars = Array.from(text)
  if (chars.length <= maxChars) return [text]
  const minLines = Math.max(2, Math.ceil(chars.length / maxChars))
  // 最小行数下若断点被标点卡死（例如 28 字正好 14/14 且第 15 字是冒号），允许用满 3 行绕开。
  for (let lineCount = minLines; lineCount <= FACT_TITLE_MAX_LINES; lineCount += 1) {
    if (lineCount > chars.length || chars.length > lineCount * maxChars) continue
    const lines = findBalancedTitleLines(chars, lineCount, maxChars)
    if (lines) return lines
  }
  const lines: string[] = []
  for (let offset = 0; offset < chars.length; offset += maxChars) {
    const part = chars
      .slice(offset, offset + maxChars)
      .join('')
      .trim()
    if (part) lines.push(part)
  }
  return lines.length > 0 ? lines : [text]
}

/** 将原文均衡折成 1-3 行、单行不超过 14 字，优先保留标点与 ASCII 词；仅用于修复模型非法分行。 */
function wrapTitleLines(text: string): string[] {
  const normalized = normalizeFactText(text)
  if (!normalized) return []
  const lines = balancedTitleLines(normalized)
  if (lines.join('').replace(/\s+/g, '') !== normalized.replace(/\s+/g, '')) {
    throw new AppError({ kind: 'validation', message: '标题分行改动了原文或漏字，无法按原文重排' })
  }
  return lines
}

function cleanSourceLines(lines: SourceLine[], author: string, terms: string[]): CleanSourceLine[] {
  const prepared: Array<SourceLine & { text: string }> = []
  for (const raw of lines) {
    const normalized = normalizeFactText(raw.text)
    if (!normalized || isNoiseCoverLine(normalized)) continue
    const kept = stripAuthorLines([normalized], author, terms)
    const authored = (kept[0] ?? normalized).trim()
    if (!authored) continue
    const withoutMnemonic = stripMnemonicTail(authored)
    if (!withoutMnemonic || isLikelyNoiseLine(withoutMnemonic)) continue
    prepared.push({ ...raw, text: withoutMnemonic })
  }
  // 同一张图片出现至少 2 个列表项时，视为编号列表页；该页只认编号事实，不把标签块当事实。
  const numberedCounts = new Map<string, number>()
  for (const line of prepared) {
    if (line.imageIndex === null || !NUMBERED_LIST_LINE.test(line.text)) continue
    const location = locationKeyOf(line)
    numberedCounts.set(location, (numberedCounts.get(location) ?? 0) + 1)
  }
  const numberedLocations = new Set(
    [...numberedCounts.entries()].filter(([, count]) => count >= 2).map(([location]) => location),
  )
  const out: CleanSourceLine[] = []
  let lineOrder = 0
  for (const raw of prepared) {
    const listMode = raw.imageIndex !== null && numberedLocations.has(locationKeyOf(raw))
    const prefix = listMode ? NUMBERED_LIST_PREFIX : NUMBERED_PREFIX
    const numbered = prefix.test(raw.text) && /\S/u.test(raw.text.replace(prefix, ''))
    const body = raw.text.replace(prefix, '').trim()
    if (!body) continue
    out.push({ ...raw, text: body, numbered, listMode, lineOrder })
    lineOrder += 1
  }
  return out
}

function locationKeyOf(line: Pick<SourceLine, 'imageIndex' | 'segmentId'>): string {
  if (line.imageIndex !== null) return `image:${line.imageIndex}`
  if (line.segmentId) return `segment:${line.segmentId}`
  return 'none'
}

function blockKeyOf(line: CleanSourceLine): string {
  const location = locationKeyOf(line)
  return line.blockIndex === undefined ? `${location}:line:${line.lineOrder}` : `${location}:block:${line.blockIndex}`
}

function isTitleLikeType(type: string | undefined): boolean {
  return type === 'title' || type === 'heading'
}

/** 按块和阅读顺序合并真实续行，保留同一标题的多行折行，但不把不同事实拼成一条。 */
function groupSourceUnits(cleaned: CleanSourceLine[]): SourceUnit[] {
  const units: SourceUnit[] = []
  for (const line of cleaned) {
    const current = units[units.length - 1] ?? null
    const locationKey = locationKeyOf(line)
    const blockKey = blockKeyOf(line)
    const sameLocation = current?.locationKey === locationKey
    const sameBlock = current?.blockKey === blockKey
    if (line.listMode) {
      if (line.numbered) {
        units.push({
          text: line.text,
          locationKey,
          blockKey,
          hasNumbered: true,
          blockTypes: new Set(line.blockType ? [line.blockType] : []),
          imageIndexes: new Set(line.imageIndex !== null ? [line.imageIndex] : []),
          segmentIds: new Set(line.segmentId ? [line.segmentId] : []),
        })
        continue
      }
      const breakType = line.blockType === 'title' || line.blockType === 'heading' || line.blockType === 'bullet'
      const trueContinuation =
        current !== null &&
        sameLocation &&
        current.hasNumbered &&
        (sameBlock || (!hasTerminalPunctuation(current.text) && !breakType))
      if (trueContinuation && current) {
        current.text = joinWrappedLines([current.text, line.text])
        if (line.blockType) current.blockTypes.add(line.blockType)
        if (line.imageIndex !== null) current.imageIndexes.add(line.imageIndex)
        if (line.segmentId) current.segmentIds.add(line.segmentId)
      }
      continue
    }
    const currentTitleOnly =
      current !== null && current.blockTypes.size > 0 && [...current.blockTypes].every((type) => isTitleLikeType(type))
    const titleFragmentMerge =
      current !== null &&
      sameLocation &&
      !sameBlock &&
      !line.numbered &&
      currentTitleOnly &&
      isTitleLikeType(line.blockType) &&
      !hasTerminalPunctuation(current.text) &&
      !hasTerminalPunctuation(line.text)
    if (current && (sameBlock || titleFragmentMerge)) {
      current.text = joinWrappedLines([current.text, line.text])
      current.hasNumbered = current.hasNumbered || line.numbered
      if (line.blockType) current.blockTypes.add(line.blockType)
      if (line.imageIndex !== null) current.imageIndexes.add(line.imageIndex)
      if (line.segmentId) current.segmentIds.add(line.segmentId)
      continue
    }
    units.push({
      text: line.text,
      locationKey,
      blockKey,
      hasNumbered: line.numbered,
      blockTypes: new Set(line.blockType ? [line.blockType] : []),
      imageIndexes: new Set(line.imageIndex !== null ? [line.imageIndex] : []),
      segmentIds: new Set(line.segmentId ? [line.segmentId] : []),
    })
  }
  return units
}

function splitSentenceSections(text: string): Array<{ text: string; terminated: boolean }> {
  const chars = Array.from(text)
  const sections: Array<{ text: string; terminated: boolean }> = []
  let start = 0
  for (let index = 0; index < chars.length; index += 1) {
    if (!/[。！？!?]/u.test(chars[index] ?? '')) continue
    let end = index + 1
    while (end < chars.length && /[。！？!?]/u.test(chars[end] ?? '')) end += 1
    while (end < chars.length && /[”’"』」）)\]]/u.test(chars[end] ?? '')) end += 1
    const piece = chars.slice(start, end).join('').trim()
    if (piece) sections.push({ text: piece, terminated: true })
    start = end
    index = end - 1
  }
  if (start < chars.length) {
    const tail = chars.slice(start).join('').trim()
    if (tail) sections.push({ text: tail, terminated: hasTerminalPunctuation(tail) })
  }
  return sections
}

/** 超长句、或按当前版式找不到合法分行的候选直接过滤，不拆成多条事实。 */
function fitsCardLayout(text: string): boolean {
  const normalized = normalizeFactText(text)
  const chars = Array.from(normalized)
  if (chars.length < 4 || chars.length > FACT_TITLE_MAX_LINES * FACT_TITLE_LINE_MAX_CHARS) return false
  const lines = balancedTitleLines(normalized)
  if (lines.length > FACT_TITLE_MAX_LINES || !lines.every(isValidTitleSegment)) return false
  return lines.join('').replace(/\s+/g, '') === normalized.replace(/\s+/g, '')
}

function pushUnitGroups(groups: FactGroup[], unit: SourceUnit): void {
  let completedSentence = false
  for (const section of splitSentenceSections(unit.text)) {
    const cleaned = cleanCandidateText(section.text)
    if (!cleaned) continue
    const length = Array.from(cleaned).length
    // 已结束的完整句后面残留的短 OCR 碎片（如“唯一能飞”）丢弃，不并入正文也不单独成卡。
    if (!section.terminated && completedSentence && length < 6) continue
    if (length < 4) {
      completedSentence = completedSentence || section.terminated
      continue
    }
    completedSentence = completedSentence || section.terminated
    if (!fitsCardLayout(cleaned)) continue
    groups.push({
      text: cleaned,
      imageIndexes: new Set(unit.imageIndexes),
      segmentIds: new Set(unit.segmentIds),
    })
  }
}

function factsFromLines(lines: SourceLine[], author: string, terms: string[]): FactCandidate[] {
  const cleaned = cleanSourceLines(lines, author, terms)
  if (cleaned.length === 0) return []
  const groups: FactGroup[] = []
  for (const unit of groupSourceUnits(cleaned)) {
    pushUnitGroups(groups, unit)
  }

  const out: FactCandidate[] = []
  const seen = new Map<string, FactCandidate>()
  for (const group of groups) {
    const text = cleanCandidateText(group.text)
    if (!text) continue
    const key = text.toLowerCase().replace(/[\s，,。！？!?；;、：:]/g, '')
    if (!key) continue
    const existing = seen.get(key)
    if (existing) {
      for (const index of group.imageIndexes) {
        if (!existing.sourceImageIndexes.includes(index)) existing.sourceImageIndexes.push(index)
      }
      for (const id of group.segmentIds) {
        if (!existing.sourceSegmentIds.includes(id)) existing.sourceSegmentIds.push(id)
      }
      continue
    }
    const candidate: FactCandidate = {
      id: `fact-${out.length + 1}`,
      text,
      lines: wrapFactLines(text),
      sourceImageIndexes: [...group.imageIndexes].sort((a, b) => a - b),
      sourceSegmentIds: [...group.segmentIds],
    }
    seen.set(key, candidate)
    out.push(candidate)
  }
  return out
}

/** 按阅读顺序从 noteContent 抽取带来源的原文事实。 */
export function collectFactCandidates(
  noteContent: ParsedNoteContent | null,
  options: CollectFactOptions = {},
): FactCandidate[] {
  if (!noteContent) return []
  const exclude = new Set(options.excludeImageIndexes ?? [])
  const terms = options.authorTerms ?? []
  const author = options.author ?? ''
  const imageLines: SourceLine[] = []
  for (const image of noteContent.images.slice().sort((left, right) => left.index - right.index)) {
    if (exclude.has(image.index)) continue
    for (let blockIndex = 0; blockIndex < image.textBlocks.length; blockIndex += 1) {
      const block = image.textBlocks[blockIndex]
      if (!block) continue
      for (const line of block.text.split(/\n+/)) {
        const text = line.trim()
        if (text) {
          imageLines.push({
            text,
            imageIndex: image.index,
            segmentId: null,
            blockIndex,
            blockType: block.type,
          })
        }
      }
    }
  }
  if (imageLines.length > 0) {
    const fromImages = factsFromLines(imageLines, author, terms)
    if (fromImages.length > 0) return fromImages
  }

  const segments = noteContent.segments.filter((segment) => segment.selected)
  const sourceSegments = segments.length > 0 ? segments : noteContent.segments
  const segmentLines: SourceLine[] = []
  for (const segment of sourceSegments) {
    for (const line of segment.text.split(/\n+/)) {
      segmentLines.push({ text: line, imageIndex: null, segmentId: segment.id })
    }
  }
  if (segmentLines.length > 0) {
    const fromSegments = factsFromLines(segmentLines, author, terms)
    if (fromSegments.length > 0) return fromSegments
  }
  const captionLines = (noteContent.caption?.cleaned ?? '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((text): SourceLine => ({ text, imageIndex: null, segmentId: null }))
  return factsFromLines(captionLines, author, terms)
}

/** 大型图文信息图 OCR 会切出几百条碎片；最多保留代表性事实，避免规划输出被截断。 */
export const MAX_FACT_CANDIDATES = 32

export function limitFactCandidates(candidates: FactCandidate[], maxCount = MAX_FACT_CANDIDATES): FactCandidate[] {
  if (candidates.length <= maxCount) return candidates
  const groups = new Map<string, FactCandidate[]>()
  for (const candidate of candidates) {
    const key = candidate.sourceImageIndexes.length > 0 ? candidate.sourceImageIndexes.join(',') : 'none'
    const list = groups.get(key) ?? []
    list.push(candidate)
    groups.set(key, list)
  }
  const groupLists = [...groups.values()]
  const selected = new Set<FactCandidate>()
  let round = 0
  let progressed = true
  while (selected.size < maxCount && progressed) {
    progressed = false
    for (const list of groupLists) {
      if (selected.size >= maxCount) break
      const candidate = list[round]
      if (!candidate) continue
      selected.add(candidate)
      progressed = true
    }
    round += 1
  }
  return candidates
    .filter((candidate) => selected.has(candidate))
    .map((candidate, index) => ({ ...candidate, id: `fact-${index + 1}` }))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

type QuotePageLayout = 'single' | 'double'

interface ParsedPanelSpec {
  candidate: FactCandidate
  lines: string[]
  illustration: string
}

function validateTitleLines(
  rawLines: unknown,
  candidate: FactCandidate,
  pageIndex: number,
  panelIndex: number,
): string[] {
  const prefix = `第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格`
  if (!Array.isArray(rawLines) || rawLines.length === 0 || rawLines.length > FACT_TITLE_MAX_LINES) {
    throw new AppError({
      kind: 'validation',
      message: `${prefix}标题必须为 1-${FACT_TITLE_MAX_LINES} 行（${candidate.id}）`,
    })
  }
  const lines: string[] = []
  for (const rawLine of rawLines) {
    if (typeof rawLine !== 'string') {
      throw new AppError({
        kind: 'validation',
        message: `${prefix}标题行必须是文字（${candidate.id}）`,
      })
    }
    const line = rawLine.trim()
    const length = Array.from(line).length
    if (length === 0) {
      throw new AppError({
        kind: 'validation',
        message: `${prefix}存在空标题行（${candidate.id}）`,
      })
    }
    if (length > FACT_TITLE_LINE_MAX_CHARS) {
      throw new AppError({
        kind: 'validation',
        message: `${prefix}标题单行超过 ${FACT_TITLE_LINE_MAX_CHARS} 字（${candidate.id}：${line.slice(0, 24)}）`,
      })
    }
    if (LEADING_PUNCTUATION.test(line) || !/[^\s，,。．.；;、：:！!？?…“”‘’"'（）()【】[\]《》<>]/u.test(line)) {
      throw new AppError({
        kind: 'validation',
        message: `${prefix}标题行不能以标点开头或只有标点（${candidate.id}：${line.slice(0, 24)}）`,
      })
    }
    if (/[。！？!?…]+$/u.test(line)) {
      throw new AppError({
        kind: 'validation',
        message: `${prefix}标题行尾不能是句末标点（${candidate.id}：${line.slice(0, 24)}）`,
      })
    }
    lines.push(line)
  }
  const joined = lines.join('').replace(/\s+/g, '')
  const expected = candidate.text.replace(/\s+/g, '')
  if (joined !== expected) {
    throw new AppError({
      kind: 'validation',
      message: `${prefix}标题分行改动了原文或漏字（${candidate.id}）`,
    })
  }
  return lines
}

/** 模型分行合法但末尾只剩 1-4 字时，若原文能均衡排成更少行则自动纠正，避免孤字尾行。 */
function preferBalancedTitleLines(
  candidate: FactCandidate,
  lines: string[],
  pageIndex: number,
  panelIndex: number,
): string[] {
  if (lines.length < 2) return lines
  const lastLength = Array.from(lines[lines.length - 1] ?? '').length
  const awkward = lines.some((line, index) => {
    if (index === 0) return false
    const previousLine = lines[index - 1] ?? ''
    const previous = Array.from(previousLine).at(-1) ?? ''
    const next = Array.from(line)[0] ?? ''
    return isAwkwardTitleBreak(previous, next)
  })
  if (lastLength > 4 && !awkward) return lines
  const candidateLines = wrapTitleLines(candidate.text)
  if (candidateLines.length > lines.length) return lines
  if (!awkward && candidateLines.length >= lines.length) return lines
  // 不强行把 13-14 字长标题压成一行，避免单行过宽。
  if (candidateLines.length === 1 && Array.from(candidate.text).length > 10) return lines
  try {
    return validateTitleLines(candidateLines, candidate, pageIndex, panelIndex)
  } catch {
    return lines
  }
}

function sameTitleText(left: string, right: string): boolean {
  return left.replace(/\s+/g, '') === right.replace(/\s+/g, '')
}

/**
 * 模型返回的 lines 只在逐字等于原文事实时采用；任何改写、漏字、多字或非法分行都不报错，
 * 改为按原文事实确定性地重排，保证卡片文字永远来自解析原文。
 */
function parseTitleLines(rawLines: unknown, candidate: FactCandidate, pageIndex: number, panelIndex: number): string[] {
  const strings =
    Array.isArray(rawLines) && rawLines.length > 0 && rawLines.every((item): item is string => typeof item === 'string')
      ? rawLines
      : null
  if (strings && sameTitleText(strings.join(''), candidate.text)) {
    try {
      const valid = validateTitleLines(strings, candidate, pageIndex, panelIndex)
      return preferBalancedTitleLines(candidate, valid, pageIndex, panelIndex)
    } catch {
      // 模型断行违反版式但文字逐字一致：继续走下方的原文确定性重排。
    }
  }
  const repaired = wrapTitleLines(candidate.text)
  const valid = validateTitleLines(repaired, candidate, pageIndex, panelIndex)
  return preferBalancedTitleLines(candidate, valid, pageIndex, panelIndex)
}

function buildCardDraft(panelSpecs: ParsedPanelSpec[], layout: QuotePageLayout): FactCardDraft {
  const panelCount = layout === 'single' ? 1 : 2
  if (panelSpecs.length !== panelCount) {
    throw new AppError({
      kind: 'validation',
      message: `${layout === 'single' ? '整页单格' : '上下双格'}页面应有 ${panelCount} 格`,
    })
  }
  const textLines: string[] = []
  const panels: LinkPageStructure['panels'] = []
  for (let panelIndex = 0; panelIndex < panelCount; panelIndex += 1) {
    const spec = panelSpecs[panelIndex]
    if (!spec) {
      throw new AppError({ kind: 'validation', message: `第 ${panelIndex + 1} 格缺少对应事实` })
    }
    const firstLine = textLines.length
    if (!sameTitleText(spec.lines.join(''), spec.candidate.text)) {
      throw new AppError({
        kind: 'validation',
        message: `第 ${panelIndex + 1} 格标题文字与原文事实不一致（${spec.candidate.id}）`,
      })
    }
    textLines.push(...spec.lines)
    const lineCount = textLines.length - firstLine
    if (lineCount === 0) {
      throw new AppError({ kind: 'validation', message: `第 ${panelIndex + 1} 格没有可用标题文字` })
    }
    const imageIndexes = spec.candidate.sourceImageIndexes
      .filter((index) => Number.isInteger(index) && index >= 0)
      .sort((left, right) => left - right)
    const segmentIds = [...spec.candidate.sourceSegmentIds]
    panels.push({
      position: panelCount === 1 ? '整页' : panelIndex === 0 ? '上格' : '下格',
      content: spec.illustration,
      textLineIndexes: Array.from({ length: lineCount }, (_, offset) => firstLine + offset),
      source: {
        imageIndexes,
        segmentIds,
        factId: spec.candidate.id,
      },
    })
  }
  const structure: LinkPageStructure = {
    layout: panelCount === 1 ? QUOTE_SINGLE_LAYOUT : QUOTE_DOUBLE_LAYOUT,
    panelCount,
    panels,
    textPlacement:
      panelCount === 1
        ? '整页顶部大标题区，下方完整插画区；底部落款带由程序叠加'
        : '先上后下；每格顶部大标题区，下方插画区；底部落款带由程序叠加',
  }
  validateCardStructure(structure, textLines.length)
  const sourceImageIndex = panels
    .flatMap((panel) => panel.source?.imageIndexes ?? [])
    .find((index) => Number.isInteger(index) && index >= 0)
  return {
    sourceIndex: sourceImageIndex ?? null,
    illustration: panelSpecs.map((spec) => spec.illustration).join('；'),
    textLines,
    structure,
  }
}

function normalizeContentLayout(value: LinkContentLayout | undefined): LinkContentLayout {
  return value === 'single' || value === 'double' ? value : DEFAULT_CONTENT_LAYOUT
}

function assertContentLayoutAllowed(
  layout: QuotePageLayout,
  contentLayout: LinkContentLayout,
  pageIndex: number,
  pageCount: number,
  remainingFacts: number,
): void {
  if (contentLayout === 'single' && layout !== 'single') {
    throw new AppError({
      kind: 'validation',
      message: `第 ${pageIndex + 1} 页版式与内容卡设置不符：当前只用单格，不能使用上下双格`,
    })
  }
  if (contentLayout === 'double' && layout !== 'double') {
    const trailingSingle = pageIndex === pageCount - 1 && remainingFacts === 1
    if (!trailingSingle) {
      throw new AppError({
        kind: 'validation',
        message: `第 ${pageIndex + 1} 页版式与内容卡设置不符：当前上下双格，仅事实总数为奇数时最后一页可用单格`,
      })
    }
  }
}

/** 解析模型返回的单/双格分组与每格画面描述，文字取自事实原文，不允许改写或漏项。 */
export function parseFactCards(
  raw: string,
  candidates: FactCandidate[],
  contentLayout: LinkContentLayout = DEFAULT_CONTENT_LAYOUT,
): FactCardDraft[] {
  if (candidates.length === 0) {
    throw new AppError({ kind: 'validation', message: '没有可用的事实，无法生成金句卡' })
  }
  const value = extractJson(raw, '金句卡规划模型')
  if (!isRecord(value) || !Array.isArray(value.pages) || value.pages.length === 0) {
    throw new AppError({ kind: 'validation', message: '金句卡规划结果缺少 pages 数组' })
  }
  const layoutPreference = normalizeContentLayout(contentLayout)
  const cards: FactCardDraft[] = []
  let factCursor = 0
  for (let pageIndex = 0; pageIndex < value.pages.length; pageIndex += 1) {
    const page = value.pages[pageIndex]
    if (!isRecord(page) || !Array.isArray(page.panels)) {
      throw new AppError({ kind: 'validation', message: `第 ${pageIndex + 1} 页缺少 panels` })
    }
    const layout: QuotePageLayout | null =
      page.layout === 'single' ? 'single' : page.layout === 'double' ? 'double' : null
    if (!layout) {
      throw new AppError({
        kind: 'validation',
        message: `第 ${pageIndex + 1} 页 layout 必须是 single 或 double`,
      })
    }
    assertContentLayoutAllowed(layout, layoutPreference, pageIndex, value.pages.length, candidates.length - factCursor)
    const expectedPanels = layout === 'single' ? 1 : 2
    if (page.panels.length !== expectedPanels) {
      throw new AppError({
        kind: 'validation',
        message: `第 ${pageIndex + 1} 页${layout === 'single' ? '整页单格' : '上下双格'}应有 ${expectedPanels} 格，实际 ${page.panels.length} 格`,
      })
    }
    const specs: ParsedPanelSpec[] = []
    for (let panelIndex = 0; panelIndex < expectedPanels; panelIndex += 1) {
      const panel = page.panels[panelIndex]
      if (!isRecord(panel) || typeof panel.factId !== 'string') {
        throw new AppError({
          kind: 'validation',
          message: `第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格缺少 factId（每格只能放一条完整事实）`,
        })
      }
      const candidate = candidates[factCursor]
      if (!candidate || panel.factId !== candidate.id) {
        throw new AppError({
          kind: 'validation',
          message: `第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格的 factId 与事实顺序不一致`,
        })
      }
      const lines = parseTitleLines(panel.lines, candidate, pageIndex, panelIndex)
      factCursor += 1
      const illustration = readString(panel.illustration, FACT_PANEL_ILLUSTRATION_MAX_CHARS)
      if (!illustration) {
        throw new AppError({
          kind: 'validation',
          message: `第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格缺少画面描述`,
        })
      }
      specs.push({ candidate, lines, illustration })
    }
    cards.push(buildCardDraft(specs, layout))
  }
  if (factCursor !== candidates.length) {
    throw new AppError({
      kind: 'validation',
      message: `金句卡规划漏掉 ${candidates.length - factCursor} 条事实`,
    })
  }
  return cards
}

/** 调文本模型规划单格整页/上下双格金句卡，文字取自原文事实。 */
export async function buildFactCards(input: {
  source: LinkSource
  noteContent: ParsedNoteContent | null
  authorTerms?: string[]
  excludeImageIndexes?: number[]
  contentLayout?: LinkContentLayout
  signal?: AbortSignal
  onProgress?: (progress: import('../openai/json.ts').ChatJsonProgress) => void
}): Promise<FactCardDraft[]> {
  const candidates = limitFactCandidates(
    collectFactCandidates(input.noteContent, {
      excludeImageIndexes: input.excludeImageIndexes,
      author: input.source.author,
      authorTerms: input.authorTerms,
    }),
  )
  if (candidates.length === 0) {
    throw new AppError({ kind: 'validation', message: '没有读到可用的原文金句，无法生成金句卡' })
  }
  const [{ ENDPOINTS }, { chatJson }] = await Promise.all([import('../endpoints.ts'), import('../openai/json.ts')])
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法规划金句卡' })
  }
  const contentLayout = normalizeContentLayout(input.contentLayout)
  const layoutIntro =
    contentLayout === 'single'
      ? '每页固定整页单格（single）。'
      : contentLayout === 'double'
        ? '每页优先上下双格（double），事实总数为奇数时最后一页用整页单格（single）。'
        : '每页可以是整页单格（single），也可以是上下双格（double），两者按内容节奏任意混排，单格可出现在任意位置。'
  const layoutRule =
    contentLayout === 'single'
      ? '- 每个 page 的 layout 必须是 "single"（1 个 panel）。'
      : contentLayout === 'double'
        ? '- 每个 page 的 layout 必须是 "double"（2 个 panel）；只有事实总数为奇数时，最后一页可以用 "single"（1 个 panel）。'
        : '- 每个 page 的 layout 只能是 "single"（1 个 panel）或 "double"（2 个 panel）；按你解析出的结构原样输出，生成阶段不得改单/双格或格数。'
  const layoutRhythmRule =
    contentLayout === 'single'
      ? '- 每条事实独立成一页整页单格，按事实顺序输出；每页恰好 1 格。'
      : contentLayout === 'double'
        ? '- 每两条相邻事实配成一页上下双格；若事实总数为奇数，最后一页单独成整页单格。'
        : '- 单条较长、需要完整大场景或需要强调时可以独立成整页单格；不要机械地每两条配一页，注意单/双格节奏。'
  const examplePages =
    contentLayout === 'single'
      ? `{
  "pages": [
    {
      "layout": "single",
      "panels": [
        { "factId": "fact-1", "lines": ["第一行", "第二行"], "illustration": "整页大场景画面描述" }
      ]
    }
  ]
}`
      : contentLayout === 'double'
        ? `{
  "pages": [
    {
      "layout": "double",
      "panels": [
        { "factId": "fact-1", "lines": ["第一行标题", "第二行标题"], "illustration": "上格画面描述" },
        { "factId": "fact-2", "lines": ["完整标题"], "illustration": "下格画面描述" }
      ]
    }
  ]
}`
        : `{
  "pages": [
    {
      "layout": "double",
      "panels": [
        { "factId": "fact-1", "lines": ["第一行标题", "第二行标题"], "illustration": "上格画面描述" },
        { "factId": "fact-2", "lines": ["完整标题"], "illustration": "下格画面描述" }
      ]
    },
    {
      "layout": "single",
      "panels": [
        { "factId": "fact-3", "lines": ["第一行", "第二行", "第三行"], "illustration": "整页大场景画面描述" }
      ]
    }
  ]
}`
  const systemPrompt = `你在把图文笔记的原文金句整理成“金句卡”页面：${layoutIntro}
用户会给你带 id、来源原图下标和字数的原文事实，按阅读顺序排列。请输出 pages 数组：
${layoutRule}
- 每个 panel 用 factId 引用恰好一条原文事实；一格只能放一个完整标题，不能把多条事实合并到同一格。
- 全部 factId 按原顺序恰好出现一次：不能漏项、不能重复、不能倒序。
${layoutRhythmRule}
- 每个 panel 的 lines 是该标题的分行：1-${FACT_TITLE_MAX_LINES} 行，按语义均衡断行，每行约 10-12 字、最多 ${FACT_TITLE_LINE_MAX_CHARS} 字；不拆词、不拆数字或单位，不以标点开头，不让标点单独成行。把所有行按顺序直接拼接（去掉行间空白）后必须与事实原文逐字一致，不得改写、增加、删减或调换文字。
- 每个 panel 只输出 illustration：写全该格对应的 1-2 个主体及动作/关系、2-4 个关键道具、2-4 个环境装饰或背景细节，并体现前后景层次；用顿号或逗号分隔成可拆清单的短语（例如「主体做动作、关键道具、环境装饰、背景细节」）；人物和插画主体安排在标题区下方、画面中部偏上，底部预留约 15% 高度的干净空白，桌面、容器和关键道具不能贴底边或被裁切；顶部留出干净标题区，描述中不要让任何人物、头发或道具遮挡/进入标题文字区域；禁止只写单个主体或纯色背景；不要复述或改写事实原文，不要新增原文没有的事实，不要出现作者名、账号名、平台名、品牌 logo、水印或 #/＃ 话题标签。
只输出 JSON：
${examplePages}`
  const sourceLabel = (imageIndexes: number[]) =>
    imageIndexes.length > 0 ? imageIndexes.map((index) => `原图${index + 1}`).join('/') : '无原图'
  const userText = [
    `标题：${input.source.title || '未提供'}`,
    `标签：${input.source.tags.length > 0 ? input.source.tags.join('、') : '无'}`,
    '原文事实（按顺序）：',
    candidates
      .map(
        (candidate) =>
          `- [${candidate.id}]（${sourceLabel(candidate.sourceImageIndexes)}，${Array.from(candidate.text).length} 字）${candidate.text}`,
      )
      .join('\n'),
  ].join('\n')
  const outputBudget = Math.min(16_000, Math.max(4_000, candidates.length * 240))
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: [{ type: 'text', text: userText }] },
      ],
      temperature: 0.3,
      maxTokens: outputBudget,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: outputBudget,
      maxMaxTokens: Math.min(32_000, outputBudget * 2),
      retryPrompt: `上次输出无法解析、漏项或分格不符合规则。请只输出完整 JSON：${
        contentLayout === 'single'
          ? 'pages 中每页 layout 必须为 single(1 格)'
          : contentLayout === 'double'
            ? 'pages 中每页 layout 为 double(2 格)，事实总数为奇数时最后一页可 single(1 格)'
            : 'pages 中每页 layout 为 single(1 格) 或 double(2 格)'
      }，每格只能用 factId 引用一条事实，按原顺序覆盖全部事实且不重复；每格必须有 1-${FACT_TITLE_MAX_LINES} 行 lines，拼接后与原文逐字一致、每行不超过 ${FACT_TITLE_LINE_MAX_CHARS} 字且不以标点开头，并必须有 illustration。`,
      parse: (raw) => parseFactCards(raw, candidates, contentLayout),
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·金句卡规划',
    },
  )
  return result.data
}
