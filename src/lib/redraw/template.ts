/** 双格重绘固定模板：画布、单格、标题与生成参数都写死在这里，所有图共用同一套坐标。 */

export const REDRAW_CANVAS = { width: 1080, height: 1408 } as const

export const REDRAW_PANEL = { width: 1025, height: 668 } as const

export const REDRAW_PANEL_POSITIONS = {
  top: { x: 30, y: 19 },
  bottom: { x: 30, y: 719 },
} as const

export const REDRAW_GAP = 33

export const REDRAW_MARGINS = { left: 30, right: 26, top: 19, bottom: 22 } as const

export const REDRAW_TITLE = {
  fontFamily: '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif',
  fontSize: 66,
  fontWeight: 900,
  color: '#3B2A1E',
  /** 字形顶端距单格上沿的距离 */
  topOffset: 39,
  /** 两行标题的行距 */
  lineHeight: 80,
  /** 标题最大宽度，超过就换行，不缩字号 */
  maxWidth: 945,
  /** 单行字形的期望高度；QA 用它判断字号是否一致 */
  glyphHeight: 63,
} as const

export const REDRAW_GENERATION = {
  /** 单格请求尺寸：横版 3:2 */
  size: '1536x1024',
  /** 短标题（单行）顶部留空比例 */
  shortTopBlankRatio: 0.22,
  shortIllustrationTopRatio: 0.24,
  /** 长标题（两行）顶部留空比例 */
  longTopBlankRatio: 0.36,
  longIllustrationTopRatio: 0.38,
  /** 参考图上限：最多 3 张角色 + 1 张风格 */
  maxReferenceImages: 4,
  /** 单次最多处理 18 张来源图 */
  maxSourceImages: 18,
  /** 单格生成并发数 */
  concurrency: 2,
} as const

export const REDRAW_ASSETS = {
  parchment: '/workflow/parchment.jpg',
  styleRef: '/workflow/style-ref.jpg',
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

/** 按最大宽度切行；行尾标点跟随上一行，行首开括号跟随下一行。 */
export function wrapTitleLines(
  text: string,
  measure: (text: string) => number,
  maxWidth: number = REDRAW_TITLE.maxWidth,
): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return []

  const lines: string[] = []
  let current = ''

  for (const char of Array.from(normalized)) {
    const next = current + char
    if (!current || measure(next) <= maxWidth) {
      current = next
      continue
    }
    if (CLOSING_PUNCTUATION.has(char)) {
      current = next
      continue
    }
    let carry = ''
    const last = current.slice(-1)
    if (OPENING_PUNCTUATION.has(last) && current.length > 1) {
      carry = last
      current = current.slice(0, -1)
    }
    lines.push(current)
    current = carry + char
  }

  if (current) lines.push(current)
  return balanceTitleLines(lines)
}

/** 末行只剩一两个字时，从上一行挪字下来，避免单字孤儿；闭合标点随前一个字一起下移。 */
function balanceTitleLines(lines: string[]): string[] {
  if (lines.length < 2) return lines
  const result = [...lines]
  for (let index = result.length - 1; index > 0; index -= 1) {
    let current = result[index] ?? ''
    let previous = result[index - 1] ?? ''
    while (Array.from(current).length < 3 && Array.from(previous).length > 2) {
      const chars = Array.from(previous)
      let moveCount = 1
      while (moveCount < chars.length && CLOSING_PUNCTUATION.has(chars[chars.length - moveCount] ?? '')) {
        moveCount += 1
      }
      const firstChar = Array.from(current)[0]
      if (firstChar && CLOSING_PUNCTUATION.has(firstChar)) break
      const moving = chars.slice(chars.length - moveCount).join('')
      const beforeMoving = chars[chars.length - moveCount - 1]
      if (beforeMoving && OPENING_PUNCTUATION.has(beforeMoving)) break
      previous = chars.slice(0, chars.length - moveCount).join('')
      current = moving + current
    }
    result[index - 1] = previous
    result[index] = current
  }
  return result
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

/** 单行走 22% 顶部留白，两行以上换成 36%，给固定字号的换行留出空间。 */
export function generationBlankRatios(text: string): {
  topBlankRatio: number
  illustrationTopRatio: number
  lineCount: number
} {
  const lineCount = estimateTitleLineCount(text)
  if (lineCount > 1) {
    return {
      topBlankRatio: REDRAW_GENERATION.longTopBlankRatio,
      illustrationTopRatio: REDRAW_GENERATION.longIllustrationTopRatio,
      lineCount,
    }
  }
  return {
    topBlankRatio: REDRAW_GENERATION.shortTopBlankRatio,
    illustrationTopRatio: REDRAW_GENERATION.shortIllustrationTopRatio,
    lineCount,
  }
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
    fontSize: 88,
    fontWeight: 900,
    color: '#3B2A1E',
    topOffset: 60,
    lineHeight: 108,
    maxWidth: 945,
    glyphHeight: 84,
    maxChars: 12,
  },
  subtitle: {
    fontSize: 42,
    fontWeight: 600,
    color: '#5C5449',
    lineHeight: 58,
    gap: 14,
    maxWidth: 945,
  },
  generation: {
    /** 优先 3:4（与封面单格同比例）；接口不接受时退回 1024x1536 */
    size: '1080x1440',
    fallbackSize: '1024x1536',
    topBlankRatio: 0.3,
    illustrationTopRatio: 0.33,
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
  const lines = wrapTitleLines(
    text,
    (value) => approximateTitleWidth(value, REDRAW_COVER.title.fontSize),
    REDRAW_COVER.title.maxWidth,
  )
  return Math.max(1, lines.length)
}
