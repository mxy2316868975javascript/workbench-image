/** Canvas 渲染：拼豆效果、对比底图、可打印图纸、作品缩略图。 */
import { hexToRgb, type Rgb, readableInk } from './color.ts'
import { computePatternLayout, PATTERN_SCREEN_CELL } from './patternLayout.ts'
import type { PerlerResult } from './types.ts'

const FONT_STACK = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'

function mix(rgb: Rgb, target: Rgb, amount: number): Rgb {
  return {
    r: Math.round(rgb.r + (target.r - rgb.r) * amount),
    g: Math.round(rgb.g + (target.g - rgb.g) * amount),
    b: Math.round(rgb.b + (target.b - rgb.b) * amount),
  }
}

function rgbCss(rgb: Rgb): string {
  return `rgb(${rgb.r} ${rgb.g} ${rgb.b})`
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  return canvas
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  context.beginPath()
  context.moveTo(x + r, y)
  context.lineTo(x + width - r, y)
  context.quadraticCurveTo(x + width, y, x + width, y + r)
  context.lineTo(x + width, y + height - r)
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  context.lineTo(x + r, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - r)
  context.lineTo(x, y + r)
  context.quadraticCurveTo(x, y, x + r, y)
  context.closePath()
}

export interface BeadDrawOptions {
  holes: boolean
}

/** 在已有画布上按方格画圆豆；sizePx 是整张图的显示边长。 */
export function drawBeadGrid(
  context: CanvasRenderingContext2D,
  result: PerlerResult,
  sizePx: number,
  options: BeadDrawOptions,
): void {
  const grid = result.grid
  const cell = sizePx / grid
  const gap = cell >= 6 ? Math.max(0.5, cell * 0.04) : 0
  const radius = Math.max(1, cell * 0.28)
  const holeRadius = Math.max(0.7, cell * 0.11)
  const showTexture = cell >= 7

  for (let y = 0; y < grid; y += 1) {
    for (let x = 0; x < grid; x += 1) {
      const color = result.palette[result.cells[y * grid + x] ?? 0]
      if (!color) continue
      const rgb = hexToRgb(color.hex)
      const x0 = x * cell + gap
      const y0 = y * cell + gap
      const width = cell - gap * 2
      const height = cell - gap * 2

      if (!showTexture) {
        context.fillStyle = color.hex
        context.fillRect(x0, y0, width, height)
        continue
      }

      roundedRect(context, x0, y0, width, height, radius)
      context.fillStyle = color.hex
      context.fill()

      const inset = Math.max(1, cell * 0.14)
      roundedRect(context, x0 + inset, y0 + inset, width - inset * 2, height - inset * 2, radius * 0.7)
      context.fillStyle = rgbCss(mix(rgb, { r: 255, g: 255, b: 255 }, 0.14))
      context.fill()

      if (options.holes && cell >= 5) {
        context.beginPath()
        context.arc(x * cell + cell / 2, y * cell + cell / 2, holeRadius, 0, Math.PI * 2)
        context.fillStyle = rgbCss(mix(rgb, { r: 0, g: 0, b: 0 }, 0.38))
        context.fill()
      }
    }
  }
}

export interface BeadPreviewOptions {
  cell?: number
  holes?: boolean
  background?: string
}

/** 生成拼豆效果图；cell 不传时按 2048px 上限自动计算。 */
export function renderBeadPreview(result: PerlerResult, options: BeadPreviewOptions = {}): HTMLCanvasElement {
  const cell = options.cell ?? Math.max(4, Math.min(40, Math.floor(2048 / result.grid)))
  const size = result.grid * cell
  const canvas = createCanvas(size, size)
  const context = canvas.getContext('2d')
  if (!context) return canvas
  context.fillStyle = options.background ?? '#f4f1e8'
  context.fillRect(0, 0, size, size)
  drawBeadGrid(context, result, size, { holes: options.holes ?? true })
  return canvas
}

/** 对比页左半边：按同一块居中正方形裁切画原图。 */
export function drawSourceCover(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  x: number,
  y: number,
  width: number,
  height: number,
  cropScale = 1,
): void {
  const side = Math.min(sourceWidth, sourceHeight) * Math.min(1, Math.max(0.05, cropScale))
  const sx = (sourceWidth - side) / 2
  const sy = (sourceHeight - side) / 2
  context.drawImage(source, sx, sy, side, side, x, y, width, height)
}

export interface PatternRenderOptions {
  cell?: number
  showCoords?: boolean
  showLegend?: boolean
  showCellCodes?: boolean
  scale?: number
}

