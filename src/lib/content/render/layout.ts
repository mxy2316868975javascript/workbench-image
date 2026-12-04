/**
 * 文字排版纯函数：断行、字号适配、溢出判定。
 * 不依赖 Canvas，测量函数由调用方注入；默认用量级估算，QA 和测试可直接用。
 */

import type { TextBlock } from '../types.ts'

/** 给定文本和字号，返回宽度（px）。渲染时注入 ctx.measureText，测试时注入固定比例。 */
export type TextMeasure = (text: string, fontSize: number) => number

export interface TextLayoutInput {
  text: string
  width: number
  height: number
  fontSize: number
  lineHeight: number
  maxLines: number
}

export interface TextLayout {
  /** 实际渲染的行（最多 maxLines 行） */
  lines: string[]
  /** 适配后的字号 */
  fontSize: number
  /** 行高倍数 */
  lineHeight: number
  /** 单行像素高度 = fontSize * lineHeight */
  lineHeightPx: number
  /** 未截断时的总行数 */
  totalLines: number
  /** 被 maxLines 截掉的行数 */
  clippedLines: number
  /** 内容是否装不下：行数超限或总高度超过文本框 */
  overflow: boolean
  /** 按最终字号排完全部内容所需高度（px） */
  requiredHeight: number
}

const MIN_FONT_SIZE = 16
const MIN_FONT_RATIO = 0.6
const FONT_STEP = 2
const DEFAULT_LINE_HEIGHT = 1.25

const CJK_PATTERN = /[\u2e80-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]/
const NARROW_PATTERN = /[iIl.,:;!|'`()[\]{}]/
const WIDE_LATIN_PATTERN = /[A-Z0-9mwMW@#%&]/

function charWidth(char: string): number {
  if (CJK_PATTERN.test(char)) return 1
  if (char === ' ' || char === '\t') return 0.3
  if (NARROW_PATTERN.test(char)) return 0.32
  if (WIDE_LATIN_PATTERN.test(char)) return 0.66
  return 0.55
}

/** 不依赖 Canvas 的宽度估算：中文 1em，空格 0.3em，西文按字符类别。 */
export function estimateTextWidth(text: string, fontSize: number): number {
  let units = 0
  for (const char of Array.from(text)) units += charWidth(char)
  return units * fontSize
}

/** 把连续字母数字当成一个不可拆的词，其余字符逐字可断。 */
function tokenize(paragraph: string): string[] {
  const tokens: string[] = []
  let word = ''
  const flush = () => {
    if (word) {
      tokens.push(word)
      word = ''
    }
  }
  for (const char of Array.from(paragraph)) {
    if (/[A-Za-z0-9'’_-]/.test(char)) {
      word += char
      continue
    }
    flush()
    tokens.push(char)
  }
  flush()
  return tokens
}

/** 单个超宽词按字符硬切，避免整行只剩一个词。 */
function splitLongToken(
  token: string,
  lines: string[],
  state: { current: string; width: number },
  maxWidth: number,
  fontSize: number,
  measure: TextMeasure,
): void {
  for (const char of Array.from(token)) {
    const charWidthValue = measure(char, fontSize)
    if (state.current && state.width + charWidthValue > maxWidth) {
      lines.push(state.current.trimEnd())
      state.current = ''
      state.width = 0
    }
    state.current += char
    state.width += charWidthValue
  }
}

/**
 * 按最大宽度断行。保留显式换行和空行；西文单词优先整体换行。
 * maxWidth <= 0 时只按换行拆，交给上层判溢出。
 */
export function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: TextMeasure = estimateTextWidth,
): string[] {
  if (!text) return []
  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n')
  // 首尾空行不占版面，段内空行保留。
  while (paragraphs.length > 0 && !paragraphs[0]?.trim()) paragraphs.shift()
  while (paragraphs.length > 0 && !paragraphs[paragraphs.length - 1]?.trim()) paragraphs.pop()
  if (maxWidth <= 0) return paragraphs

  const lines: string[] = []
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }

    const tokens = tokenize(paragraph)
    const state = { current: '', width: 0 }
    for (const token of tokens) {
      if (token === ' ' && !state.current) continue
      const tokenWidth = measure(token, fontSize)

      if (state.current && state.width + tokenWidth > maxWidth) {
        lines.push(state.current.trimEnd())
        state.current = ''
        state.width = 0
        if (token === ' ') continue
      }

      if (tokenWidth > maxWidth && !state.current) {
        splitLongToken(token, lines, state, maxWidth, fontSize, measure)
        continue
      }

      state.current += token
      state.width += tokenWidth
    }

    if (state.current) lines.push(state.current.trimEnd())
    if (lines.length === 0) lines.push('')
  }

  return lines
}

