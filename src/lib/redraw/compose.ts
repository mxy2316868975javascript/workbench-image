/** 双格合成与质检：浏览器 Canvas 2D 完成裁切、贴版、统一标题，并测边框与字高。 */

import {
  normalizeTitleText,
  type PanelPosition,
  panelRect,
  REDRAW_ASSETS,
  REDRAW_CANVAS,
  REDRAW_COVER,
  REDRAW_EXPECTED_BORDER,
  REDRAW_PANEL,
  REDRAW_TITLE,
  REDRAW_TITLE_FONT_ALIAS,
  REDRAW_TITLE_FONT_WEIGHT,
  REDRAW_TITLE_SAFETY,
  type Rect,
  wrapBalancedTitleLines,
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
  /** 实际使用的标题顶端偏移；旧 QA 对象可缺省 */
  topOffset?: number
  /** 检测到的插画起始行（canvas y）；未检测到时为 null */
  contentTop?: number | null
  /** 面板顶部到插画起始行的可用高度（px）；未检测到时为 null */
  headerHeight?: number | null
  /** 标题底线到插画起始线的间距（px）；未检测到时为 null */
  clearance?: number | null
}

export interface PanelLayoutCheck {
  position: PanelPosition
  artTop: number
  artScale: number
  artLeft: number
  artWidth: number
  artBottom: number
  fit: 'fill' | 'contain'
  aspectMismatch: number
  confidence: 'high' | 'low'
  issues: string[]
}

export interface ComposeQa {
  width: number
  height: number
  border: BorderCheck
  titles: TitleCheck[]
  panels?: PanelLayoutCheck[]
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
  topOffset?: number
  contentTop?: number | null
  headerHeight?: number | null
  clearance?: number | null
}

export interface CoverQa {
  width: number
  height: number
  border: BorderCheck
  title: CoverTitleCheck
  layout?: PanelLayoutCheck
  issues: string[]
}

export interface CoverComposeInput {
  parchmentSrc: string
  panelSrc: string
  title: string
}

export interface CoverComposeResult {
  dataUrl: string
  blob: Blob
  qa: CoverQa
}

const DARK_THRESHOLD = 130
const LONG_LINE_RATIO = 0.55

