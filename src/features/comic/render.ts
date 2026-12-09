import { type ComicPageDraft, parseTitle, type TitleLine, type TitleSegment } from '@/lib/comic'

export const PAGE_WIDTH = 1080
export const PAGE_HEIGHT = 1440

const MARGIN = 28
const GAP = 24
const PANEL_WIDTH = PAGE_WIDTH - MARGIN * 2
const PANEL_HEIGHT = (PAGE_HEIGHT - MARGIN * 2 - GAP) / 2
const RADIUS = 28
const BORDER_WIDTH = 8
const OUTER_BORDER = 6

const CREAM = '#faf6ec'
const PLACEHOLDER_BG = '#fffdf7'
const INK = '#1b1b18'
const ACCENT = '#c2410c'
const MUTED = '#9a9585'
const DASH = '#c9c4b4'
const FALLBACK_FONT = '"PingFang SC", "Hiragino Sans GB", sans-serif'
const UI_FONT = '"PingFang SC", "Hiragino Sans GB", sans-serif'

function titleFontStack(family: string): string {
  return `"${family}", ${FALLBACK_FONT}`
}

export interface ComicRenderImages {
  first: HTMLImageElement | null
  second: HTMLImageElement | null
}

/** 可选皮肤；不传时保持原来的黑框纸底样式。 */
export interface ComicRenderTheme {
  paper?: string
  panelBackground?: string
  panelBorder?: string
  outerBorder?: string
  titleColor?: string
  accentColor?: string
  titleStroke?: string
  muted?: string
  dash?: string
}

type ResolvedTheme = Required<ComicRenderTheme>

const DEFAULT_THEME: ResolvedTheme = {
  paper: CREAM,
  panelBackground: PLACEHOLDER_BG,
  panelBorder: INK,
  outerBorder: INK,
  titleColor: INK,
  accentColor: ACCENT,
  titleStroke: CREAM,
  muted: MUTED,
  dash: DASH,
}

function resolveTheme(theme?: ComicRenderTheme): ResolvedTheme {
  return { ...DEFAULT_THEME, ...theme }
}

interface PanelBox {
  x: number
  y: number
  width: number
  height: number
  image: HTMLImageElement | null
  title: string
  index: number
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.arcTo(x + width, y, x + width, y + r, r)
  ctx.lineTo(x + width, y + height - r)
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r)
  ctx.lineTo(x + r, y + height)
  ctx.arcTo(x, y + height, x, y + height - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const scale = Math.max(width / image.width, height / image.height)
  const drawWidth = image.width * scale
  const drawHeight = image.height * scale
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight)
}

