import { type ComicPageDraft, parseTitle } from '@/lib/comic'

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
): void {
  ctx.save()
  ctx.strokeStyle = DASH
  ctx.lineWidth = 3
  ctx.setLineDash([18, 14])
  roundRectPath(ctx, x + 32, y + 32, width - 64, height - 64, 20)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = MUTED
  ctx.font = `36px ${UI_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`第 ${index} 格待生成`, x + width / 2, y + height / 2)
  ctx.restore()
}

function drawTitle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  fontFamily: string,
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

  const lineHeight = Math.round(fontSize * 1.14)
  const top = y + 54
  ctx.save()
  ctx.font = `${fontSize}px ${font}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'

  lines.forEach((line, lineIndex) => {
    const totalWidth = line.reduce((sum, segment) => sum + ctx.measureText(segment.text).width, 0)
    let cursorX = x + (width - totalWidth) / 2
    const lineY = top + lineIndex * lineHeight
    // 标题超出面板时由外层 clip 裁掉，避免盖到下一格
    if (lineY + lineHeight > y + height) return

    for (const segment of line) {
      ctx.lineWidth = 10
      ctx.strokeStyle = CREAM
      ctx.strokeText(segment.text, cursorX, lineY)
      ctx.fillStyle = segment.accent ? ACCENT : INK
      ctx.fillText(segment.text, cursorX, lineY)
      cursorX += ctx.measureText(segment.text).width
    }
  })

  ctx.restore()
}

function drawPanel(ctx: CanvasRenderingContext2D, panel: PanelBox, fontFamily: string): void {
  ctx.save()
  roundRectPath(ctx, panel.x, panel.y, panel.width, panel.height, RADIUS)
  ctx.clip()
  ctx.fillStyle = PLACEHOLDER_BG
  ctx.fillRect(panel.x, panel.y, panel.width, panel.height)
  if (panel.image) {
    drawCover(ctx, panel.image, panel.x, panel.y, panel.width, panel.height)
  } else {
    drawPlaceholder(ctx, panel.x, panel.y, panel.width, panel.height, panel.index)
  }
  ctx.restore()

  ctx.save()
  roundRectPath(ctx, panel.x, panel.y, panel.width, panel.height, RADIUS)
  ctx.lineWidth = BORDER_WIDTH
  ctx.strokeStyle = INK
  ctx.stroke()
  ctx.restore()

  ctx.save()
  roundRectPath(ctx, panel.x, panel.y, panel.width, panel.height, RADIUS)
  ctx.clip()
  drawTitle(ctx, panel.x, panel.y, panel.width, panel.height, panel.title, fontFamily)
  ctx.restore()
}

/** 预览和导出共用：同一套坐标、字体和裁切，避免 CSS 预览与 PNG 不一致。 */
export function renderComicPage(
  canvas: HTMLCanvasElement,
  page: ComicPageDraft,
  images: ComicRenderImages,
  fontFamily: string,
): void {
  canvas.width = PAGE_WIDTH
  canvas.height = PAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = CREAM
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
  )

  ctx.save()
  roundRectPath(ctx, 14, 14, PAGE_WIDTH - 28, PAGE_HEIGHT - 28, 26)
  ctx.lineWidth = OUTER_BORDER
  ctx.strokeStyle = INK
  ctx.stroke()
  ctx.restore()
}

export function formatComicFilename(date = new Date(), pageNumber?: number): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const pagePart = pageNumber ? `-p${pad(pageNumber)}` : ''
  return `comic${pagePart}-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.png`
}
