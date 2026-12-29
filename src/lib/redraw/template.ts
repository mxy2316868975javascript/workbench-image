/** 双格重绘固定模板：画布、单格、标题与生成参数都写死在这里，所有图共用同一套坐标。 */

export const REDRAW_CANVAS = { width: 1080, height: 1408 } as const

export const REDRAW_PANEL = { width: 1025, height: 668 } as const

export const REDRAW_PANEL_POSITIONS = {
  top: { x: 30, y: 19 },
  bottom: { x: 30, y: 719 },
} as const

export const REDRAW_GAP = 33

export const REDRAW_MARGINS = { left: 30, right: 26, top: 19, bottom: 22 } as const

export const REDRAW_TITLE_FONT_ALIAS = 'Workbench Xiguan'
export const REDRAW_TITLE_FONT_FAMILY =
  '"Workbench Xiguan", "XiguanTi", "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif'
export const REDRAW_TITLE_FONT_WEIGHT = 500

export const REDRAW_TITLE = {
  fontFamily: REDRAW_TITLE_FONT_FAMILY,
  fontSize: 56,
  fontWeight: REDRAW_TITLE_FONT_WEIGHT,
  color: '#3B2A1E',
  /** 字形顶端距单格上沿的距离 */
  topOffset: 39,
  /** 两行标题的行距 */
  lineHeight: 70,
  /** 标题最大宽度，超过就换行，不缩字号 */
  maxWidth: 945,
  /** 单行字形的期望高度；QA 用它判断字号是否一致 */
  glyphHeight: 50,
} as const

/** 标题安全区：保留标题距面板顶部的最小安全距离；minBottomGap 仅用于旧版标题带 QA 兼容。 */
export const REDRAW_TITLE_SAFETY = {
  minTopGap: 12,
  minBottomGap: 12,
} as const

export const REDRAW_GENERATION = {
  /** 单格请求尺寸：横版 3:2（4K，长边 3840） */
  size: '3840x2560',
  /** 参考图上限：最多 3 张角色 + 1 张风格 */
  maxReferenceImages: 4,
  /** 单次最多处理 18 张来源图 */
  maxSourceImages: 18,
  /** 单格生成并发数 */
  concurrency: 2,
} as const

/** public 下静态资源路径：部署到子路径时跟随 Vite base，避免绝对路径 404。 */
export function redrawPublicAsset(path: string): string {
  const base = import.meta.env?.BASE_URL || '/'
  return `${base.endsWith('/') ? base : `${base}/`}${path.replace(/^\/+/, '')}`
}

export const REDRAW_ASSETS = {
  parchment: redrawPublicAsset('workflow/parchment.jpg'),
  styleRef: redrawPublicAsset('workflow/style-ref.jpg'),
  titleFont: redrawPublicAsset('fonts/XiguanTi-8821.otf'),
} as const

export type PanelPosition = 'top' | 'bottom'

export type CharacterMode = 'card' | 'upload' | 'text'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export function panelRect(position: PanelPosition): Rect {
  const anchor = REDRAW_PANEL_POSITIONS[position]
  return { x: anchor.x, y: anchor.y, width: REDRAW_PANEL.width, height: REDRAW_PANEL.height }
}

const CLOSING_PUNCTUATION = new Set(Array.from('，。、；：！？）》」』】”’…,.;:!?)'))
const OPENING_PUNCTUATION = new Set(Array.from('（《「『【“‘(['))
const ASCII_WORD_CHAR = /[A-Za-z0-9]/
const ASCII_TOKEN_SYMBOL = /[#&+_.'-]/
const ASCII_DIGIT = /[0-9]/
const CHINESE_NUMERAL = /[零一二三四五六七八九十百千万亿两]/
const NUMBER_QUANTIFIER = new Set(
  Array.from(
    '家个只条张点分秒年月日岁元角位次份场件台套组批层页本册颗块杯碗盘瓶双对副盒箱包袋项笔步招种名头匹辆架艘座间句段篇章集期季周天升米克斤',
  ),
)

/** 标题展示前的统一清理：折叠空白并清掉 OCR 拼接在标点旁的空格，不改变语义。 */
export function normalizeTitleText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s*([，。、；：！？）》」』】”’…—])\s*/gu, '$1')
    .replace(/\s*([（《「『【“‘])\s*/gu, '$1')
    .trim()
}

