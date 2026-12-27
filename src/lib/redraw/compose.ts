/** 双格合成与质检：浏览器 Canvas 2D 完成裁切、贴版、统一标题，并测边框与字高。 */

import {
  type PanelPosition,
  panelRect,
  REDRAW_CANVAS,
  REDRAW_COVER,
  REDRAW_EXPECTED_BORDER,
  REDRAW_PANEL,
  REDRAW_TITLE,
  wrapTitleLines,
} from './template.ts'

export interface BorderBox {
  x: number
  y: number
  width: number
  height: number
}

export interface BorderLinesMetric {
  rows: [number, number][]
  cols: [number, number][]
}

export interface BorderCheck extends BorderLinesMetric {
  ok: boolean
  issues: string[]
}

export interface TitleBandMetric {
  top: number
  bottom: number
  height: number
  width: number
  left: number
  right: number
}

export interface TitleCheck {
  position: PanelPosition
  lineCount: number
  expectedTop: number
  expectedHeight: number
  band: TitleBandMetric | null
  ok: boolean
  issues: string[]
}

export interface ComposeQa {
  width: number
  height: number
  border: BorderCheck
  titles: TitleCheck[]
  issues: string[]
}

export interface ComposeResult {
  dataUrl: string
  blob: Blob
  qa: ComposeQa
}

export interface CoverTitleCheck {
  lineCount: number
  expectedTop: number
  expectedHeight: number
  band: TitleBandMetric | null
  ok: boolean
  issues: string[]
}

export interface CoverQa {
  width: number
  height: number
  border: BorderCheck
  title: CoverTitleCheck
  subtitle: { present: boolean; band: TitleBandMetric | null; ok: boolean; issues: string[] }
  issues: string[]
}

export interface CoverComposeInput {
  parchmentSrc: string
  panelSrc: string
  title: string
  subtitle?: string
}

export interface CoverComposeResult {
  dataUrl: string
  blob: Blob
  qa: CoverQa
}

const DARK_THRESHOLD = 130
const LONG_LINE_RATIO = 0.55

function isDark(pixels: Uint8ClampedArray, offset: number, threshold: number): boolean {
  const red = pixels[offset] ?? 0
  const green = pixels[offset + 1] ?? 0
  const blue = pixels[offset + 2] ?? 0
  return (red + green + blue) / 3 < threshold
}

function clusterIndices(indices: number[], maxGap = 2): [number, number][] {
  const clusters: [number, number][] = []
  for (const value of indices) {
    const last = clusters[clusters.length - 1]
    if (!last || value > last[1] + maxGap) {
      clusters.push([value, value])
    } else {
      last[1] = value
    }
  }
  return clusters
}

/** 统计整行/整列暗像素，长线聚类就是边框（生成单格和成品都用它）。 */
export function measureBorderLines(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options: { threshold?: number; ratio?: number } = {},
): BorderLinesMetric {
  const threshold = options.threshold ?? DARK_THRESHOLD
  const ratio = options.ratio ?? LONG_LINE_RATIO
  const rowCounts = new Array<number>(height).fill(0)
  const colCounts = new Array<number>(width).fill(0)

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4
    for (let x = 0; x < width; x += 1) {
      if (isDark(pixels, rowOffset + x * 4, threshold)) {
        rowCounts[y] = (rowCounts[y] ?? 0) + 1
        colCounts[x] = (colCounts[x] ?? 0) + 1
      }
    }
  }

  const rowIndexes: number[] = []
  for (let y = 0; y < height; y += 1) {
    if ((rowCounts[y] ?? 0) > width * ratio) rowIndexes.push(y)
  }
  const colIndexes: number[] = []
  for (let x = 0; x < width; x += 1) {
    if ((colCounts[x] ?? 0) > height * ratio) colIndexes.push(x)
  }

  return { rows: clusterIndices(rowIndexes), cols: clusterIndices(colIndexes) }
}

