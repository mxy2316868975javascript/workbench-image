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

function wrapTitleLines(ctx: CanvasRenderingContext2D, lines: TitleLine[], maxWidth: number): TitleLine[] {
  const wrapped: TitleLine[] = []
  for (const line of lines) {
    let current: TitleSegment[] = []
    let width = 0
    for (const segment of line) {
      for (const char of Array.from(segment.text)) {
        const charWidth = ctx.measureText(char).width
        if (current.length > 0 && width + charWidth > maxWidth) {
          wrapped.push(current)
          current = []
          width = 0
        }
        current.push({ text: char, accent: segment.accent })
        width += charWidth
      }
    }
    if (current.length > 0) wrapped.push(current)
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

  const bandHeight = 430
  ctx.save()
  ctx.fillStyle = 'rgba(250, 246, 236, 0.93)'
  ctx.fillRect(0, 0, PAGE_WIDTH, bandHeight)
  drawTitle(ctx, 60, 40, PAGE_WIDTH - 120, 340, title, fontFamily, palette)
  ctx.restore()

  ctx.save()
  roundRectPath(ctx, 14, 14, PAGE_WIDTH - 28, PAGE_HEIGHT - 28, 26)
  ctx.lineWidth = OUTER_BORDER
  ctx.strokeStyle = palette.outerBorder
  ctx.stroke()
  ctx.restore()
}

export function formatComicFilename(date = new Date(), pageNumber?: number): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const pagePart = pageNumber ? `-p${pad(pageNumber)}` : ''
  return `comic${pagePart}-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.png`
}