function isDark(pixels: Uint8ClampedArray, offset: number, threshold: number): boolean {
  const alpha = pixels[offset + 3] ?? 255
  if (alpha < 128) return false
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
  if (width <= 0 || height <= 0) return null
  const { rows, cols } = measureBorderLines(pixels, width, height, options)
  if (rows.length < 2 || cols.length < 2) return null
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
  const boxWidth = rightEdge - x + 1
  const boxHeight = bottomEdge - y + 1
  // 边框应包住画面主体并靠近图像四边；内部桌面/窗框等长线不能当外框。
  if (boxWidth < width * 0.72 || boxHeight < height * 0.72) return null
  if (x > width * 0.12 || y > height * 0.12) return null
  if (rightEdge < width * 0.88 || bottomEdge < height * 0.88) return null
  return { x, y, width: boxWidth, height: boxHeight }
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

export interface IllustrationTopOptions {
  minColorDiff?: number
  minDarkRatio?: number
  minEdgeRatio?: number
  minSpread?: number
  sustainRows?: number
  /** 由外部提供的背景参考色；避免顶部被插画占满时把插画错当空白参考色。 */
  referenceRgb?: [number, number, number]
  insetX?: number
  insetTop?: number
  scanDepthRatio?: number
  /** 至少需要多少行命中才认为存在插画内容，防止细小装饰线被当成整幅插画。 */
  minContentRows?: number
}

export interface IllustrationRegion {
  /** 插画起始行（canvas 绝对 y） */
  top: number
  confidence: 'high' | 'low'
  contentRows: number
  usedFrameLine: boolean
  paperNoise: number
}

interface RowFeature {
  sampleCount: number
  deviationRatio: number
  softDeviationRatio: number
  darkRatio: number
  edgeRatio: number
  variationRatio: number
  spread: number
}

function channelDiff(red: number, green: number, blue: number, ref: [number, number, number]): number {
  return (Math.abs(red - ref[0]) + Math.abs(green - ref[1]) + Math.abs(blue - ref[2])) / 3
}

/**
 * 定位单格内插画区域起点及置信度。
 * 以纯净纸张为基准，优先捕捉横贯画面的内框顶线，再寻找第一个持续偏离纸色的行；
 * 对浅色玻璃/天空/墙面使用行的颜色偏离覆盖率，不再要求必须先出现深色主体。
 */
export function detectIllustrationRegion(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  rect: Rect,
  options: IllustrationTopOptions = {},
): IllustrationRegion | null {
  const insetX = options.insetX ?? Math.max(24, Math.round(rect.width * 0.05))
  const insetTop = options.insetTop ?? Math.max(16, Math.round(rect.height * 0.04))
  const left = Math.max(0, Math.round(rect.x + insetX))
  const right = Math.min(width, Math.round(rect.x + rect.width - insetX))
  const top = Math.max(0, Math.round(rect.y + insetTop))
  const depthRatio = options.scanDepthRatio ?? 0.6
  const bottom = Math.min(
    height,
    Math.round(rect.y + rect.height - insetTop),
    Math.round(rect.y + Math.max(insetTop * 3, rect.height * depthRatio)),
  )
  if (right - left < 24 || bottom - top < 12) return null

  const sampleRows = Math.max(6, Math.min(24, Math.round(rect.height * 0.03)))
  let topCount = 0
  let topLum = 0
  let topLumSq = 0
  let topDark = 0
  let topEdges = 0
  let topVariation = 0
  let topSamples = 0
  const stripSamples: Array<[number, number, number]> = []
  const histogramR = new Uint32Array(256)
  const histogramG = new Uint32Array(256)
  const histogramB = new Uint32Array(256)
  for (let y = top; y < Math.min(bottom, top + sampleRows); y += 1) {
    let previousLum: number | null = null
    for (let x = left; x < right; x += 2) {
      const offset = (y * width + x) * 4
      const alpha = pixels[offset + 3] ?? 255
      if (alpha < 128) continue
      const red = pixels[offset] ?? 0
      const green = pixels[offset + 1] ?? 0
      const blue = pixels[offset + 2] ?? 0
      const luminance = red * 0.299 + green * 0.587 + blue * 0.114
      topSamples += 1
      topLum += luminance
      topLumSq += luminance * luminance
      histogramR[red] = (histogramR[red] ?? 0) + 1
      histogramG[green] = (histogramG[green] ?? 0) + 1
      histogramB[blue] = (histogramB[blue] ?? 0) + 1
      if (luminance < 105) topDark += 1
      if (previousLum !== null) {
        const delta = Math.abs(luminance - previousLum)
        if (delta > 12) topEdges += 1
        if (delta > 2) topVariation += 1
      }
      previousLum = luminance
      if (stripSamples.length < 20000) stripSamples.push([red, green, blue])
      if (luminance >= 120) topCount += 1
    }
  }

  let paperRef: [number, number, number]
  let topLooksLikeContent = false
  let paperNoise = 0
  let paperEdgeRatio = 0
  let paperVariationRatio = 0
  if (topSamples > 0) {
    const topMeanLum = topLum / topSamples
    const topSpread = Math.sqrt(Math.max(0, topLumSq / topSamples - topMeanLum * topMeanLum))
    const topEdgeRatio = topEdges / Math.max(1, topSamples)
    const topDarkRatio = topDark / topSamples
    const topVariationRatio = topVariation / Math.max(1, topSamples - 1)
    paperEdgeRatio = topEdgeRatio
    paperVariationRatio = topVariationRatio
    const medianChannel = (histogram: Uint32Array): number => {
      const target = Math.floor(topSamples / 2)
      let acc = 0
      for (let value = 0; value < histogram.length; value += 1) {
        acc += histogram[value] ?? 0
        if (acc > target) return value
      }
      return 0
    }
    // 用中位色而非均值，避免标题区自绘米色框/小装饰带偏纸张参考色。
    const paperSample: [number, number, number] = [
      medianChannel(histogramR),
      medianChannel(histogramG),
      medianChannel(histogramB),
    ]
    const externalDiff = options.referenceRgb
      ? channelDiff(paperSample[0], paperSample[1], paperSample[2], options.referenceRgb)
      : 0
    const topHasTexture = topSpread >= 6 || topEdgeRatio >= 0.02 || topDarkRatio >= 0.015
    const outlierCount = stripSamples.reduce(
      (count, sample) => count + (channelDiff(sample[0], sample[1], sample[2], paperSample) >= 35 ? 1 : 0),
      0,
    )
    const topOutlierRatio = stripSamples.length > 0 ? outlierCount / stripSamples.length : 0
    // 顶部被插画占满时，纸张参考色要改用外部纸张色；零散标题框/装饰只占少数像素，不改变主纸色。
    topLooksLikeContent =
      topDarkRatio > 0.22 ||
      topEdgeRatio > 0.14 ||
      (topSpread > 45 && topOutlierRatio >= 0.5) ||
      (Boolean(options.referenceRgb) && externalDiff >= 65 && topHasTexture && topVariationRatio >= 0.2)
    if (options.referenceRgb && (topLooksLikeContent || topCount === 0)) {
      paperRef = options.referenceRgb
    } else if (topCount > 0) {
      paperRef = paperSample
    } else if (options.referenceRgb) {
      paperRef = options.referenceRgb
    } else {
      return null
    }
    if (!topLooksLikeContent && stripSamples.length > 0) {
      let noise = 0
      for (const sample of stripSamples) {
        noise += channelDiff(sample[0], sample[1], sample[2], paperRef)
      }
      paperNoise = noise / stripSamples.length
    }
  } else if (options.referenceRgb) {
    paperRef = options.referenceRgb
  } else {
    return null
  }

  const minColorDiff = options.minColorDiff ?? 12
  const minDarkRatio = options.minDarkRatio ?? 0.035
  const minEdgeRatio = options.minEdgeRatio ?? 0.08
  const minSpread = options.minSpread ?? 22
  const sustainRows = Math.max(1, options.sustainRows ?? 5)
  const minContentRows = Math.max(sustainRows, options.minContentRows ?? sustainRows)
  const deviationThreshold = Math.max(minColorDiff, Math.min(36, paperNoise * 2.2))
  const edgeThreshold = Math.max(minEdgeRatio, paperEdgeRatio * 1.8 + 0.01)
  const variationThreshold = Math.max(0.25, paperVariationRatio * 2 + 0.05)

  const readRow = (y: number): RowFeature => {
    let sampleCount = 0
    let deviationCount = 0
    let softDeviationCount = 0
    let darkCount = 0
    let edgeCount = 0
    let variationCount = 0
    let sumLum = 0
    let sumLumSq = 0
    let previousLum: number | null = null
    for (let x = left; x < right; x += 2) {
      const offset = (y * width + x) * 4
      const alpha = pixels[offset + 3] ?? 255
      if (alpha < 128) continue
      const red = pixels[offset] ?? 0
      const green = pixels[offset + 1] ?? 0
      const blue = pixels[offset + 2] ?? 0
      const luminance = red * 0.299 + green * 0.587 + blue * 0.114
      sampleCount += 1
      sumLum += luminance
      sumLumSq += luminance * luminance
      const diff = channelDiff(red, green, blue, paperRef)
      if (diff >= deviationThreshold) deviationCount += 1
      if (diff >= deviationThreshold * 0.7) softDeviationCount += 1
      if (luminance < 105) darkCount += 1
      if (previousLum !== null) {
        const delta = Math.abs(luminance - previousLum)
        if (delta > 12) edgeCount += 1
        if (delta > 2) variationCount += 1
      }
      previousLum = luminance
    }
    if (sampleCount === 0) {
      return {
        sampleCount: 0,
        deviationRatio: 0,
        softDeviationRatio: 0,
        darkRatio: 0,
        edgeRatio: 0,
        variationRatio: 0,
        spread: 0,
      }
    }
    const meanLum = sumLum / sampleCount
    return {
      sampleCount,
      deviationRatio: deviationCount / sampleCount,
      softDeviationRatio: softDeviationCount / sampleCount,
      darkRatio: darkCount / sampleCount,
      edgeRatio: edgeCount / Math.max(1, sampleCount - 1),
      variationRatio: variationCount / Math.max(1, sampleCount - 1),
      spread: Math.sqrt(Math.max(0, sumLumSq / sampleCount - meanLum * meanLum)),
    }
  }

  const isSoftContent = (feature: RowFeature): boolean => {
    if (feature.sampleCount === 0) return false
    if (feature.softDeviationRatio >= 0.18) return true
    if (feature.edgeRatio >= edgeThreshold * 0.7 || feature.darkRatio >= minDarkRatio) return true
    return feature.spread >= 10 && feature.variationRatio >= variationThreshold * 0.8
  }

  const isContentLike = (feature: RowFeature): boolean => {
    if (feature.sampleCount === 0) return false
    const textured = feature.variationRatio >= variationThreshold || feature.edgeRatio >= edgeThreshold
    const colorContent =
      feature.deviationRatio >= 0.78 ||
      (feature.deviationRatio >= 0.28 && textured) ||
      (feature.deviationRatio >= 0.16 && feature.edgeRatio >= edgeThreshold)
    const inkContent =
      feature.edgeRatio >= edgeThreshold ||
      (feature.darkRatio >= minDarkRatio && textured) ||
      (feature.spread >= minSpread && feature.variationRatio >= variationThreshold)
    return colorContent || inkContent
  }

  let runStart = -1
  let runLength = 0
  let runCandidate: number | null = null
  let frameCandidate: number | null = null
  let contentRows = 0
  for (let y = top; y < bottom; y += 1) {
    const feature = readRow(y)
    if (feature.sampleCount === 0) continue
    if (feature.darkRatio >= 0.85 && feature.sampleCount >= 10 && frameCandidate === null) {
      frameCandidate = y
    }
    if (isContentLike(feature)) {
      contentRows += 1
      if (runLength === 0) runStart = y
      runLength += 1
      if (runLength >= sustainRows && runCandidate === null) runCandidate = runStart
    } else {
      runLength = 0
      runStart = -1
    }
  }
  if (contentRows < minContentRows) return null
  const candidate = frameCandidate !== null ? Math.min(frameCandidate, runCandidate ?? frameCandidate) : runCandidate
  if (candidate === null) return null

  // 向上回溯软过渡区（浅色天空/玻璃渐变），避免把插画顶部几行留给后续清空逻辑。
  let expandedTop = candidate
  for (let y = candidate - 1; y >= top; y -= 1) {
    const feature = readRow(y)
    if (!isSoftContent(feature)) break
    expandedTop = y
  }
  const usedFrameLine = frameCandidate !== null && candidate === frameCandidate
  const highConfidence =
    usedFrameLine || contentRows >= Math.max(minContentRows * 2, sustainRows * 3) || topLooksLikeContent
  return {
    top: expandedTop,
    confidence: highConfidence ? 'high' : 'low',
    contentRows,
    usedFrameLine,
    paperNoise,
  }
}

/** 兼容旧调用：仅返回插画起始行（canvas 绝对 y）。 */
export function detectIllustrationTop(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  rect: Rect,
  options: IllustrationTopOptions = {},
): number | null {
  return detectIllustrationRegion(pixels, width, height, rect, options)?.top ?? null
}

export interface IllustrationBounds {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
  confidence: 'high' | 'low'
  /** 源单格内是否额外画了一圈插画内框/圆角纸边 */
  innerFrame: boolean
}

export interface IllustrationBoundsOptions {
  /** 扫描时避开源单格外边框与双线内边 */
  inset?: number
  minColorDiff?: number
  minDensity?: number
  referenceRgb?: [number, number, number]
}

function medianFromHistogram(histogram: Uint32Array, total: number): number {
  if (total <= 0) return 0
  const target = Math.floor(total / 2)
  let acc = 0
  for (let value = 0; value < histogram.length; value += 1) {
    acc += histogram[value] ?? 0
    if (acc > target) return value
  }
  return 0
}

function findDenseSegment(
  coords: number[],
  densities: number[],
  minDensity: number,
  minSpan: number,
): { start: number; end: number } | null {
  const spans: Array<[number, number]> = []
  let start = -1
  let last = -1
  for (let index = 0; index < densities.length; index += 1) {
    if ((densities[index] ?? 0) < minDensity) continue
    if (start < 0) {
      start = index
      last = index
      continue
    }
    if (index - last <= 3) {
      last = index
    } else {
      spans.push([start, last])
      start = index
      last = index
    }
  }
  if (start >= 0) spans.push([start, last])
  let best: { start: number; end: number } | null = null
  let bestSpan = -1
  for (const [first, final] of spans) {
    const low = coords[first] ?? 0
    const high = (coords[final] ?? low) + 2
    const span = high - low
    if (span < minSpan) continue
    if (span > bestSpan) {
      bestSpan = span
      best = { start: low, end: high }
    }
  }
  return best
}

/**
 * 检测源单格内真实插画的完整矩形（四边），自动跳过纸带、模型内框/圆角框和外边框。
 * 后排行/列内容密度取最大连续块，再向内收一圈去掉内框描边。
 */
export function detectIllustrationBounds(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  rect: Rect,
  options: IllustrationBoundsOptions = {},
): IllustrationBounds | null {
  const inset = options.inset ?? 12
  const scanLeft = Math.max(0, Math.round(rect.x + inset))
  const scanRight = Math.min(width, Math.round(rect.x + rect.width - inset))
  const scanTop = Math.max(0, Math.round(rect.y + inset))
  const scanBottom = Math.min(height, Math.round(rect.y + rect.height - inset))
  const scanWidth = scanRight - scanLeft
  const scanHeight = scanBottom - scanTop
  if (scanWidth < 32 || scanHeight < 32) return null

  const stripHeight = Math.min(32, Math.max(8, Math.round(scanHeight * 0.05)))
  const histogramR = new Uint32Array(256)
  const histogramG = new Uint32Array(256)
  const histogramB = new Uint32Array(256)
  const stripSamples: Array<[number, number, number]> = []
  let stripSamplesCount = 0
  let stripLum = 0
  let stripLumSq = 0
  let stripDark = 0
  let stripEdges = 0
  let stripVariation = 0
  for (let y = scanTop; y < Math.min(scanBottom, scanTop + stripHeight); y += 1) {
    let previousLum: number | null = null
    for (let x = scanLeft; x < scanRight; x += 2) {
      const offset = (y * width + x) * 4
      const alpha = pixels[offset + 3] ?? 255
      if (alpha < 128) continue
      const red = pixels[offset] ?? 0
      const green = pixels[offset + 1] ?? 0
      const blue = pixels[offset + 2] ?? 0
      const luminance = red * 0.299 + green * 0.587 + blue * 0.114
      histogramR[red] = (histogramR[red] ?? 0) + 1
      histogramG[green] = (histogramG[green] ?? 0) + 1
      histogramB[blue] = (histogramB[blue] ?? 0) + 1
      if (stripSamples.length < 20000) stripSamples.push([red, green, blue])
      stripSamplesCount += 1
      stripLum += luminance
      stripLumSq += luminance * luminance
      if (luminance < 105) stripDark += 1
      if (previousLum !== null) {
        const delta = Math.abs(luminance - previousLum)
        if (delta > 12) stripEdges += 1
        if (delta > 2) stripVariation += 1
      }
      previousLum = luminance
    }
  }
  if (stripSamplesCount === 0) return null
  const medianRef: [number, number, number] = [
    medianFromHistogram(histogramR, stripSamplesCount),
    medianFromHistogram(histogramG, stripSamplesCount),
    medianFromHistogram(histogramB, stripSamplesCount),
  ]
  const stripMeanLum = stripLum / stripSamplesCount
  const stripSpread = Math.sqrt(Math.max(0, stripLumSq / stripSamplesCount - stripMeanLum * stripMeanLum))
  const stripDarkRatio = stripDark / stripSamplesCount
  const stripEdgeRatio = stripEdges / Math.max(1, stripSamplesCount)
  const stripVariationRatio = stripVariation / Math.max(1, stripSamplesCount - 1)
  const stripOutliers = stripSamples.reduce(
    (count, sample) => count + (channelDiff(sample[0], sample[1], sample[2], medianRef) >= 35 ? 1 : 0),
    0,
  )
  const stripOutlierRatio = stripSamples.length > 0 ? stripOutliers / stripSamples.length : 0
  const externalDiff = options.referenceRgb
    ? channelDiff(medianRef[0], medianRef[1], medianRef[2], options.referenceRgb)
    : 0
  const topLooksLikeArt =
    stripDarkRatio > 0.22 ||
    stripEdgeRatio > 0.14 ||
    (stripSpread > 45 && stripOutlierRatio >= 0.5) ||
    (Boolean(options.referenceRgb) && externalDiff >= 65 && stripSpread >= 6 && stripVariationRatio >= 0.2)
  // 顶部被整幅插画占满时改用内置纸张色作参考；否则仍用顶部纸色，避免模型米色卡纸抢参考。
  const paperRef: [number, number, number] = topLooksLikeArt && options.referenceRgb ? options.referenceRgb : medianRef
  const paperLum = paperRef[0] * 0.299 + paperRef[1] * 0.587 + paperRef[2] * 0.114
  const paperSat = Math.max(...paperRef) - Math.min(...paperRef)

  let paperNoise = 0
  let paperNoiseCount = 0
  if (!topLooksLikeArt) {
    for (const sample of stripSamples) {
      const diff = channelDiff(sample[0], sample[1], sample[2], paperRef)
      // 顶部条带可能擦到外框/双线内边；深色边框行不算纸张噪声，避免把浅色天空误判成纸色。
      if (diff >= 50) continue
      paperNoise += diff
      paperNoiseCount += 1
    }
  }
  paperNoise = paperNoiseCount > 0 ? paperNoise / paperNoiseCount : 0
  const colorThreshold = Math.max(options.minColorDiff ?? 10, Math.min(32, paperNoise * 2.1))
  const rowDensity: number[] = []
  const rowCoords: number[] = []
  const columnCount = Math.ceil(scanWidth / 2)
  const columnStrong = new Uint32Array(columnCount)
  let sampledRows = 0
  for (let y = scanTop; y < scanBottom; y += 2) {
    let rowSamples = 0
    let rowStrong = 0
    let previousLum: number | null = null
    for (let x = scanLeft, column = 0; x < scanRight; x += 2, column += 1) {
      const offset = (y * width + x) * 4
      const alpha = pixels[offset + 3] ?? 255
      if (alpha < 128) continue
      const red = pixels[offset] ?? 0
      const green = pixels[offset + 1] ?? 0
      const blue = pixels[offset + 2] ?? 0
      const luminance = red * 0.299 + green * 0.587 + blue * 0.114
      const edge = previousLum !== null && Math.abs(luminance - previousLum) > 12
      const diff = channelDiff(red, green, blue, paperRef)
      const saturation = Math.max(red, green, blue) - Math.min(red, green, blue)
      const coolWash = blue >= red - 12 && green >= red - 12
      // 均匀米色卡纸/空标题带不产生边缘、墨线和饱和度变化，不算插画内容，避免把内框一起裁进成图。
      const strong =
        luminance < paperLum - 34 ||
        (diff >= colorThreshold && (saturation >= paperSat + 12 || luminance < paperLum - 16 || coolWash)) ||
        (edge && diff >= colorThreshold * 1.2)
      rowSamples += 1
      previousLum = luminance
      if (!strong) continue
      rowStrong += 1
      columnStrong[column] = (columnStrong[column] ?? 0) + 1
    }
    if (rowSamples > 0) {
      rowDensity.push(rowStrong / rowSamples)
      rowCoords.push(y)
    }
    sampledRows += 1
  }
  if (rowDensity.length === 0 || sampledRows === 0) return null
  const columnDensity: number[] = []
  const columnCoords: number[] = []
  for (let column = 0; column < columnCount; column += 1) {
    columnDensity.push((columnStrong[column] ?? 0) / sampledRows)
    columnCoords.push(scanLeft + column * 2)
  }
  const density = options.minDensity ?? 0.12
  const rowSegment = findDenseSegment(rowCoords, rowDensity, density, Math.max(36, Math.round(scanHeight * 0.12)))
  const columnSegment = findDenseSegment(
    columnCoords,
    columnDensity,
    density - 0.02,
    Math.max(36, Math.round(scanWidth * 0.12)),
  )
  if (!rowSegment || !columnSegment) return null
  const rawWidth = columnSegment.end - columnSegment.start
  const rawHeight = rowSegment.end - rowSegment.start
  const areaRatio = (rawWidth * rawHeight) / Math.max(1, scanWidth * scanHeight)
  if (rawWidth < 40 || rawHeight < 40 || areaRatio < 0.12) return null

  const marginLeft = columnSegment.start - scanLeft
  const marginRight = scanRight - columnSegment.end
  const marginTop = rowSegment.start - scanTop
  const marginBottom = scanBottom - rowSegment.end
  const innerFrame = Math.max(marginLeft, marginRight, marginTop, marginBottom) >= 8
  const trim = innerFrame ? 5 : 2
  const left = Math.max(scanLeft, Math.min(columnSegment.end - 16, columnSegment.start + trim))
  const right = Math.max(left + 16, Math.min(scanRight, columnSegment.end - trim))
  const top = Math.max(scanTop, Math.min(rowSegment.end - 16, rowSegment.start + trim))
  const bottom = Math.max(top + 16, Math.min(scanBottom, rowSegment.end - trim))
  const finalAreaRatio = ((right - left) * (bottom - top)) / Math.max(1, scanWidth * scanHeight)
  const confidence: 'high' | 'low' =
    finalAreaRatio >= 0.3 && right - left >= scanWidth * 0.35 && bottom - top >= scanHeight * 0.25 ? 'high' : 'low'
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    confidence,
    innerFrame,
  }
}