/** 取最外侧的长线作为边框外缘；不够四条长线时返回 null。 */
export function detectBorderBox(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options: { threshold?: number; ratio?: number } = {},
): BorderBox | null {
  const { rows, cols } = measureBorderLines(pixels, width, height, options)
  const top = rows[0]
  const bottom = rows[rows.length - 1]
  const left = cols[0]
  const right = cols[cols.length - 1]
  if (!top || !bottom || !left || !right) return null
  const x = left[0]
  const y = top[0]
  const rightEdge = right[1]
  const bottomEdge = bottom[1]
  if (rightEdge <= x || bottomEdge <= y) return null
  return { x, y, width: rightEdge - x + 1, height: bottomEdge - y + 1 }
}

function hasEdge(clusters: [number, number][], expected: { start: number; end: number }, tolerance: number): boolean {
  return clusters.some(
    ([start, end]) => Math.abs(start - expected.start) <= tolerance && Math.abs(end - expected.end) <= tolerance,
  )
}

/** 成品边框 QA：四条边与两格分界线都要落在期望位置 ±3px 内。 */
export function qaBorderLines(metric: BorderLinesMetric): BorderCheck {
  const tolerance = REDRAW_EXPECTED_BORDER.tolerance
  const issues: string[] = []
  for (const [index, expected] of REDRAW_EXPECTED_BORDER.cols.entries()) {
    if (!hasEdge(metric.cols, expected, tolerance)) {
      issues.push(`第 ${index + 1} 条竖边框未对齐：期望 x=${expected.start}–${expected.end}`)
    }
  }
  for (const [index, expected] of REDRAW_EXPECTED_BORDER.rows.entries()) {
    if (!hasEdge(metric.rows, expected, tolerance)) {
      issues.push(`第 ${index + 1} 条横边框未对齐：期望 y=${expected.start}–${expected.end}`)
    }
  }
  return { ...metric, ok: issues.length === 0, issues }
}

/** 在指定矩形内按行统计暗像素，过滤纸张噪点后取字形外接框。 */
function measureDarkBand(
  pixels: Uint8ClampedArray,
  width: number,
  scanLeft: number,
  scanRight: number,
  scanTop: number,
  scanBottom: number,
  threshold: number,
): TitleBandMetric | null {
  const rowCounts = new Map<number, number>()
  let minX = scanRight
  let maxX = scanLeft

  for (let y = scanTop; y < scanBottom; y += 1) {
    let count = 0
    let rowMin = scanRight
    let rowMax = scanLeft
    for (let x = scanLeft; x < scanRight; x += 1) {
      if (isDark(pixels, (y * width + x) * 4, threshold)) {
        count += 1
        if (x < rowMin) rowMin = x
        if (x > rowMax) rowMax = x
      }
    }
    if (count >= 3) {
      rowCounts.set(y, count)
      if (rowMin < minX) minX = rowMin
      if (rowMax > maxX) maxX = rowMax
    }
  }

  if (rowCounts.size === 0) return null
  const ys = Array.from(rowCounts.keys())
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)
  return {
    top,
    bottom,
    height: bottom - top + 1,
    width: maxX - minX + 1,
    left: minX,
    right: maxX,
  }
}

/** 标题区域像素范围：按行统计暗像素，过滤纸张噪点后取字形外接框。 */
export function measureTitleBand(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  position: PanelPosition,
  lineCount: number,
  options: { threshold?: number } = {},
): TitleBandMetric | null {
  const rect = panelRect(position)
  const threshold = options.threshold ?? DARK_THRESHOLD
  const expectedHeight = REDRAW_TITLE.glyphHeight + Math.max(0, lineCount - 1) * REDRAW_TITLE.lineHeight
  const scanTop = Math.max(0, rect.y + REDRAW_TITLE.topOffset - 8)
  const scanBottom = Math.min(height, rect.y + REDRAW_TITLE.topOffset + expectedHeight + 12)
  const scanLeft = Math.max(0, rect.x + 40)
  const scanRight = Math.min(width, rect.x + rect.width - 40)
  return measureDarkBand(pixels, width, scanLeft, scanRight, scanTop, scanBottom, threshold)
}