/** 清理 OCR/模型标题里的重复编号与重复品牌前缀，例如 Holiland 5、好利来。 */
export function cleanDuplicatedTitlePrefix(raw: string): string {
  let text = normalizeTitleText(raw)
  const numbered = text.match(/^(.*?)(\d{1,3}\s*[、.．)）:：])\s*(.+)$/u)
  if (numbered) {
    const before = (numbered[1] ?? '').trim()
    const marker = (numbered[2] ?? '').replace(/\s+/g, '')
    const tail = (numbered[3] ?? '').trim()
    if (before) {
      const asciiOnly = /^[A-Za-z0-9\s.,&'-]+$/.test(before)
      const duplicatedBrand = tail.startsWith(before)
      if (asciiOnly || duplicatedBrand) text = `${marker}${tail}`
    }
  }
  const repeatedNumber = text.match(/^(\d{1,3})\s*[、.．)）:：]\s*(\d{1,3})\s*[、.．)）:：]\s*(.+)$/u)
  if (repeatedNumber && repeatedNumber[1] === repeatedNumber[2]) {
    text = `${repeatedNumber[1]}、${repeatedNumber[3] ?? ''}`
  }
  const repeatedBrand = text.match(/^([\u3400-\u9fffA-Za-z0-9]{2,12})\s*\1(?=[，,、\s]|$)/u)
  if (repeatedBrand && repeatedBrand[1]) text = text.slice(repeatedBrand[1].length).trim()
  return text
}

/** 去掉标题最前面的编号，供模板按当前图片序号重新统一编号。 */
export function stripLeadingTitleNumber(text: string): string {
  return text.replace(/^\s*(?:\d{1,3}\s*[、.．)）:：]|[（(]\s*\d{1,3}\s*[)）])\s*/u, '')
}

function numberedPrefixLength(chars: string[]): number {
  const match = chars.join('').match(/^\s*(?:\d{1,3}\s*[、.．)）:：]|[（(]\s*\d{1,3}\s*[)）])\s*/u)
  return match ? Array.from(match[0]).length : 0
}

function isForbiddenTitleBreak(chars: string[], cut: number, prefixEnd: number): boolean {
  if (cut <= 0 || cut >= chars.length) return false
  const previous = chars[cut - 1] ?? ''
  const next = chars[cut] ?? ''
  if (prefixEnd > 0 && cut === prefixEnd) return true
  if (OPENING_PUNCTUATION.has(previous)) return true
  if (CLOSING_PUNCTUATION.has(next)) return true
  const previousAscii = ASCII_WORD_CHAR.test(previous) || ASCII_TOKEN_SYMBOL.test(previous)
  const nextAscii = ASCII_WORD_CHAR.test(next) || ASCII_TOKEN_SYMBOL.test(next)
  if (previousAscii && nextAscii) return true
  if (ASCII_DIGIT.test(previous) && ASCII_DIGIT.test(next)) return true
  if ((ASCII_DIGIT.test(previous) || CHINESE_NUMERAL.test(previous)) && NUMBER_QUANTIFIER.has(next)) return true
  if (CHINESE_NUMERAL.test(previous) && CHINESE_NUMERAL.test(next)) {
    let right = cut
    while (right < chars.length && CHINESE_NUMERAL.test(chars[right] ?? '')) right += 1
    if (right < chars.length && NUMBER_QUANTIFIER.has(chars[right] ?? '')) return true
  }
  return false
}

/** 极端情况下所有合法断点都不可用（例如超长英文串）才逐字硬切，避免无结果。 */
function hardWrapTitleLines(chars: string[], measure: (text: string) => number, maxWidth: number): string[] {
  const lines: string[] = []
  let current = ''
  for (const char of chars) {
    if (char === ' ' && !current) continue
    const next = current + char
    if (current && char !== ' ' && measure(next.trim()) > maxWidth) {
      const trimmed = current.trim()
      if (trimmed) lines.push(trimmed)
      current = char === ' ' ? '' : char
    } else {
      current = next
    }
  }
  const tail = current.trim()
  if (tail) lines.push(tail)
  return lines
}