export interface TitleOffsetSlot {
  /** 面板顶部到插画起始行的可用高度；未检测到时为 null */
  headerHeight: number | null
  /** 标题块占用高度（单行字形高，多行累加行距） */
  blockHeight: number
}

/**
 * 让同一张图里的多格标题共用同一个顶部偏移：
 * 优先使用模板固定偏移；只要有一格放不下，就整体向上平移，保持各格基线一致。
 */
export function resolveSharedTitleTopOffset(
  slots: TitleOffsetSlot[],
  options: { preferred?: number; minTopGap?: number; minBottomGap?: number } = {},
): number {
  const preferred = options.preferred ?? REDRAW_TITLE.topOffset
  const minTopGap = options.minTopGap ?? REDRAW_TITLE_SAFETY.minTopGap
  const minBottomGap = options.minBottomGap ?? REDRAW_TITLE_SAFETY.minBottomGap
  let maxAllowed = Number.POSITIVE_INFINITY
  for (const slot of slots) {
    if (slot.headerHeight === null) continue
    maxAllowed = Math.min(maxAllowed, slot.headerHeight - slot.blockHeight - minBottomGap)
  }
  if (!Number.isFinite(maxAllowed)) return preferred
  return Math.max(minTopGap, Math.min(preferred, Math.floor(maxAllowed)))
}