export function qaTitleBand(band: TitleBandMetric | null, position: PanelPosition, lineCount: number): TitleCheck {
  const rect = panelRect(position)
  const expectedTop = rect.y + REDRAW_TITLE.topOffset
  const expectedHeight = REDRAW_TITLE.glyphHeight + Math.max(0, lineCount - 1) * REDRAW_TITLE.lineHeight
  const issues: string[] = []
  if (!band) {
    issues.push('标题区域没有检测到文字')
  } else {
    if (Math.abs(band.top - expectedTop) > 5) {
      issues.push(`标题顶端偏离：期望 y=${expectedTop}，实际 y=${band.top}`)
    }
    if (Math.abs(band.height - expectedHeight) > 8) {
      issues.push(`标题字高偏离：期望约 ${expectedHeight}px，实际 ${band.height}px`)
    }
  }
  return { position, lineCount, expectedTop, expectedHeight, band, ok: issues.length === 0, issues }
}

export function evaluateComposeQa(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  lineCounts: { top: number; bottom: number },
  titlePixels: Uint8ClampedArray = pixels,
): ComposeQa {
  const sizeIssues: string[] = []
  if (width !== REDRAW_CANVAS.width || height !== REDRAW_CANVAS.height) {
    sizeIssues.push(`画布尺寸不符：${width}×${height}，期望 ${REDRAW_CANVAS.width}×${REDRAW_CANVAS.height}`)
  }
  const border = qaBorderLines(measureBorderLines(pixels, width, height))
  const titles = [
    qaTitleBand(measureTitleBand(titlePixels, width, height, 'top', lineCounts.top), 'top', lineCounts.top),
    qaTitleBand(measureTitleBand(titlePixels, width, height, 'bottom', lineCounts.bottom), 'bottom', lineCounts.bottom),
  ]
  const issues = [...sizeIssues, ...border.issues, ...titles.flatMap((item) => item.issues)]
  return { width, height, border, titles, issues }
}

/** 封面边框 QA：使用封面单格（1025×1367）的期望边框。 */
export function qaCoverBorderLines(metric: BorderLinesMetric): BorderCheck {
  const tolerance = REDRAW_COVER.expectedBorder.tolerance
  const issues: string[] = []
  for (const [index, expected] of REDRAW_COVER.expectedBorder.cols.entries()) {
    if (!hasEdge(metric.cols, expected, tolerance)) {
      issues.push(`封面第 ${index + 1} 条竖边框未对齐：期望 x=${expected.start}–${expected.end}`)
    }
  }
  for (const [index, expected] of REDRAW_COVER.expectedBorder.rows.entries()) {
    if (!hasEdge(metric.rows, expected, tolerance)) {
      issues.push(`封面第 ${index + 1} 条横边框未对齐：期望 y=${expected.start}–${expected.end}`)
    }
  }
  return { ...metric, ok: issues.length === 0, issues }
}

export function measureCoverTitleBand(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  lineCount: number,
  options: { threshold?: number } = {},
): TitleBandMetric | null {
  const rect = REDRAW_COVER.panel
  const style = REDRAW_COVER.title
  const threshold = options.threshold ?? DARK_THRESHOLD
  const expectedHeight = style.glyphHeight + Math.max(0, lineCount - 1) * style.lineHeight
  const scanTop = Math.max(0, rect.y + style.topOffset - 8)
  const scanBottom = Math.min(height, rect.y + style.topOffset + expectedHeight + 12)
  const scanLeft = Math.max(0, rect.x + 40)
  const scanRight = Math.min(width, rect.x + rect.width - 40)
  return measureDarkBand(pixels, width, scanLeft, scanRight, scanTop, scanBottom, threshold)
}

export function qaCoverTitleBand(band: TitleBandMetric | null, lineCount: number): CoverTitleCheck {
  const style = REDRAW_COVER.title
  const expectedTop = REDRAW_COVER.panel.y + style.topOffset
  const expectedHeight = style.glyphHeight + Math.max(0, lineCount - 1) * style.lineHeight
  const issues: string[] = []
  if (!band) {
    issues.push('封面标题区域没有检测到文字')
  } else {
    if (Math.abs(band.top - expectedTop) > 6) {
      issues.push(`封面标题顶端偏离：期望 y=${expectedTop}，实际 y=${band.top}`)
    }
    if (Math.abs(band.height - expectedHeight) > 10) {
      issues.push(`封面标题字高偏离：期望约 ${expectedHeight}px，实际 ${band.height}px`)
    }
  }
  return { lineCount, expectedTop, expectedHeight, band, ok: issues.length === 0, issues }
}