function blankLayout(fontSize: number, lineHeight: number): TextLayout {
  return {
    lines: [],
    fontSize,
    lineHeight,
    lineHeightPx: fontSize * lineHeight,
    totalLines: 0,
    clippedLines: 0,
    overflow: false,
    requiredHeight: 0,
  }
}

/**
 * 从请求字号逐级缩小（每次 2px，最低 16px 或请求字号的 60%），
 * 直到行数和总高度都装进文本框；仍装不下则标记 overflow。
 */
export function layoutText(input: TextLayoutInput, measure: TextMeasure = estimateTextWidth): TextLayout {
  const requestedSize = Math.max(1, Math.round(input.fontSize) || MIN_FONT_SIZE)
  const lineHeight = input.lineHeight > 0 ? input.lineHeight : DEFAULT_LINE_HEIGHT
  const maxLines = Math.max(1, Math.floor(input.maxLines) || 1)
  const width = Math.max(0, input.width)
  const height = Math.max(0, input.height)
  const text = input.text ?? ''

  if (!text.trim()) return blankLayout(requestedSize, lineHeight)

  const minSize = Math.min(requestedSize, Math.max(MIN_FONT_SIZE, Math.round(requestedSize * MIN_FONT_RATIO)))

  let size = requestedSize
  let wrapped = wrapText(text, width, size, measure)
  const fits = (lines: string[], fontSize: number) =>
    lines.length * fontSize * lineHeight <= height + 0.5 && lines.length <= maxLines

  while (!fits(wrapped, size) && size > minSize) {
    size = Math.max(minSize, size - FONT_STEP)
    wrapped = wrapText(text, width, size, measure)
  }

  const totalLines = wrapped.length
  const requiredHeight = totalLines * size * lineHeight
  const overflow = totalLines > maxLines || requiredHeight > height + 0.5
  const lines = wrapped.slice(0, maxLines)

  return {
    lines,
    fontSize: size,
    lineHeight,
    lineHeightPx: size * lineHeight,
    totalLines,
    clippedLines: totalLines - lines.length,
    overflow,
    requiredHeight,
  }
}

/** TextBlock 的排版快捷入口。 */
export function layoutTextBlock(
  block: Pick<TextBlock, 'content' | 'width' | 'height' | 'fontSize' | 'lineHeight' | 'maxLines'>,
  measure: TextMeasure = estimateTextWidth,
): TextLayout {
  return layoutText(
    {
      text: block.content,
      width: block.width,
      height: block.height,
      fontSize: block.fontSize,
      lineHeight: block.lineHeight,
      maxLines: block.maxLines,
    },
    measure,
  )
}

/** QA 用：返回所有内容非空且溢出的文字块。 */
export function findOverflowBlocks<
  T extends Pick<TextBlock, 'content' | 'width' | 'height' | 'fontSize' | 'lineHeight' | 'maxLines'>,
>(blocks: T[], measure: TextMeasure = estimateTextWidth): Array<{ block: T; layout: TextLayout }> {
  const result: Array<{ block: T; layout: TextLayout }> = []
  for (const block of blocks) {
    if (!block.content.trim()) continue
    const layout = layoutTextBlock(block, measure)
    if (layout.overflow) result.push({ block, layout })
  }
  return result
}