/** 标题区域像素范围：按行统计暗像素，过滤纸张噪点后取字形外接框。 */
export function measureTitleBand(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  position: PanelPosition,
  lineCount: number,
  options: { threshold?: number; topOffset?: number } = {},
): TitleBandMetric | null {
  const rect = panelRect(position)
  const threshold = options.threshold ?? DARK_THRESHOLD
  const topOffset = options.topOffset ?? REDRAW_TITLE.topOffset
  const expectedHeight = REDRAW_TITLE.glyphHeight + Math.max(0, lineCount - 1) * REDRAW_TITLE.lineHeight
  const scanTop = Math.max(0, rect.y + topOffset - 8)
  const scanBottom = Math.min(height, rect.y + topOffset + expectedHeight + 12)
  const scanLeft = Math.max(0, rect.x + 40)
  const scanRight = Math.min(width, rect.x + rect.width - 40)
  return measureDarkBand(pixels, width, scanLeft, scanRight, scanTop, scanBottom, threshold)
}

export interface TitleQaOptions {
  topOffset?: number
  contentTop?: number | null
  minGap?: number
}

export function qaTitleBand(
  band: TitleBandMetric | null,
  position: PanelPosition,
  lineCount: number,
  options: TitleQaOptions = {},
): TitleCheck {
  const rect = panelRect(position)
  const topOffset = options.topOffset ?? REDRAW_TITLE.topOffset
  const expectedTop = rect.y + topOffset
  const expectedHeight = REDRAW_TITLE.glyphHeight + Math.max(0, lineCount - 1) * REDRAW_TITLE.lineHeight
  const issues: string[] = []
  if (!band) {
    issues.push('标题区域没有检测到文字')
  } else {
    if (Math.abs(band.top - expectedTop) > 5) {
      issues.push(`标题顶端偏离：期望 y=${expectedTop}，实际 y=${band.top}`)
    }
    if (Math.abs(band.height - expectedHeight) > 14) {
      issues.push(`标题字高偏离：期望约 ${expectedHeight}px，实际 ${band.height}px`)
    }
  }
  let clearance: number | null = null
  const headerHeight = options.contentTop != null ? options.contentTop - rect.y : null
  if (band && options.contentTop != null) {
    clearance = options.contentTop - band.bottom
    const minGap = options.minGap ?? REDRAW_TITLE_SAFETY.minBottomGap
    if (clearance < minGap) {
      issues.push(
        `${position === 'top' ? '上格' : '下格'}标题距插画过近：标题底线 y=${band.bottom}，插画起点 y=${options.contentTop}，间距 ${clearance}px，至少需要 ${minGap}px`,
      )
    }
  }
  return {
    position,
    lineCount,
    expectedTop,
    expectedHeight,
    band,
    ok: issues.length === 0,
    issues,
    topOffset,
    contentTop: options.contentTop ?? null,
    headerHeight,
    clearance,
  }
}

