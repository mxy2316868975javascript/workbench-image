/**
 * 文字排版：逐字步进，不依赖 Canvas letterSpacing。
 * 双格母版的字距按「字号 × (1 + tracking)」推进，保证跨浏览器一致。
 */

export interface TextDrawOp {
  type: 'text'
  text: string
  x: number
  y: number
  size: number
  weight: number
  color: string
  /** 每个字的水平步进；缺省时由 paint 用 measureText 自然排版 */
  step?: number
  fontFamily: string
  /** textBaseline 使用 top；保留字段便于后续校准 */
  baseline?: 'top' | 'middle'
  /** Canvas textAlign；手写标注按位置用 left/center/right */
  align?: CanvasTextAlign
  /** 手写标注轻微倾斜，单位度 */
  rotate?: number
}

export function charCount(text: string): number {
  return Array.from(text.trim()).length
}

export function trackedStep(size: number, tracking: number): number {
  // 固定到 0.01px，避免浮点尾差进入快照和导出坐标
  return Math.round(size * (1 + tracking) * 100) / 100
}

/** 一行固定步进文字的视觉宽度：最后一个字不额外加字距。 */
export function trackedWidth(text: string, size: number, tracking: number): number {
  const count = charCount(text)
  if (count === 0) return 0
  return (count - 1) * trackedStep(size, tracking) + size
}

export function buildTrackedTextOps(options: {
  text: string
  x: number
  y: number
  size: number
  weight?: number
  color: string
  tracking: number
  fontFamily: string
  /** 额外墨迹偏移，用于把 CSS top 换算成 Canvas top */
  inkOffsetY?: number
}): TextDrawOp[] {
  const chars = Array.from(options.text.trim())
  if (chars.length === 0) return []
  const step = trackedStep(options.size, options.tracking)
  const y = options.y + (options.inkOffsetY ?? 0)
  return chars.map((char, index) => ({
    type: 'text' as const,
    text: char,
    x: options.x + index * step,
    y,
    size: options.size,
    weight: options.weight ?? 400,
    color: options.color,
    step,
    fontFamily: options.fontFamily,
    baseline: 'top' as const,
  }))
}

/** 按字素换行；中文可直接断行，英文也在字符边界断开，避免单张文案溢出。 */
export function wrapByChars(text: string, maxChars: number, maxLines = 2): string[] {
  const chars = Array.from(text.trim())
  if (chars.length === 0) return []
  const lines: string[] = []
  const perLine = Math.max(1, Math.floor(maxChars))
  for (let index = 0; index < chars.length; index += perLine) {
    if (lines.length >= maxLines) {
      const last = lines[maxLines - 1] ?? ''
      const rest = chars.slice(index).join('')
      lines[maxLines - 1] = `${last}${rest}`.slice(0, perLine)
      break
    }
    lines.push(chars.slice(index, index + perLine).join(''))
  }
  return lines
}

export function buildNaturalTextOp(options: {
  text: string
  x: number
  y: number
  size: number
  weight?: number
  color: string
  fontFamily: string
  inkOffsetY?: number
  align?: CanvasTextAlign
  rotate?: number
}): TextDrawOp {
  return {
    type: 'text',
    text: options.text,
    x: options.x,
    y: options.y + (options.inkOffsetY ?? 0),
    size: options.size,
    weight: options.weight ?? 400,
    color: options.color,
    fontFamily: options.fontFamily,
    baseline: 'top',
    align: options.align,
    rotate: options.rotate,
  }
}