function drawPlaceholder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  index: number,
  theme: ResolvedTheme,
): void {
  ctx.save()
  ctx.strokeStyle = theme.dash
  ctx.lineWidth = 3
  ctx.setLineDash([18, 14])
  roundRectPath(ctx, x + 32, y + 32, width - 64, height - 64, 20)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = theme.muted
  ctx.font = `36px ${UI_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`第 ${index} 格待生成`, x + width / 2, y + height / 2)
  ctx.restore()
}

/** 中文行首禁则：这些标点不能出现在折行后的行首。 */
const NO_LINE_START = new Set(Array.from('，。、；：！？）】」』…—·'))

function hasCjk(lines: TitleLine[]): boolean {
  return /[\u3400-\u9fff]/.test(lines.map((line) => line.map((segment) => segment.text).join('')).join(''))
}

/** 英文按空格分词断行，超长单词才按字符切；中文按标点小句断行。 */
function wrapTitleLines(ctx: CanvasRenderingContext2D, lines: TitleLine[], maxWidth: number): TitleLine[] {
  if (!hasCjk(lines)) return wrapEnglishTitleLines(ctx, lines, maxWidth)

  const wrapped: TitleLine[] = []
  for (const line of lines) {
    const atoms: TitleSegment[][] = []
    let atom: TitleSegment[] = []
    for (const segment of line) {
      for (const char of Array.from(segment.text)) {
        atom.push({ text: char, accent: segment.accent })
        if (NO_LINE_START.has(char)) {
          atoms.push(atom)
          atom = []
        }
      }
    }
    if (atom.length > 0) atoms.push(atom)

    let current: TitleSegment[] = []
    let width = 0
    const flush = () => {
      if (current.length === 0) return
      wrapped.push(current)
      current = []
      width = 0
    }

    for (const item of atoms) {
      const itemWidth = item.reduce((sum, segment) => sum + ctx.measureText(segment.text).width, 0)
      const last = item[item.length - 1]
      // 标点允许悬挂在行尾，避免为了一个逗号把整句挤到下一行。
      const hanging = last && NO_LINE_START.has(last.text) ? ctx.measureText(last.text).width : 0
      if (current.length > 0 && width + itemWidth > maxWidth && width + itemWidth - hanging > maxWidth) {
        flush()
      }
      if (itemWidth <= maxWidth) {
        current.push(...item)
        width += itemWidth
        continue
      }
      for (const segment of item) {
        const charWidth = ctx.measureText(segment.text).width
        if (current.length > 0 && width + charWidth > maxWidth) {
          const canHang = NO_LINE_START.has(segment.text) && width <= maxWidth
          if (!canHang) flush()
        }
        current.push(segment)
        width += charWidth
      }
    }
    flush()
  }
  return wrapped
}

function wrapEnglishTitleLines(ctx: CanvasRenderingContext2D, lines: TitleLine[], maxWidth: number): TitleLine[] {
  const wrapped: TitleLine[] = []
  for (const line of lines) {
    const words: TitleLine[] = []
    let word: TitleLine = []
    for (const segment of line) {
      for (const char of Array.from(segment.text)) {
        word.push({ text: char, accent: segment.accent })
        if (/\s/.test(char)) {
          words.push(word)
          word = []
        }
      }
    }
    if (word.length > 0) words.push(word)

    let current: TitleLine = []
    let width = 0
    const flush = () => {
      if (current.length === 0) return
      while (current.length > 1) {
        const head = current[0]
        if (!head || !/^\s+$/.test(head.text)) break
        current.shift()
      }
      wrapped.push(current)
      current = []
      width = 0
    }

    for (const item of words) {
      const itemWidth = item.reduce((sum, segment) => sum + ctx.measureText(segment.text).width, 0)
      if (current.length > 0 && width + itemWidth > maxWidth) flush()
      if (itemWidth <= maxWidth) {
        current.push(...item)
        width += itemWidth
        continue
      }
      for (const segment of item) {
        const charWidth = ctx.measureText(segment.text).width
        if (current.length > 0 && width + charWidth > maxWidth) flush()
        current.push(segment)
        width += charWidth
      }
    }
    flush()
  }
  return wrapped
}

function drawTitle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  fontFamily: string,
  theme: ResolvedTheme,
): void {
  const lines = parseTitle(title)
  if (lines.length === 0) return

  const font = titleFontStack(fontFamily)
  const maxWidth = width - 120
  let fontSize = 76
  while (fontSize > 40) {
    ctx.font = `${fontSize}px ${font}`
    const widest = Math.max(
      ...lines.map((line) => line.reduce((sum, segment) => sum + ctx.measureText(segment.text).width, 0)),
    )
    if (widest <= maxWidth) break
    fontSize -= 2
  }

  ctx.save()
  ctx.font = `${fontSize}px ${font}`
  // 原文长句按实际宽度拆成多行，避免只缩到 40px 后被裁掉。
  const wrapped = wrapTitleLines(ctx, lines, maxWidth)
  const lineHeight = Math.round(fontSize * 1.14)
  const top = y + 54
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'

  wrapped.forEach((line, lineIndex) => {
    const totalWidth = line.reduce((sum, segment) => sum + ctx.measureText(segment.text).width, 0)
    let cursorX = x + (width - totalWidth) / 2
    const lineY = top + lineIndex * lineHeight
    // 标题超出面板时由外层 clip 裁掉，避免盖到下一格
    if (lineY + lineHeight > y + height) return

    for (const segment of line) {
      ctx.lineWidth = 10
      ctx.strokeStyle = theme.titleStroke
      ctx.strokeText(segment.text, cursorX, lineY)
      ctx.fillStyle = segment.accent ? theme.accentColor : theme.titleColor
      ctx.fillText(segment.text, cursorX, lineY)
      cursorX += ctx.measureText(segment.text).width
    }
  })

  ctx.restore()
}

function drawPanel(ctx: CanvasRenderingContext2D, panel: PanelBox, fontFamily: string, theme: ResolvedTheme): void {
  ctx.save()
  roundRectPath(ctx, panel.x, panel.y, panel.width, panel.height, RADIUS)
  ctx.clip()
  ctx.fillStyle = theme.panelBackground
  ctx.fillRect(panel.x, panel.y, panel.width, panel.height)
  if (panel.image) {
    drawCover(ctx, panel.image, panel.x, panel.y, panel.width, panel.height)
  } else {
    drawPlaceholder(ctx, panel.x, panel.y, panel.width, panel.height, panel.index, theme)
  }
  ctx.restore()

  ctx.save()
  roundRectPath(ctx, panel.x, panel.y, panel.width, panel.height, RADIUS)
  ctx.lineWidth = BORDER_WIDTH
  ctx.strokeStyle = theme.panelBorder
  ctx.stroke()
  ctx.restore()

  ctx.save()
  roundRectPath(ctx, panel.x, panel.y, panel.width, panel.height, RADIUS)
  ctx.clip()
  drawTitle(ctx, panel.x, panel.y, panel.width, panel.height, panel.title, fontFamily, theme)
  ctx.restore()
}

/** 预览和导出共用：同一套坐标、字体和裁切，避免 CSS 预览与 PNG 不一致。 */
export function renderComicPage(
  canvas: HTMLCanvasElement,
  page: ComicPageDraft,
  images: ComicRenderImages,
  fontFamily: string,
  theme?: ComicRenderTheme,
): void {
  canvas.width = PAGE_WIDTH
  canvas.height = PAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const palette = resolveTheme(theme)

  ctx.fillStyle = palette.paper
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT)

  drawPanel(
    ctx,
    {
      x: MARGIN,
      y: MARGIN,
      width: PANEL_WIDTH,
      height: PANEL_HEIGHT,
      image: images.first,
      title: page.panels[0].title,
      index: 1,
    },
    fontFamily,
    palette,
  )

  drawPanel(
    ctx,
    {
      x: MARGIN,
      y: MARGIN + PANEL_HEIGHT + GAP,
      width: PANEL_WIDTH,
      height: PANEL_HEIGHT,
      image: images.second,
      title: page.panels[1].title,
      index: 2,
    },
    fontFamily,
    palette,
  )

  ctx.save()
  roundRectPath(ctx, 14, 14, PAGE_WIDTH - 28, PAGE_HEIGHT - 28, 26)
  ctx.lineWidth = OUTER_BORDER
  ctx.strokeStyle = palette.outerBorder
  ctx.stroke()
  ctx.restore()
}

/** 小红书封面：全出血封面图 + 顶部纸色标题带，标题沿用页面字体。 */
export function renderComicCover(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  title: string,
  fontFamily: string,
  theme?: ComicRenderTheme,
): void {
  canvas.width = PAGE_WIDTH
  canvas.height = PAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const palette = resolveTheme(theme)

  ctx.fillStyle = palette.paper
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT)
  drawCover(ctx, image, 0, 0, PAGE_WIDTH, PAGE_HEIGHT)

  const layout = layoutCoverTitle(ctx, title, fontFamily, PAGE_WIDTH)
  const bandHeight = layout?.bandHeight ?? 260
  drawCoverBand(ctx, bandHeight, palette.paper)
  if (layout) drawCoverTitle(ctx, layout, fontFamily, palette)

  ctx.save()
  roundRectPath(ctx, 14, 14, PAGE_WIDTH - 28, PAGE_HEIGHT - 28, 26)
  ctx.lineWidth = OUTER_BORDER
  ctx.strokeStyle = palette.outerBorder
  ctx.stroke()
  ctx.restore()
}

/** 标题带底部渐隐高度；带子不要直接切在图片上。 */
const COVER_BAND_FADE = 56

interface CoverTitleLayout {
  lines: TitleLine[]
  fontSize: number
  lineHeight: number
  bandHeight: number
  top: number
}

/** #rrggbb -> rgba；不是纯 hex 时回退原色。 */
function withAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim())
  const hex = match?.[1]
  if (!hex) return color
  const value = Number.parseInt(hex, 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

/** 按标题行数与可用高度共同决定字号和带高，避免一行标题留下大片空白或长标题被裁。 */
function layoutCoverTitle(
  ctx: CanvasRenderingContext2D,
  title: string,
  fontFamily: string,
  pageWidth: number,
): CoverTitleLayout | null {
  const sourceLines = parseTitle(title)
  if (sourceLines.length === 0) return null

  const font = titleFontStack(fontFamily)
  const maxWidth = pageWidth - 144
  let fontSize = 96
  let lines = sourceLines
  let lineHeight = Math.round(fontSize * 1.16)
  let singleLine = false

  // 短标题优先用较大字号排成单行，不要为了铺满宽度硬折出孤字。
  for (let size = 96; size >= 64; size -= 4) {
    ctx.font = `${size}px ${font}`
    const wrapped = wrapTitleLines(ctx, sourceLines, maxWidth)
    if (wrapped.length === sourceLines.length) {
      fontSize = size
      lines = wrapped
      lineHeight = Math.round(size * 1.16)
      singleLine = true
      break
    }
  }

  if (!singleLine) {
    for (let size = 96; size >= 48; size -= 4) {
      ctx.font = `${size}px ${font}`
      const wrapped = wrapTitleLines(ctx, sourceLines, maxWidth)
      const height = Math.round(size * 1.16)
      const lastLine = wrapped[wrapped.length - 1] ?? []
      const lastChars = lastLine.reduce((sum, segment) => sum + Array.from(segment.text).length, 0)
      fontSize = size
      lines = wrapped
      lineHeight = height
      // 最后一行至少四个字，避免“大运未到，先垫桌 / 脚”这种孤尾。
      if (wrapped.length <= 3 && wrapped.length * height + 120 <= 420 && lastChars >= 4) break
    }
  }

  ctx.font = `${fontSize}px ${font}`
  const bandHeight = Math.max(260, Math.min(420, lines.length * lineHeight + 120))
  const visualHeight = bandHeight - COVER_BAND_FADE / 2
  const top = Math.max(64, Math.round((visualHeight - lines.length * lineHeight) / 2))
  return { lines, fontSize, lineHeight, bandHeight, top }
}

function drawCoverBand(ctx: CanvasRenderingContext2D, bandHeight: number, paper: string): void {
  ctx.save()
  ctx.fillStyle = withAlpha(paper, 0.94)
  ctx.fillRect(0, 0, PAGE_WIDTH, bandHeight - COVER_BAND_FADE / 2)

  const fade = ctx.createLinearGradient(0, bandHeight - COVER_BAND_FADE, 0, bandHeight + COVER_BAND_FADE / 2)
  fade.addColorStop(0, withAlpha(paper, 0.94))
  fade.addColorStop(1, withAlpha(paper, 0))
  ctx.fillStyle = fade
  ctx.fillRect(0, bandHeight - COVER_BAND_FADE, PAGE_WIDTH, COVER_BAND_FADE * 1.5)
  ctx.restore()
}

function drawCoverTitle(
  ctx: CanvasRenderingContext2D,
  layout: CoverTitleLayout,
  fontFamily: string,
  theme: ResolvedTheme,
): void {
  const font = titleFontStack(fontFamily)
  const x = 72
  const width = PAGE_WIDTH - x * 2
  const strokeWidth = Math.max(4, Math.round(layout.fontSize * 0.075))

  ctx.save()
  ctx.font = `${layout.fontSize}px ${font}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'

  layout.lines.forEach((line, lineIndex) => {
    const totalWidth = line.reduce((sum, segment) => sum + ctx.measureText(segment.text).width, 0)
    let cursorX = x + (width - totalWidth) / 2
    const lineY = layout.top + lineIndex * layout.lineHeight
    for (const segment of line) {
      ctx.lineWidth = strokeWidth
      ctx.strokeStyle = theme.titleStroke
      ctx.strokeText(segment.text, cursorX, lineY)
      ctx.fillStyle = segment.accent ? theme.accentColor : theme.titleColor
      ctx.fillText(segment.text, cursorX, lineY)
      cursorX += ctx.measureText(segment.text).width
    }
  })

  ctx.restore()
}

export function formatComicFilename(date = new Date(), pageNumber?: number): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const pagePart = pageNumber ? `-p${pad(pageNumber)}` : ''
  return `comic${pagePart}-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.png`
}