function titleBreakPenalty(prev: string, next: string, breakAtSpace: boolean): number {
  let penalty = 0
  if (breakAtSpace) penalty -= 80_000
  if (CLOSING_PUNCTUATION.has(prev)) penalty -= 20_000
  if (OPENING_PUNCTUATION.has(next)) penalty -= 10_000
  return penalty
}

function splitTitleLines(text: string, measure: (text: string) => number, maxWidth: number): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return []
  const chars = Array.from(normalized)
  const total = chars.length
  const prefixEnd = numberedPrefixLength(chars)
  const widthCache = new Map<string, number>()
  const measureCached = (value: string): number => {
    const cached = widthCache.get(value)
    if (cached !== undefined) return cached
    const width = measure(value)
    widthCache.set(value, width)
    return width
  }
  const skipSpaces = (position: number): number => {
    let next = position
    while (next < total && chars[next] === ' ') next += 1
    return next
  }
  const canEndLine = (end: number): boolean => {
    if (chars[end - 1] === ' ') return false
    if (end >= total) return true
    if (chars[end] === ' ') return true
    return !isForbiddenTitleBreak(chars, end, prefixEnd)
  }

  const minLines = new Array<number>(total + 1).fill(Number.POSITIVE_INFINITY)
  minLines[total] = 0
  for (let position = total - 1; position >= 0; position -= 1) {
    const start = skipSpaces(position)
    if (start >= total) {
      minLines[position] = 0
      continue
    }
    for (let end = start + 1; end <= total; end += 1) {
      if (!canEndLine(end)) continue
      const line = chars.slice(start, end).join('').trim()
      if (!line) continue
      if (Array.from(line).length > 1 && measureCached(line) > maxWidth) continue
      const restMin = minLines[end] ?? Number.POSITIVE_INFINITY
      if (restMin === Number.POSITIVE_INFINITY) continue
      minLines[position] = Math.min(minLines[position] ?? Number.POSITIVE_INFINITY, 1 + restMin)
    }
  }

  const lineCount = minLines[0] ?? Number.POSITIVE_INFINITY
  if (!Number.isFinite(lineCount) || lineCount <= 0) return hardWrapTitleLines(chars, measure, maxWidth)
  const targetWidth = measureCached(normalized) / lineCount
  const memo = new Map<number, { lines: string[]; cost: number } | null>()

  const solve = (position: number): { lines: string[]; cost: number } | null => {
    if (memo.has(position)) return memo.get(position) ?? null
    const start = skipSpaces(position)
    if (start >= total) {
      const terminal = { lines: [] as string[], cost: 0 }
      memo.set(position, terminal)
      return terminal
    }
    let best: { lines: string[]; cost: number } | null = null
    for (let end = start + 1; end <= total; end += 1) {
      if (!canEndLine(end)) continue
      const line = chars.slice(start, end).join('').trim()
      if (!line) continue
      const width = measureCached(line)
      if (Array.from(line).length > 1 && width > maxWidth) continue
      const restMin = minLines[end] ?? Number.POSITIVE_INFINITY
      if (restMin === Number.POSITIVE_INFINITY) continue
      if (1 + restMin !== (minLines[start] ?? Number.POSITIVE_INFINITY)) continue
      const rest = solve(end)
      if (!rest) continue
      const nextStart = skipSpaces(end)
      const isLast = nextStart >= total
      const breakAtSpace = !isLast && chars[end] === ' '
      const prevChar = chars[end - 1] ?? ''
      const nextChar = isLast ? '' : (chars[nextStart] ?? '')
      const penalty = isLast ? 0 : titleBreakPenalty(prevChar, nextChar, breakAtSpace)
      const widthCost = (width - targetWidth) * (width - targetWidth)
      const orphanPenalty = isLast && lineCount > 1 && Array.from(line).length <= 1 ? 500_000 : 0
      const cost = widthCost + penalty + orphanPenalty + rest.cost
      if (!best || cost < best.cost) best = { lines: [line, ...rest.lines], cost }
    }
    memo.set(position, best)
    return best
  }

  const result = solve(0)
  if (!result || result.lines.length === 0) return hardWrapTitleLines(chars, measure, maxWidth)
  return result.lines
}

/** 按最大宽度均衡切行；数字/英文词/量词与标点不会被拆开。 */
export function wrapTitleLines(
  text: string,
  measure: (text: string) => number,
  maxWidth: number = REDRAW_TITLE.maxWidth,
): string[] {
  return splitTitleLines(text, measure, maxWidth)
}