export function evaluateCoverQa(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  lineCount: number,
  titlePixels: Uint8ClampedArray = pixels,
): CoverQa {
  const issues: string[] = []
  if (width !== REDRAW_CANVAS.width || height !== REDRAW_CANVAS.height) {
    issues.push(`画布尺寸不符：${width}×${height}，期望 ${REDRAW_CANVAS.width}×${REDRAW_CANVAS.height}`)
  }
  const border = qaCoverBorderLines(measureBorderLines(pixels, width, height))
  const title = qaCoverTitleBand(measureCoverTitleBand(titlePixels, width, height, lineCount), lineCount)
  const subtitle = { present: false, band: null as TitleBandMetric | null, ok: true, issues: [] as string[] }
  const allIssues = [...issues, ...border.issues, ...title.issues, ...subtitle.issues]
  return { width, height, border, title, subtitle, issues: allIssues }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片加载失败'))
    image.src = src
  })
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('画布导出失败'))
      },
      type,
      quality,
    )
  })
}

function getCanvasPixels(canvas: HTMLCanvasElement): Uint8ClampedArray {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D')
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data
}

function setTitleFont(ctx: CanvasRenderingContext2D) {
  ctx.font = `${REDRAW_TITLE.fontWeight} ${REDRAW_TITLE.fontSize}px ${REDRAW_TITLE.fontFamily}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = REDRAW_TITLE.color
}

async function ensureTitleFont(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return
  try {
    await document.fonts.load(`${REDRAW_TITLE.fontWeight} ${REDRAW_TITLE.fontSize}px "Songti SC"`)
  } catch {
    // 字体加载失败时走 CSS 回退字体
  }
}

function drawTitleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  position: PanelPosition,
): { lines: string[]; lineCount: number } {
  const rect = panelRect(position)
  setTitleFont(ctx)
  const measure = (value: string) => ctx.measureText(value).width
  const lines = wrapTitleLines(text, measure)
  const centerX = rect.x + rect.width / 2
  for (const [index, line] of lines.entries()) {
    const metrics = ctx.measureText(line)
    const ascent = metrics.actualBoundingBoxAscent || REDRAW_TITLE.fontSize * 0.88
    const baseline = rect.y + REDRAW_TITLE.topOffset + index * REDRAW_TITLE.lineHeight + ascent
    ctx.fillText(line, centerX, baseline)
  }
  return { lines, lineCount: Math.max(1, lines.length) }
}

function drawPanel(ctx: CanvasRenderingContext2D, image: HTMLImageElement, position: PanelPosition): string | null {
  const rect = panelRect(position)
  const naturalWidth = image.naturalWidth || image.width
  const naturalHeight = image.naturalHeight || image.height
  if (!naturalWidth || !naturalHeight) return '单格图片为空'

  const sourceCanvas = createCanvas(naturalWidth, naturalHeight)
  const sourceCtx = sourceCanvas.getContext('2d')
  if (!sourceCtx) return '浏览器不支持 Canvas 2D'
  sourceCtx.drawImage(image, 0, 0)
  const box = detectBorderBox(getCanvasPixels(sourceCanvas), naturalWidth, naturalHeight)
  let issue: string | null = null
  if (box) {
    ctx.drawImage(image, box.x, box.y, box.width, box.height, rect.x, rect.y, rect.width, rect.height)
  } else {
    issue = `${position === 'top' ? '上格' : '下格'}未检测到边框，使用整图缩放`
    ctx.drawImage(image, 0, 0, naturalWidth, naturalHeight, rect.x, rect.y, rect.width, rect.height)
  }
  return issue
}

export interface ComposeRedrawInput {
  parchmentSrc: string
  topPanelSrc: string
  bottomPanelSrc: string
  topTitle: string
  bottomTitle: string
}

/** 合成一张 1080×1408 双格成图，并返回自动 QA 结果。 */
export async function composeRedrawImage(input: ComposeRedrawInput): Promise<ComposeResult> {
  await ensureTitleFont()
  const [parchment, topPanel, bottomPanel] = await Promise.all([
    loadImage(input.parchmentSrc),
    loadImage(input.topPanelSrc),
    loadImage(input.bottomPanelSrc),
  ])

  const canvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D')

  ctx.drawImage(parchment, 0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)

  const panelIssues: string[] = []
  const topIssue = drawPanel(ctx, topPanel, 'top')
  if (topIssue) panelIssues.push(topIssue)
  const bottomIssue = drawPanel(ctx, bottomPanel, 'bottom')
  if (bottomIssue) panelIssues.push(bottomIssue)

  const topTitle = drawTitleLines(ctx, input.topTitle, 'top')
  const bottomTitle = drawTitleLines(ctx, input.bottomTitle, 'bottom')

  // 标题单独画在空白画布上再量，避免插画靠近标题时把墨线算进字高
  const titleCanvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const titleCtx = titleCanvas.getContext('2d')
  if (!titleCtx) throw new Error('浏览器不支持 Canvas 2D')
  titleCtx.fillStyle = '#ffffff'
  titleCtx.fillRect(0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  drawTitleLines(titleCtx, input.topTitle, 'top')
  drawTitleLines(titleCtx, input.bottomTitle, 'bottom')
  const titlePixels = getCanvasPixels(titleCanvas)

  const pixels = getCanvasPixels(canvas)
  const qa = evaluateComposeQa(
    pixels,
    REDRAW_CANVAS.width,
    REDRAW_CANVAS.height,
    {
      top: topTitle.lineCount,
      bottom: bottomTitle.lineCount,
    },
    titlePixels,
  )
  if (panelIssues.length > 0) qa.issues.push(...panelIssues)

  const [dataUrl, blob] = await Promise.all([
    Promise.resolve(canvas.toDataURL('image/png')),
    canvasToBlob(canvas, 'image/png'),
  ])
  return { dataUrl, blob, qa }
}

function drawCoverTitleLines(ctx: CanvasRenderingContext2D, text: string): { lines: string[]; lineCount: number } {
  const rect = REDRAW_COVER.panel
  const style = REDRAW_COVER.title
  ctx.font = `${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = style.color
  const measure = (value: string) => ctx.measureText(value).width
  const lines = wrapTitleLines(text, measure, style.maxWidth)
  const centerX = rect.x + rect.width / 2
  for (const [index, line] of lines.entries()) {
    const metrics = ctx.measureText(line)
    const ascent = metrics.actualBoundingBoxAscent || style.fontSize * 0.88
    const baseline = rect.y + style.topOffset + index * style.lineHeight + ascent
    ctx.fillText(line, centerX, baseline)
  }
  return { lines, lineCount: Math.max(1, lines.length) }
}

function drawCoverSubtitleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  titleLineCount: number,
): { lines: string[]; lineCount: number } {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return { lines: [], lineCount: 0 }
  const rect = REDRAW_COVER.panel
  const title = REDRAW_COVER.title
  const style = REDRAW_COVER.subtitle
  ctx.font = `${style.fontWeight} ${style.fontSize}px ${title.fontFamily}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = style.color
  const measure = (value: string) => ctx.measureText(value).width
  const lines = wrapTitleLines(normalized, measure, style.maxWidth)
  const centerX = rect.x + rect.width / 2
  const subtitleTop =
    rect.y + title.topOffset + Math.max(0, titleLineCount - 1) * title.lineHeight + title.glyphHeight + style.gap
  for (const [index, line] of lines.entries()) {
    const metrics = ctx.measureText(line)
    const ascent = metrics.actualBoundingBoxAscent || style.fontSize * 0.88
    ctx.fillText(line, centerX, subtitleTop + index * style.lineHeight + ascent)
  }
  return { lines, lineCount: lines.length }
}

/** 额外封面：1080×1408 单格版式，88px 大标题 + 42px 副标题 + 角色主视觉。 */
export async function composeRedrawCover(input: CoverComposeInput): Promise<CoverComposeResult> {
  await ensureTitleFont()
  const [parchment, panel] = await Promise.all([loadImage(input.parchmentSrc), loadImage(input.panelSrc)])
  const canvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D')
  ctx.drawImage(parchment, 0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)

  const rect = REDRAW_COVER.panel
  const naturalWidth = panel.naturalWidth || panel.width
  const naturalHeight = panel.naturalHeight || panel.height
  const panelIssues: string[] = []
  let panelDrawn = false
  if (naturalWidth && naturalHeight) {
    const sourceCanvas = createCanvas(naturalWidth, naturalHeight)
    const sourceCtx = sourceCanvas.getContext('2d')
    if (sourceCtx) {
      sourceCtx.drawImage(panel, 0, 0)
      const box = detectBorderBox(getCanvasPixels(sourceCanvas), naturalWidth, naturalHeight)
      if (box) {
        ctx.drawImage(panel, box.x, box.y, box.width, box.height, rect.x, rect.y, rect.width, rect.height)
        panelDrawn = true
      } else {
        panelIssues.push('封面未检测到边框，使用整图缩放')
      }
    }
  }
  if (!panelDrawn) {
    ctx.drawImage(panel, 0, 0, naturalWidth, naturalHeight, rect.x, rect.y, rect.width, rect.height)
  }

  const title = drawCoverTitleLines(ctx, input.title)
  const subtitle = drawCoverSubtitleLines(ctx, input.subtitle ?? '', title.lineCount)

  const titleCanvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const titleCtx = titleCanvas.getContext('2d')
  if (!titleCtx) throw new Error('浏览器不支持 Canvas 2D')
  titleCtx.fillStyle = '#ffffff'
  titleCtx.fillRect(0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  drawCoverTitleLines(titleCtx, input.title)
  const titlePixels = getCanvasPixels(titleCanvas)

  const qa = evaluateCoverQa(
    getCanvasPixels(canvas),
    REDRAW_CANVAS.width,
    REDRAW_CANVAS.height,
    title.lineCount,
    titlePixels,
  )
  qa.subtitle = { present: subtitle.lineCount > 0, band: null, ok: true, issues: [] }
  if (panelIssues.length > 0) qa.issues.push(...panelIssues)

  const [dataUrl, blob] = await Promise.all([
    Promise.resolve(canvas.toDataURL('image/png')),
    canvasToBlob(canvas, 'image/png'),
  ])
  return { dataUrl, blob, qa }
}

const CONTACT_CELL = { width: 540, height: 704, gap: 10 } as const

/** 两张并排的预览拼图；多张时按两列向下排。 */
export async function buildContactSheet(images: string[]): Promise<{ blob: Blob; dataUrl: string }> {
  const count = images.length
  if (count === 0) throw new Error('没有可拼接的成图')
  const rows = Math.ceil(count / 2)
  const width = CONTACT_CELL.width * 2 + CONTACT_CELL.gap * 3
  const height = rows * CONTACT_CELL.height + (rows + 1) * CONTACT_CELL.gap
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D')
  ctx.fillStyle = '#f2e8d5'
  ctx.fillRect(0, 0, width, height)

  const loaded = await Promise.all(images.map((src) => loadImage(src)))
  for (const [index, image] of loaded.entries()) {
    const col = index % 2
    const row = Math.floor(index / 2)
    const x = CONTACT_CELL.gap + col * (CONTACT_CELL.width + CONTACT_CELL.gap)
    const y = CONTACT_CELL.gap + row * (CONTACT_CELL.height + CONTACT_CELL.gap)
    ctx.drawImage(image, x, y, CONTACT_CELL.width, CONTACT_CELL.height)
  }

  const [dataUrl, blob] = await Promise.all([
    Promise.resolve(canvas.toDataURL('image/jpeg', 0.86)),
    canvasToBlob(canvas, 'image/jpeg', 0.86),
  ])
  return { blob, dataUrl }
}

/** 面板尺寸常量再导出，方便调用方校验。 */
export const REDRAW_COMPOSE_SIZES = {
  canvas: REDRAW_CANVAS,
  panel: REDRAW_PANEL,
  panelRect,
} as const