/** 施工图纸：坐标、10 格粗线、图例、可选格内色号。 */
export function renderPatternSheet(result: PerlerResult, options: PatternRenderOptions = {}): HTMLCanvasElement {
  const cell = options.cell ?? PATTERN_SCREEN_CELL
  const showCoords = options.showCoords ?? true
  const showLegend = options.showLegend ?? true
  const showCellCodes = options.showCellCodes ?? false
  const scale = Math.max(1, options.scale ?? 1)
  const layout = computePatternLayout({ grid: result.grid, cell, usedCount: result.used.length, showLegend })

  const canvas = createCanvas(layout.width * scale, layout.height * scale)
  const context = canvas.getContext('2d')
  if (!context) return canvas
  context.scale(scale, scale)
  context.imageSmoothingEnabled = false

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, layout.width, layout.height)

  context.fillStyle = '#1b1b1b'
  context.font = `600 24px ${FONT_STACK}`
  context.textBaseline = 'alphabetic'
  context.fillText(
    `拼豆图纸 · ${result.grid} × ${result.grid} · 共 ${result.total} 颗`,
    layout.margin,
    layout.margin + 16,
  )
  context.fillStyle = '#6b6b6b'
  context.font = `13px ${FONT_STACK}`
  context.fillText(
    `每格 = 1 颗豆 · 每 10 格粗线 · 成品约 ${result.sizeCm} cm · ${result.used.length} 色`,
    layout.margin,
    layout.margin + 42,
  )

  const { gridLeft, gridTop, gridPx } = layout
  for (let y = 0; y < result.grid; y += 1) {
    for (let x = 0; x < result.grid; x += 1) {
      const color = result.palette[result.cells[y * result.grid + x] ?? 0]
      if (!color) continue
      context.fillStyle = color.hex
      context.fillRect(gridLeft + x * cell, gridTop + y * cell, cell, cell)
    }
  }

  for (let index = 0; index <= result.grid; index += 1) {
    const major = index % 10 === 0
    const minor = index % 5 === 0
    context.strokeStyle = major ? '#2c2c2c' : minor ? '#8a8a8a' : '#dedede'
    context.lineWidth = major ? 1.6 : minor ? 1 : 0.6
    context.beginPath()
    context.moveTo(gridLeft + index * cell, gridTop)
    context.lineTo(gridLeft + index * cell, gridTop + gridPx)
    context.moveTo(gridLeft, gridTop + index * cell)
    context.lineTo(gridLeft + gridPx, gridTop + index * cell)
    context.stroke()
  }

  if (showCoords && cell >= 8) {
    context.fillStyle = '#6b6b6b'
    context.font = `11px ${FONT_STACK}`
    context.textBaseline = 'middle'
    for (let index = 1; index <= result.grid; index += 1) {
      if (index % 5 !== 0) continue
      const centerX = gridLeft + (index - 0.5) * cell
      const centerY = gridTop + (index - 0.5) * cell
      context.textAlign = 'center'
      context.fillText(String(index), centerX, gridTop - 12)
      context.fillText(String(index), centerX, gridTop + gridPx + 12)
      context.textAlign = 'right'
      context.fillText(String(index), gridLeft - 8, centerY)
      context.textAlign = 'left'
      context.fillText(String(index), gridLeft + gridPx + 8, centerY)
    }
    context.textAlign = 'left'
  }

  if (showCellCodes && cell >= 14) {
    context.font = `${Math.round(cell * 0.38)}px ${FONT_STACK}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    for (let y = 0; y < result.grid; y += 1) {
      for (let x = 0; x < result.grid; x += 1) {
        const color = result.palette[result.cells[y * result.grid + x] ?? 0]
        if (!color) continue
        context.fillStyle = readableInk(color.hex)
        context.fillText(color.code.replace(/^P/, ''), gridLeft + (x + 0.5) * cell, gridTop + (y + 0.5) * cell + 0.5)
      }
    }
    context.textAlign = 'left'
    context.textBaseline = 'alphabetic'
  }

  if (showLegend) {
    const top = layout.legendTop
    context.fillStyle = '#1b1b1b'
    context.font = `600 15px ${FONT_STACK}`
    context.fillText(`色号对照 · 共 ${result.used.length} 色`, layout.margin, top + 18)
    context.strokeStyle = '#2c2c2c'
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(layout.margin, top + 28)
    context.lineTo(gridLeft + gridPx, top + 28)
    context.stroke()

    const columnWidth = gridPx / layout.legendColumns
    result.used.forEach((color, index) => {
      const column = index % layout.legendColumns
      const row = Math.floor(index / layout.legendColumns)
      const x = gridLeft + column * columnWidth
      const y = top + 42 + row * layout.legendRowHeight
      context.fillStyle = color.hex
      context.fillRect(x, y, 18, 18)
      context.strokeStyle = '#8a8a8a'
      context.lineWidth = 0.7
      context.strokeRect(x, y, 18, 18)

      context.fillStyle = '#1b1b1b'
      context.font = `600 12px ${FONT_STACK}`
      context.fillText(`${color.code} ${color.name}`, x + 26, y + 9)
      context.fillStyle = '#6b6b6b'
      context.font = `11px ${FONT_STACK}`
      context.fillText(`${color.hex} · ${color.count} 颗`, x + 26, y + 23)
    })
  }

  return canvas
}

/** 作品库缩略图：小尺寸时省略豆孔和描边，避免糊成一片。 */
export function renderThumbnail(result: PerlerResult, size = 320): string {
  const cell = Math.max(2, Math.floor(size / result.grid))
  const canvas = renderBeadPreview(result, {
    cell,
    holes: false,
    background: '#12151b',
  })
  try {
    return canvas.toDataURL('image/webp', 0.8)
  } catch {
    return canvas.toDataURL('image/png')
  }
}