/** 宽度感知的均衡断行：内容页与封面共用同一套规则。 */
export function wrapBalancedTitleLines(
  text: string,
  measure: (text: string) => number,
  maxWidth: number = REDRAW_COVER.title.maxWidth,
): string[] {
  return splitTitleLines(text, measure, maxWidth)
}

/** 估算单个字符宽度：中文全角按字号，数字字母按半角，空格更窄。 */
export function approximateTitleWidth(text: string, fontSize: number = REDRAW_TITLE.fontSize): number {
  let width = 0
  for (const char of Array.from(text)) {
    if (char === ' ') {
      width += fontSize * 0.35
      continue
    }
    if (/[\u0020-\u007e]/.test(char)) {
      width += fontSize * (char === '%' ? 0.88 : 0.56)
      continue
    }
    width += fontSize
  }
  return width
}

export function estimateTitleLines(text: string): string[] {
  return wrapTitleLines(text, (value) => approximateTitleWidth(value))
}

export function estimateTitleLineCount(text: string): number {
  return Math.max(1, estimateTitleLines(text).length)
}

export interface BorderEdgeExpectation {
  start: number
  end: number
}

/** 参考笔记实测的边框坐标；QA 允许 ±tolerance 的栅格化误差。 */
export const REDRAW_EXPECTED_BORDER = {
  cols: [
    { start: 30, end: 33 },
    { start: 1051, end: 1054 },
  ] as BorderEdgeExpectation[],
  rows: [
    { start: 19, end: 22 },
    { start: 683, end: 686 },
    { start: 719, end: 722 },
    { start: 1383, end: 1386 },
  ] as BorderEdgeExpectation[],
  tolerance: 3,
} as const

/** 一张上下双格成图对应的两个面板序号：上格偶数、下格奇数。 */
export function panelIndexFor(imageIndex: number, panel: PanelPosition): number {
  return imageIndex * 2 + (panel === 'top' ? 0 : 1)
}

/** 该张还缺哪几格（单张生成只补缺格）。 */
export function missingPanels(panels: Record<number, string>, imageIndex: number): PanelPosition[] {
  const missing: PanelPosition[] = []
  if (!panels[panelIndexFor(imageIndex, 'top')]) missing.push('top')
  if (!panels[panelIndexFor(imageIndex, 'bottom')]) missing.push('bottom')
  return missing
}

/** 额外封面图：单独版式（大标题 + 角色主视觉），不占 13 张内容图的编号。 */
export const REDRAW_COVER = {
  panel: { x: 30, y: 19, width: 1025, height: 1367 } as Rect,
  title: {
    fontFamily: REDRAW_TITLE.fontFamily,
    fontSize: 78,
    fontWeight: REDRAW_TITLE_FONT_WEIGHT,
    color: '#3B2A1E',
    topOffset: 60,
    lineHeight: 98,
    maxWidth: 945,
    glyphHeight: 70,
    /** 封面标题最多行数（每行约 10 个中文字符） */
    maxLines: 3,
  },
  generation: {
    /** 优先 3:4（与封面单格同比例，4K 长边 3840）；接口不接受时退回兼容尺寸 1024x1536 */
    size: '2880x3840',
    fallbackSize: '1024x1536',
  },
  expectedBorder: {
    cols: [
      { start: 30, end: 33 },
      { start: 1051, end: 1054 },
    ] as BorderEdgeExpectation[],
    rows: [
      { start: 19, end: 22 },
      { start: 1382, end: 1385 },
    ] as BorderEdgeExpectation[],
    tolerance: 3,
  },
} as const

export function coverTitleLineCount(text: string): number {
  const lines = wrapBalancedTitleLines(
    text,
    (value) => approximateTitleWidth(value, REDRAW_COVER.title.fontSize),
    REDRAW_COVER.title.maxWidth,
  )
  return Math.max(1, lines.length)
}

/** 校验封面标题：非空且按当前模板宽度不超过 3 行，不做静默截断。 */
export function validateCoverTitle(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return ['封面标题不能为空']
  const lines = coverTitleLineCount(normalized)
  if (lines > REDRAW_COVER.title.maxLines) {
    return [`封面标题约 ${lines} 行，最多 ${REDRAW_COVER.title.maxLines} 行`]
  }
  return []
}