export interface ComposeQaOptions {
  titleTopOffsets?: Partial<Record<PanelPosition, number>>
  contentTops?: Partial<Record<PanelPosition, number | null>>
}

export function evaluateComposeQa(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  lineCounts: { top: number; bottom: number },
  titlePixels: Uint8ClampedArray = pixels,
  options: ComposeQaOptions = {},
): ComposeQa {
  const sizeIssues: string[] = []
  if (width !== REDRAW_CANVAS.width || height !== REDRAW_CANVAS.height) {
    sizeIssues.push(`画布尺寸不符：${width}×${height}，期望 ${REDRAW_CANVAS.width}×${REDRAW_CANVAS.height}`)
  }
  const border = qaBorderLines(measureBorderLines(pixels, width, height))
  const checkPanel = (position: PanelPosition): TitleCheck => {
    const topOffset = options.titleTopOffsets?.[position]
    const contentTop = options.contentTops?.[position] ?? null
    const lineCount = lineCounts[position]
    const band = measureTitleBand(titlePixels, width, height, position, lineCount, { topOffset })
    return qaTitleBand(band, position, lineCount, { topOffset, contentTop })
  }
  const titles = [checkPanel('top'), checkPanel('bottom')]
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
  options: { threshold?: number; topOffset?: number } = {},
): TitleBandMetric | null {
  const rect = REDRAW_COVER.panel
  const style = REDRAW_COVER.title
  const threshold = options.threshold ?? DARK_THRESHOLD
  const topOffset = options.topOffset ?? style.topOffset
  const expectedHeight = style.glyphHeight + Math.max(0, lineCount - 1) * style.lineHeight
  const scanTop = Math.max(0, rect.y + topOffset - 8)
  const scanBottom = Math.min(height, rect.y + topOffset + expectedHeight + 12)
  const scanLeft = Math.max(0, rect.x + 40)
  const scanRight = Math.min(width, rect.x + rect.width - 40)
  return measureDarkBand(pixels, width, scanLeft, scanRight, scanTop, scanBottom, threshold)
}

export interface CoverTitleQaOptions {
  topOffset?: number
  contentTop?: number | null
  minGap?: number
}

export function qaCoverTitleBand(
  band: TitleBandMetric | null,
  lineCount: number,
  options: CoverTitleQaOptions = {},
): CoverTitleCheck {
  const style = REDRAW_COVER.title
  const topOffset = options.topOffset ?? style.topOffset
  const expectedTop = REDRAW_COVER.panel.y + topOffset
  const expectedHeight = style.glyphHeight + Math.max(0, lineCount - 1) * style.lineHeight
  const issues: string[] = []
  if (!band) {
    issues.push('封面标题区域没有检测到文字')
  } else {
    if (Math.abs(band.top - expectedTop) > 6) {
      issues.push(`封面标题顶端偏离：期望 y=${expectedTop}，实际 y=${band.top}`)
    }
    if (Math.abs(band.height - expectedHeight) > 16) {
      issues.push(`封面标题字高偏离：期望约 ${expectedHeight}px，实际 ${band.height}px`)
    }
  }
  let clearance: number | null = null
  const headerHeight = options.contentTop != null ? options.contentTop - REDRAW_COVER.panel.y : null
  if (band && options.contentTop != null) {
    clearance = options.contentTop - band.bottom
    const minGap = options.minGap ?? REDRAW_TITLE_SAFETY.minBottomGap
    if (clearance < minGap) {
      issues.push(
        `封面标题距插画过近：标题底线 y=${band.bottom}，插画起点 y=${options.contentTop}，间距 ${clearance}px，至少需要 ${minGap}px`,
      )
    }
  }
  return {
    lineCount,
    expectedTop,
    expectedHeight,
    band,
    ok: issues.length === 0,
    issues,
    topOffset,
    contentTop: options.contentTop ?? null,
    headerHeight,
    clearance,
  }
}

export function evaluateCoverQa(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  lineCount: number,
  titlePixels: Uint8ClampedArray = pixels,
  options: CoverTitleQaOptions = {},
): CoverQa {
  const issues: string[] = []
  if (width !== REDRAW_CANVAS.width || height !== REDRAW_CANVAS.height) {
    issues.push(`画布尺寸不符：${width}×${height}，期望 ${REDRAW_CANVAS.width}×${REDRAW_CANVAS.height}`)
  }
  const border = qaCoverBorderLines(measureBorderLines(pixels, width, height))
  const band = measureCoverTitleBand(titlePixels, width, height, lineCount, { topOffset: options.topOffset })
  const title = qaCoverTitleBand(band, lineCount, options)
  const allIssues = [...issues, ...border.issues, ...title.issues]
  return { width, height, border, title, issues: allIssues }
}

/**
 * 内容页单格标题垂直居中：在检测到的留白区（扣除上下安全间距）内居中。
 * 检测失败时使用模板留白比例估算的 fallbackHeaderHeight 继续居中。
 */
export function resolvePanelTitleTopOffset(
  headerHeight: number | null,
  blockHeight: number,
  options: {
    preferred?: number
    fallbackHeaderHeight?: number
    minTopGap?: number
    minBottomGap?: number
  } = {},
): number {
  const minTopGap = options.minTopGap ?? REDRAW_TITLE_SAFETY.minTopGap
  const minBottomGap = options.minBottomGap ?? REDRAW_TITLE_SAFETY.minBottomGap
  const resolvedHeader = headerHeight ?? options.fallbackHeaderHeight ?? null
  if (resolvedHeader === null) return options.preferred ?? REDRAW_TITLE.topOffset
  const maxTop = resolvedHeader - blockHeight - minBottomGap
  if (maxTop < minTopGap) return minTopGap
  return Math.max(minTopGap, Math.round((minTopGap + maxTop) / 2))
}

function loadImage(src: string, label = '图片'): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`${label}加载失败：${src.slice(0, 80)}`))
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

type TitleStyle = {
  readonly fontFamily: string
  readonly fontSize: number
  readonly fontWeight: number
  readonly color: string
  readonly lineHeight: number
  readonly maxWidth: number
  readonly glyphHeight: number
  readonly topOffset: number
}

const TITLE_MAX_LINES_CONTENT = 3
const PANEL_FRAME_INSET = 4
const PANEL_ART_PADDING = 6
const TITLE_FONT_TIMEOUT_MS = 8000
let titleFontPromise: Promise<boolean> | null = null

function setTitleFont(ctx: CanvasRenderingContext2D, style: TitleStyle) {
  ctx.font = `${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = style.color
}

export interface TitleFontLoader {
  load(font: string, text?: string): PromiseLike<unknown[]>
}

/** 检查吸管体标题字体是否可用；Node 测试可注入假的 fonts 对象。 */
export async function loadRedrawTitleFont(fonts: TitleFontLoader | null | undefined): Promise<boolean> {
  if (!fonts) return false
  try {
    const spec = `${REDRAW_TITLE_FONT_WEIGHT} ${REDRAW_COVER.title.fontSize}px "${REDRAW_TITLE_FONT_ALIAS}"`
    const faces = await fonts.load(spec, '标题测试吸管体0123ABC')
    return Array.isArray(faces) && faces.length > 0
  } catch {
    return false
  }
}

function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(fallback)
    }, timeoutMs)
    Promise.resolve(promise).then(
      (value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(fallback)
      },
    )
  })
}

async function loadTitleFontFace(): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document) || typeof FontFace === 'undefined') return false
  try {
    const face = new FontFace(REDRAW_TITLE_FONT_ALIAS, `url(${REDRAW_ASSETS.titleFont})`, {
      weight: String(REDRAW_TITLE_FONT_WEIGHT),
      style: 'normal',
    })
    await face.load()
    document.fonts.add(face)
    return true
  } catch {
    return false
  }
}

async function ensureTitleFont(): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) return false
  if (!titleFontPromise) {
    titleFontPromise = (async () => {
      try {
        await withTimeout(document.fonts.ready, TITLE_FONT_TIMEOUT_MS, undefined)
        await withTimeout(loadTitleFontFace(), TITLE_FONT_TIMEOUT_MS, false)
        const loaded = await withTimeout(loadRedrawTitleFont(document.fonts), TITLE_FONT_TIMEOUT_MS, false)
        if (!loaded) console.warn('[双格重绘] 吸管体标题字体未加载，标题将按回退字体度量合成')
        return loaded
      } catch {
        console.warn('[双格重绘] 标题字体加载异常，标题将按回退字体度量合成')
        return false
      }
    })()
  }
  const loaded = await titleFontPromise
  if (!loaded) titleFontPromise = null
  return loaded
}

interface TitleLayout {
  lines: string[]
  lineCount: number
  blockHeight: number
}

function titleBaselineOffset(ctx: CanvasRenderingContext2D, style: TitleStyle): number {
  const metrics = ctx.measureText('国')
  const ascent = metrics.actualBoundingBoxAscent
  if (Number.isFinite(ascent) && ascent > 0) return ascent
  return style.glyphHeight
}

function layoutTitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  style: TitleStyle,
  maxLines: number,
  label: string,
): TitleLayout {
  const normalized = normalizeTitleText(text)
  if (!normalized) throw new Error(`${label}标题为空，无法合成`)
  setTitleFont(ctx, style)
  const lines = wrapBalancedTitleLines(normalized, (value) => ctx.measureText(value).width, style.maxWidth)
  if (lines.length > maxLines) {
    throw new Error(`${label}标题约 ${lines.length} 行，超过上限 ${maxLines} 行，请精简后再合成`)
  }
  return {
    lines,
    lineCount: lines.length,
    blockHeight: style.glyphHeight + Math.max(0, lines.length - 1) * style.lineHeight,
  }
}

function drawCenteredTitleLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  centerX: number,
  baseline: number,
  halo: boolean,
): void {
  const metrics = ctx.measureText(line)
  const left = Number.isFinite(metrics.actualBoundingBoxLeft) ? metrics.actualBoundingBoxLeft : metrics.width / 2
  const right = Number.isFinite(metrics.actualBoundingBoxRight) ? metrics.actualBoundingBoxRight : metrics.width / 2
  // 按真实墨迹外框居中，避免全角标点/侧边距导致整行视觉偏斜。
  const anchorX = centerX - (right - left) / 2
  if (halo) {
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(244, 234, 210, 0.45)'
    ctx.lineWidth = 7
    ctx.strokeText(line, anchorX, baseline)
    ctx.strokeStyle = 'rgba(244, 234, 210, 0.85)'
    ctx.lineWidth = 3
    ctx.strokeText(line, anchorX, baseline)
    ctx.restore()
  }
  ctx.fillText(line, anchorX, baseline)
}

function drawTitleLayoutAt(
  ctx: CanvasRenderingContext2D,
  layout: TitleLayout,
  rect: Rect,
  blockTop: number,
  style: TitleStyle,
  options: { halo?: boolean } = {},
): void {
  if (layout.lines.length === 0) return
  setTitleFont(ctx, style)
  const centerX = rect.x + rect.width / 2
  const baselineOffset = titleBaselineOffset(ctx, style)
  for (const [index, rawLine] of layout.lines.entries()) {
    const line = rawLine.trim()
    if (!line) continue
    const baseline = blockTop + baselineOffset + index * style.lineHeight
    drawCenteredTitleLine(ctx, line, centerX, baseline, options.halo === true)
  }
}

function layoutPanelTitle(ctx: CanvasRenderingContext2D, text: string, position: PanelPosition): TitleLayout {
  return layoutTitle(ctx, text, REDRAW_TITLE, TITLE_MAX_LINES_CONTENT, `${position === 'top' ? '上格' : '下格'}`)
}

function layoutCoverTitle(ctx: CanvasRenderingContext2D, text: string): TitleLayout {
  return layoutTitle(ctx, text, REDRAW_COVER.title, REDRAW_COVER.title.maxLines, '封面')
}

function sampleAverageRgb(
  pixels: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  sampleWidth: number,
  sampleHeight: number,
): [number, number, number] {
  let count = 0
  let red = 0
  let green = 0
  let blue = 0
  for (let py = y; py < y + sampleHeight; py += 1) {
    for (let px = x; px < x + sampleWidth; px += 1) {
      const offset = (py * width + px) * 4
      red += pixels[offset] ?? 0
      green += pixels[offset + 1] ?? 0
      blue += pixels[offset + 2] ?? 0
      count += 1
    }
  }
  if (count === 0) return [240, 231, 208]
  return [Math.round(red / count), Math.round(green / count), Math.round(blue / count)]
}

interface PreparedPanel {
  position: PanelPosition
  canvas: HTMLCanvasElement
  width: number
  height: number
  /** 归一化源面板内检测到的完整真实插画矩形 */
  artBounds: IllustrationBounds
  confidence: 'high' | 'low'
  issues: string[]
}

function preparePanel(
  image: HTMLImageElement,
  position: PanelPosition,
  normalizedWidth: number,
  normalizedHeight: number,
  backgroundRgb: [number, number, number],
  labelOverride?: string,
): PreparedPanel {
  const label = labelOverride ?? (position === 'top' ? '上格' : '下格')
  const naturalWidth = image.naturalWidth || image.width
  const naturalHeight = image.naturalHeight || image.height
  if (!naturalWidth || !naturalHeight) throw new Error(`${label}单格图片为空，无法合成`)

  const sourceCanvas = createCanvas(naturalWidth, naturalHeight)
  const sourceCtx = sourceCanvas.getContext('2d')
  if (!sourceCtx) throw new Error('浏览器不支持 Canvas 2D')
  sourceCtx.drawImage(image, 0, 0)
  const box = detectBorderBox(getCanvasPixels(sourceCanvas), naturalWidth, naturalHeight)

  const issues: string[] = []
  const panelCanvas = createCanvas(normalizedWidth, normalizedHeight)
  const panelCtx = panelCanvas.getContext('2d')
  if (!panelCtx) throw new Error('浏览器不支持 Canvas 2D')
  if (box) {
    panelCtx.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, normalizedWidth, normalizedHeight)
  } else {
    panelCtx.drawImage(image, 0, 0, naturalWidth, naturalHeight, 0, 0, normalizedWidth, normalizedHeight)
  }

  const normalizedPixels = getCanvasPixels(panelCanvas)
  const detected = detectIllustrationBounds(
    normalizedPixels,
    normalizedWidth,
    normalizedHeight,
    { x: 0, y: 0, width: normalizedWidth, height: normalizedHeight },
    {
      inset: box ? 12 : 4,
      referenceRgb: backgroundRgb,
      minColorDiff: 10,
      minDensity: 0.12,
    },
  )
  if (detected === null) throw new Error(`${label}单格画面为空或没有检测到插画内容，无法合成`)
  // 新流程要求插画铺满整格，标题由合成层叠在图上；不再裁掉顶部“标题区”，只保留整格画面。
  const artBounds = {
    left: 0,
    top: 0,
    right: normalizedWidth,
    bottom: normalizedHeight,
    width: normalizedWidth,
    height: normalizedHeight,
    confidence: 'high' as const,
    innerFrame: false,
  }
  if (artBounds.width < 40 || artBounds.height < 40) throw new Error(`${label}插画区域过小，无法合成`)

  return {
    position,
    canvas: panelCanvas,
    width: normalizedWidth,
    height: normalizedHeight,
    artBounds,
    confidence: artBounds.confidence,
    issues,
  }
}

interface PanelDrawInfo {
  contentTop: number
  artScale: number
  artBox: Rect
  destination: Rect
  fit: 'fill' | 'contain'
  aspectMismatch: number
  confidence: 'high' | 'low'
}

export interface PanelArtPlan {
  artBox: Rect
  source: Rect
  destination: Rect
  scale: number
  scaleX: number
  scaleY: number
  fit: 'fill' | 'contain'
  aspectMismatch: number
}

/**
 * 上下格共用固定插画视口：视口从模板外框内侧（4px）向内留 6px 呼吸边，铺满整个单格。
 * 标题直接叠在满版插画上；源插画矩形比例接近视口时轻微适配铺满，偏差过大才 contain 并交给 QA 报警。
 */
export function planPanelArtLayout(
  panel: { width: number; height: number; artBounds: IllustrationBounds },
  rect: Rect,
): PanelArtPlan {
  const frame = PANEL_FRAME_INSET
  const padding = PANEL_ART_PADDING
  const artBox: Rect = {
    x: rect.x + frame + padding,
    y: rect.y + frame + padding,
    width: rect.width - (frame + padding) * 2,
    height: rect.height - (frame + padding) * 2,
  }
  if (artBox.width < 40 || artBox.height < 40) throw new Error('单格尺寸过小，插画区域不足，无法合成')
  const source: Rect = {
    x: panel.artBounds.left,
    y: panel.artBounds.top,
    width: Math.max(1, panel.artBounds.width),
    height: Math.max(1, panel.artBounds.height),
  }
  const scaleX = artBox.width / source.width
  const scaleY = artBox.height / source.height
  const aspectMismatch = Math.abs(scaleX - scaleY) / Math.max(scaleX, scaleY)
  // 轻微比例差时居中裁掉边缘少量背景铺满视口，保证上下格边距与宽高一致。
  if (aspectMismatch <= 0.08) {
    const scale = Math.max(scaleX, scaleY)
    const sourceWidth = artBox.width / scale
    const sourceHeight = artBox.height / scale
    return {
      artBox,
      source: {
        x: source.x + (source.width - sourceWidth) / 2,
        y: source.y + (source.height - sourceHeight) / 2,
        width: sourceWidth,
        height: sourceHeight,
      },
      destination: { ...artBox },
      scale,
      scaleX,
      scaleY,
      fit: 'fill',
      aspectMismatch,
    }
  }
  const scale = Math.min(scaleX, scaleY)
  const width = source.width * scale
  const height = source.height * scale
  return {
    artBox,
    source,
    destination: {
      x: artBox.x + (artBox.width - width) / 2,
      y: artBox.y,
      width,
      height,
    },
    scale,
    scaleX,
    scaleY,
    fit: 'contain',
    aspectMismatch,
  }
}

function drawPanelFrame(ctx: CanvasRenderingContext2D, rect: Rect): void {
  const thickness = PANEL_FRAME_INSET
  ctx.save()
  ctx.fillStyle = '#3B2A1E'
  ctx.fillRect(rect.x, rect.y, rect.width, thickness)
  ctx.fillRect(rect.x, rect.y + rect.height - thickness, rect.width, thickness)
  ctx.fillRect(rect.x, rect.y, thickness, rect.height)
  ctx.fillRect(rect.x + rect.width - thickness, rect.y, thickness, rect.height)
  ctx.restore()
}

function drawPreparedPanel(ctx: CanvasRenderingContext2D, prepared: PreparedPanel, rect: Rect): PanelDrawInfo {
  const plan = planPanelArtLayout(prepared, rect)
  ctx.save()
  ctx.beginPath()
  ctx.rect(plan.artBox.x, plan.artBox.y, plan.artBox.width, plan.artBox.height)
  ctx.clip()
  ctx.drawImage(
    prepared.canvas,
    plan.source.x,
    plan.source.y,
    plan.source.width,
    plan.source.height,
    plan.destination.x,
    plan.destination.y,
    plan.destination.width,
    plan.destination.height,
  )
  ctx.restore()

  return {
    contentTop: plan.destination.y,
    artScale: Math.min(plan.scaleX, plan.scaleY),
    artBox: plan.artBox,
    destination: plan.destination,
    fit: plan.fit,
    aspectMismatch: plan.aspectMismatch,
    confidence: prepared.confidence,
  }
}

function evaluatePanelLayout(position: PanelPosition, info: PanelDrawInfo, rect: Rect): PanelLayoutCheck {
  const issues: string[] = []
  const label = position === 'top' ? '上格' : '下格'
  const expectedTop = rect.y + PANEL_FRAME_INSET + PANEL_ART_PADDING
  if (Math.abs(info.contentTop - expectedTop) > 2) {
    issues.push(`${label}插画未铺满单格：期望起点 y=${expectedTop}，实际 y=${info.contentTop}`)
  }
  if (info.artScale < 0.5) {
    issues.push(`${label}插画缩放比例过低（${Math.round(info.artScale * 100)}%），请检查单格比例`)
  }
  if (info.fit === 'contain') {
    issues.push(
      `${label}插画宽高比与固定视口相差 ${Math.round(info.aspectMismatch * 100)}%，已居中留白，请检查单格构图比例`,
    )
  }
  return {
    position,
    artTop: info.contentTop,
    artScale: info.artScale,
    artLeft: info.destination.x,
    artWidth: info.destination.width,
    artBottom: info.destination.y + info.destination.height,
    fit: info.fit,
    aspectMismatch: info.aspectMismatch,
    confidence: info.confidence,
    issues,
  }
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
  const fontLoaded = await ensureTitleFont()
  const topTitleText = normalizeTitleText(input.topTitle)
  const bottomTitleText = normalizeTitleText(input.bottomTitle)
  if (!topTitleText || !bottomTitleText) throw new Error('上下格标题不能为空，无法合成')

  const [parchment, topPanel, bottomPanel] = await Promise.all([
    loadImage(input.parchmentSrc, '羊皮纸背景'),
    loadImage(input.topPanelSrc, '上格图片'),
    loadImage(input.bottomPanelSrc, '下格图片'),
  ])

  const canvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D')
  ctx.drawImage(parchment, 0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)

  const backgroundPixels = getCanvasPixels(canvas)
  const backgroundRgb = sampleAverageRgb(backgroundPixels, REDRAW_CANVAS.width, 0, 0, 24, 16)
  const panelIssues: string[] = []
  if (!fontLoaded) panelIssues.push('标题字体未加载，已按回退字体度量合成')

  const topPrepared = preparePanel(topPanel, 'top', REDRAW_PANEL.width, REDRAW_PANEL.height, backgroundRgb)
  const bottomPrepared = preparePanel(bottomPanel, 'bottom', REDRAW_PANEL.width, REDRAW_PANEL.height, backgroundRgb)
  panelIssues.push(...topPrepared.issues, ...bottomPrepared.issues)

  const topTitle = layoutPanelTitle(ctx, topTitleText, 'top')
  const bottomTitle = layoutPanelTitle(ctx, bottomTitleText, 'bottom')

  // 外框由合成层按模板坐标统一绘制，不再沿用源单格可能偏位/重复的边框。
  drawPanelFrame(ctx, panelRect('top'))
  drawPanelFrame(ctx, panelRect('bottom'))

  const topRect = panelRect('top')
  const bottomRect = panelRect('bottom')
  const topInfo = drawPreparedPanel(ctx, topPrepared, topRect)
  const bottomInfo = drawPreparedPanel(ctx, bottomPrepared, bottomRect)

  const topBlockTop = topRect.y + REDRAW_TITLE.topOffset
  const bottomBlockTop = bottomRect.y + REDRAW_TITLE.topOffset
  drawTitleLayoutAt(ctx, topTitle, topRect, topBlockTop, REDRAW_TITLE, { halo: true })
  drawTitleLayoutAt(ctx, bottomTitle, bottomRect, bottomBlockTop, REDRAW_TITLE, { halo: true })

  // 标题单独画在空白画布上再量，避免插画墨线干扰字高
  const titleCanvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const titleCtx = titleCanvas.getContext('2d')
  if (!titleCtx) throw new Error('浏览器不支持 Canvas 2D')
  titleCtx.fillStyle = '#ffffff'
  titleCtx.fillRect(0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  drawTitleLayoutAt(titleCtx, topTitle, topRect, topBlockTop, REDRAW_TITLE)
  drawTitleLayoutAt(titleCtx, bottomTitle, bottomRect, bottomBlockTop, REDRAW_TITLE)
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
    {
      titleTopOffsets: { top: topBlockTop - topRect.y, bottom: bottomBlockTop - bottomRect.y },
    },
  )
  const topLayout = evaluatePanelLayout('top', topInfo, topRect)
  const bottomLayout = evaluatePanelLayout('bottom', bottomInfo, bottomRect)
  qa.panels = [topLayout, bottomLayout]
  const layoutIssues = [...topLayout.issues, ...bottomLayout.issues]
  if (
    Math.abs(topLayout.artLeft - bottomLayout.artLeft) > 2 ||
    Math.abs(topLayout.artWidth - bottomLayout.artWidth) > 2
  ) {
    layoutIssues.push('上下格插画宽度或左右边距不一致')
  }
  if (topTitle.lineCount === bottomTitle.lineCount) {
    const topOffsetY = topLayout.artTop - topRect.y
    const bottomOffsetY = bottomLayout.artTop - bottomRect.y
    const topBottomY = topLayout.artBottom - topRect.y
    const bottomBottomY = bottomLayout.artBottom - bottomRect.y
    if (Math.abs(topOffsetY - bottomOffsetY) > 2 || Math.abs(topBottomY - bottomBottomY) > 2) {
      layoutIssues.push('上下格插画顶部或底部位置不一致')
    }
  }
  if (layoutIssues.length > 0) qa.issues.push(...layoutIssues)
  if (panelIssues.length > 0) qa.issues.push(...panelIssues)

  const [dataUrl, blob] = await Promise.all([
    Promise.resolve(canvas.toDataURL('image/png')),
    canvasToBlob(canvas, 'image/png'),
  ])
  return { dataUrl, blob, qa }
}

/** 额外封面：1080×1408 单格版式，78px 吸管体大标题直接叠在满版插画上。 */
export async function composeRedrawCover(input: CoverComposeInput): Promise<CoverComposeResult> {
  const fontLoaded = await ensureTitleFont()
  const titleText = normalizeTitleText(input.title)
  if (!titleText) throw new Error('封面标题不能为空，无法合成')
  const [parchment, panel] = await Promise.all([
    loadImage(input.parchmentSrc, '羊皮纸背景'),
    loadImage(input.panelSrc, '封面图片'),
  ])
  const canvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D')
  ctx.drawImage(parchment, 0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)

  const rect = REDRAW_COVER.panel
  const panelIssues: string[] = []
  if (!fontLoaded) panelIssues.push('标题字体未加载，已按回退字体度量合成')
  const backgroundPixels = getCanvasPixels(canvas)
  const backgroundRgb = sampleAverageRgb(backgroundPixels, REDRAW_CANVAS.width, 0, 0, 24, 16)
  const prepared = preparePanel(panel, 'top', rect.width, rect.height, backgroundRgb, '封面')
  panelIssues.push(...prepared.issues)
  const title = layoutCoverTitle(ctx, titleText)
  drawPanelFrame(ctx, rect)
  const info = drawPreparedPanel(ctx, prepared, rect)
  const blockTop = rect.y + REDRAW_COVER.title.topOffset
  drawTitleLayoutAt(ctx, title, rect, blockTop, REDRAW_COVER.title, { halo: true })

  const titleCanvas = createCanvas(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const titleCtx = titleCanvas.getContext('2d')
  if (!titleCtx) throw new Error('浏览器不支持 Canvas 2D')
  titleCtx.fillStyle = '#ffffff'
  titleCtx.fillRect(0, 0, REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  drawTitleLayoutAt(titleCtx, title, rect, blockTop, REDRAW_COVER.title)
  const titlePixels = getCanvasPixels(titleCanvas)

  const qa = evaluateCoverQa(
    getCanvasPixels(canvas),
    REDRAW_CANVAS.width,
    REDRAW_CANVAS.height,
    title.lineCount,
    titlePixels,
    { topOffset: REDRAW_COVER.title.topOffset },
  )
  const layout = evaluatePanelLayout('top', info, rect)
  qa.layout = layout
  if (layout.issues.length > 0) qa.issues.push(...layout.issues)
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
