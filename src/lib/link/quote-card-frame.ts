/** 金句卡统一后处理：暖米白纸底细墨框、上下双格、蓝色小花角饰与底部略深落款带。 */
import { AppError } from '../errors.ts'
import { XHS_PUBLISH_SPEC } from './publish-spec.ts'

export const QUOTE_CARD_PAPER_COLOR = '#f7f1e6'
export const QUOTE_CARD_FOOTER_COLOR = '#efe7d8'
export const QUOTE_CARD_FOOTER_SEPARATOR_COLOR = '#e2d7c3'
export const QUOTE_CARD_BORDER_COLOR = '#1f1a17'
export const QUOTE_CARD_FLOWER_COLOR = '#2f5f9e'
export const QUOTE_CARD_FLOWER_CENTER = '#d2aa58'
export const QUOTE_CARD_FOOTER_RATIO = 0.046

export interface QuoteCardPanelBox {
  x: number
  y: number
  width: number
  height: number
  radius: number
}

export interface QuoteCardFlowerBox {
  x: number
  y: number
  size: number
}

export interface QuoteCardFrameLayout {
  width: number
  height: number
  panelCount: 1 | 2
  footer: { x: number; y: number; width: number; height: number }
  panels: QuoteCardPanelBox[]
  gap: { x: number; y: number; width: number; height: number } | null
  flowers: QuoteCardFlowerBox[]
  strokeWidth: number
}

export interface QuoteCardFrameOptions {
  /** 内容页默认保留底部落款带；封面传 false，面板延伸到画布底部基础边距，不留额外底部空白。 */
  includeFooter?: boolean
}

export interface QuoteFrameContext {
  fillStyle: unknown
  strokeStyle: unknown
  lineWidth: number
  fillRect(x: number, y: number, width: number, height: number): void
  beginPath(): void
  roundRect?(x: number, y: number, width: number, height: number, radii: number | number[]): void
  arc?(x: number, y: number, radius: number, startAngle: number, endAngle: number): void
  fill?(): void
  stroke?(): void
  strokeRect?(x: number, y: number, width: number, height: number): void
  clip?(): void
  drawImage?(
    image: unknown,
    sourceX: number,
    sourceY: number,
    sourceWidth: number,
    sourceHeight: number,
    destX: number,
    destY: number,
    destWidth: number,
    destHeight: number,
  ): void
  save(): void
  restore(): void
}

export interface QuoteFrameBitmap {
  width: number
  height: number
  close?: () => void
}

export interface QuoteFrameCanvas {
  getContext(type: '2d'): QuoteFrameContext | null
  toDataURL(type?: string, quality?: number): string
}

export interface QuoteContentTopRange {
  /** 采样区起始比例，0 为源图顶部 */
  fromRatio: number
  /** 采样区结束比例，1 为源图底部 */
  toRatio: number
}

export interface QuoteFrameRuntime {
  decode(dataUrl: string): Promise<QuoteFrameBitmap>
  createCanvas(width: number, height: number): QuoteFrameCanvas
  /** 估算源图指定区域内第一行非浅色背景内容，用于避免标题被裁切 */
  detectContentTop?(bitmap: QuoteFrameBitmap, range?: QuoteContentTopRange): number | null
  /** 估算双格源图下半区干净浅色背景开始位置，裁掉上格插画越过 50% 的残条 */
  detectPanelBackgroundStart?(bitmap: QuoteFrameBitmap, range?: QuoteContentTopRange): number | null
}

export interface QuoteCardImageTile {
  panelIndex: number
  source: { x: number; y: number; width: number; height: number }
  dest: { x: number; y: number; width: number; height: number }
}

/** 模板在底部预留的落款高度（不含面板外边距）。 */
export function quoteFooterHeight(height: number): number {
  return Math.max(40, Math.round(height * QUOTE_CARD_FOOTER_RATIO))
}

/** 下方面板底边到画布底部的完整空白区域，落款按此区域垂直居中。 */
export function quoteCardFooterArea(
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number } {
  const safeWidth = Math.max(1, Math.round(width))
  const safeHeight = Math.max(1, Math.round(height))
  const margin = Math.max(10, Math.round(safeWidth * 0.0185))
  const y = Math.max(margin + 1, safeHeight - quoteFooterHeight(safeHeight) - margin)
  return {
    x: 0,
    y,
    width: safeWidth,
    height: Math.max(1, safeHeight - y),
  }
}

/** 纯函数：计算暖米白纸底墨框卡片在目标画布上的面板框、间隙、落款带和角饰位置。 */
export function quoteCardFrameLayout(
  width: number,
  height: number,
  panelCount: 1 | 2,
  options: QuoteCardFrameOptions = {},
): QuoteCardFrameLayout {
  const safeWidth = Math.max(1, Math.round(width))
  const safeHeight = Math.max(1, Math.round(height))
  const includeFooter = options.includeFooter !== false
  const margin = Math.max(10, Math.round(safeWidth * 0.0185))
  const footer = includeFooter
    ? quoteCardFooterArea(safeWidth, safeHeight)
    : { x: 0, y: safeHeight - margin, width: safeWidth, height: 0 }
  const contentTop = margin
  const contentBottom = Math.max(contentTop + 1, includeFooter ? footer.y : safeHeight - margin)
  const available = Math.max(1, contentBottom - contentTop)
  const radius = Math.max(10, Math.round(safeWidth * 0.0296))
  const panelWidth = Math.max(1, safeWidth - margin * 2)
  const gapHeight = panelCount === 2 ? Math.max(10, Math.round(safeHeight * 0.0125)) : 0
  const panels: QuoteCardPanelBox[] = []
  let gap: QuoteCardFrameLayout['gap'] = null
  if (panelCount === 1) {
    panels.push({ x: margin, y: contentTop, width: panelWidth, height: available, radius })
  } else {
    const topHeight = Math.floor((available - gapHeight) / 2)
    const bottomHeight = available - gapHeight - topHeight
    const topPanel = { x: margin, y: contentTop, width: panelWidth, height: topHeight, radius }
    const bottomY = contentTop + topHeight + gapHeight
    const bottomPanel = { x: margin, y: bottomY, width: panelWidth, height: bottomHeight, radius }
    panels.push(topPanel, bottomPanel)
    gap = { x: margin, y: contentTop + topHeight, width: panelWidth, height: gapHeight }
  }
  const flowerSize = Math.max(14, Math.round(safeWidth * 0.026))
  const diagonal = Math.SQRT1_2
  const firstPanel = panels[0]
  const lastPanel = panels[panels.length - 1]
  const topRadius = firstPanel?.radius ?? radius
  const bottomRadius = lastPanel?.radius ?? radius
  const flowers: QuoteCardFlowerBox[] = [
    {
      x: (firstPanel?.x ?? margin) + topRadius - topRadius * diagonal,
      y: (firstPanel?.y ?? contentTop) + topRadius - topRadius * diagonal,
      size: flowerSize,
    },
    {
      x: lastPanel
        ? lastPanel.x + lastPanel.width - bottomRadius + bottomRadius * diagonal
        : safeWidth - margin - radius + radius * diagonal,
      y: lastPanel
        ? lastPanel.y + lastPanel.height - bottomRadius + bottomRadius * diagonal
        : contentBottom - radius + radius * diagonal,
      size: flowerSize,
    },
  ]
  return {
    width: safeWidth,
    height: safeHeight,
    panelCount,
    panels,
    gap,
    footer,
    flowers,
    strokeWidth: Math.max(3, Math.round(safeWidth * 0.0042)),
  }
}

function fitCoverRect(
  sourceWidth: number,
  sourceHeight: number,
  region: { x: number; y: number; width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(region.width / Math.max(1, sourceWidth), region.height / Math.max(1, sourceHeight))
  const width = sourceWidth * scale
  const height = sourceHeight * scale
  return {
    x: region.x + (region.width - width) / 2,
    y: region.y,
    width,
    height,
  }
}

function alignTileForContentTop(
  tile: QuoteCardImageTile,
  panel: QuoteCardPanelBox,
  strokeWidth: number,
  contentTop: number | null,
): QuoteCardImageTile {
  const safeTop = panel.y + strokeWidth + 10
  const sourceTop = tile.source.y
  const sourceBottom = tile.source.y + tile.source.height
  const minY = panel.y + panel.height - tile.dest.height
  if (contentTop === null || contentTop === undefined || contentTop < sourceTop || contentTop > sourceBottom) {
    return { ...tile, dest: { ...tile.dest, y: panel.y } }
  }
  const scale = tile.dest.height / Math.max(1, tile.source.height)
  const contentOffset = Math.max(0, contentTop - sourceTop) * scale
  // 以首个内容行（标题首行）作为锚点：上方空白多则向上裁空白，贴顶则向下平移，保证标题不进入边框裁切区。
  const desiredY = safeTop - contentOffset
  const y = Math.max(minY, Math.min(safeTop, desiredY))
  return {
    ...tile,
    dest: { ...tile.dest, y },
  }
}

/**
 * 计算每个面板的满版 cover 切片与目标矩形：水平方向始终铺满，垂直方向以文字首行安全区对齐，只从底部裁掉多余画面；
 * 双格按源图 50% 分成上下两片，避免留下左右纸色留白或裁掉顶部标题。
 */
export function quoteCardImageTiles(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  panelCount: 1 | 2,
  contentTops: Array<number | null> = [],
  bottomSourceStart: number | null = null,
  options: QuoteCardFrameOptions = {},
): QuoteCardImageTile[] {
  const safeSourceWidth = Math.max(1, sourceWidth)
  const safeSourceHeight = Math.max(1, sourceHeight)
  const layout = quoteCardFrameLayout(targetWidth, targetHeight, panelCount, options)
  if (panelCount === 1) {
    const panel = layout.panels[0]
    if (!panel) return []
    const tile: QuoteCardImageTile = {
      panelIndex: 0,
      source: { x: 0, y: 0, width: safeSourceWidth, height: safeSourceHeight },
      dest: fitCoverRect(safeSourceWidth, safeSourceHeight, panel),
    }
    return [alignTileForContentTop(tile, panel, layout.strokeWidth, contentTops[0] ?? null)]
  }
  const topPanel = layout.panels[0]
  const bottomPanel = layout.panels[1]
  if (!topPanel || !bottomPanel) return []
  const halfSourceHeight = safeSourceHeight / 2
  const topTile: QuoteCardImageTile = {
    panelIndex: 0,
    source: { x: 0, y: 0, width: safeSourceWidth, height: halfSourceHeight },
    dest: fitCoverRect(safeSourceWidth, halfSourceHeight, topPanel),
  }
  const normalizedBottomStart =
    bottomSourceStart !== null && Number.isFinite(bottomSourceStart)
      ? Math.min(safeSourceHeight - 1, Math.max(halfSourceHeight, bottomSourceStart))
      : halfSourceHeight
  const bottomSource =
    normalizedBottomStart > halfSourceHeight + 1
      ? {
          x: 0,
          y: normalizedBottomStart,
          width: safeSourceWidth,
          height: safeSourceHeight - normalizedBottomStart,
        }
      : { x: 0, y: halfSourceHeight, width: safeSourceWidth, height: halfSourceHeight }
  const bottomTile: QuoteCardImageTile = {
    panelIndex: 1,
    source: bottomSource,
    dest: fitCoverRect(bottomSource.width, bottomSource.height, bottomPanel),
  }
  return [
    alignTileForContentTop(topTile, topPanel, layout.strokeWidth, contentTops[0] ?? null),
    alignTileForContentTop(bottomTile, bottomPanel, layout.strokeWidth, contentTops[1] ?? null),
  ]
}

function strokeRoundedRect(context: QuoteFrameContext, rect: QuoteCardPanelBox): void {
  if (context.roundRect && context.stroke) {
    context.beginPath()
    context.roundRect(rect.x, rect.y, rect.width, rect.height, rect.radius)
    context.stroke()
    return
  }
  if (context.strokeRect) {
    context.strokeRect(rect.x, rect.y, rect.width, rect.height)
  }
}

function drawFlower(context: QuoteFrameContext, flower: QuoteCardFlowerBox): void {
  if (!context.arc || !context.fill) return
  context.save()
  context.fillStyle = QUOTE_CARD_FLOWER_COLOR
  for (let index = 0; index < 5; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / 5
    const x = flower.x + Math.cos(angle) * flower.size * 0.55
    const y = flower.y + Math.sin(angle) * flower.size * 0.55
    context.beginPath()
    context.arc(x, y, flower.size * 0.4, 0, Math.PI * 2)
    context.fill()
  }
  context.fillStyle = QUOTE_CARD_FLOWER_CENTER
  context.beginPath()
  context.arc(flower.x, flower.y, flower.size * 0.24, 0, Math.PI * 2)
  context.fill()
  context.restore()
}

/** 绘制落款带、面板边框和角饰；背景和图像由 applyQuoteCardFrame 负责。 */
export function drawQuoteCardFrame(
  context: QuoteFrameContext,
  width: number,
  height: number,
  panelCount: 1 | 2,
  options: QuoteCardFrameOptions = {},
): QuoteCardFrameLayout {
  const layout = quoteCardFrameLayout(width, height, panelCount, options)
  const { footer, gap } = layout
  context.save()
  if (options.includeFooter !== false) {
    context.fillStyle = QUOTE_CARD_FOOTER_COLOR
    context.fillRect(footer.x, footer.y, footer.width, footer.height)
    // 落款带顶部用 1px 低对比细线分隔，避免落款带与纸底直接相接显得生硬
    context.fillStyle = QUOTE_CARD_FOOTER_SEPARATOR_COLOR
    context.fillRect(footer.x, footer.y, footer.width, 1)
  }
  if (gap) {
    context.fillStyle = QUOTE_CARD_PAPER_COLOR
    context.fillRect(gap.x, gap.y, gap.width, gap.height)
  }
  context.strokeStyle = QUOTE_CARD_BORDER_COLOR
  context.lineWidth = layout.strokeWidth
  for (const panel of layout.panels) {
    strokeRoundedRect(context, panel)
  }
  for (const flower of layout.flowers) {
    drawFlower(context, flower)
  }
  context.restore()
  return layout
}

const browserQuoteFrameRuntime: QuoteFrameRuntime = {
  async decode(dataUrl: string): Promise<QuoteFrameBitmap> {
    const response = await fetch(dataUrl)
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) {
      throw new AppError({ kind: 'validation', message: '生成图不是有效图片' })
    }
    return createImageBitmap(blob)
  },
  createCanvas(width: number, height: number): QuoteFrameCanvas {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas as unknown as QuoteFrameCanvas
  },
  detectContentTop(bitmap: QuoteFrameBitmap, range?: QuoteContentTopRange): number | null {
    try {
      const sampleWidth = 96
      const sampleHeight = Math.max(1, Math.round((bitmap.height * sampleWidth) / Math.max(1, bitmap.width)))
      const canvas = document.createElement('canvas')
      canvas.width = sampleWidth
      canvas.height = sampleHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return null
      context.drawImage(bitmap as unknown as CanvasImageSource, 0, 0, sampleWidth, sampleHeight)
      const { data } = context.getImageData(0, 0, sampleWidth, sampleHeight)
      const channel = (index: number) => data[index] ?? 0
      const luminance = (index: number) =>
        0.299 * channel(index) + 0.587 * channel(index + 1) + 0.114 * channel(index + 2)
      const fromRatio = Math.min(1, Math.max(0, range?.fromRatio ?? 0))
      const toRatio = Math.min(1, Math.max(fromRatio, range?.toRatio ?? 1))
      const fromY = Math.min(sampleHeight - 1, Math.floor(fromRatio * sampleHeight))
      const toY = Math.min(sampleHeight, Math.max(fromY + 1, Math.ceil(toRatio * sampleHeight)))
      let red = 0
      let green = 0
      let blue = 0
      let count = 0
      const backgroundRows = Math.min(3, toY - fromY)
      for (let row = 0; row < backgroundRows; row += 1) {
        const y = fromY + row
        for (let x = 0; x < Math.min(5, sampleWidth); x += 1) {
          for (const sampleX of [x, sampleWidth - 1 - x]) {
            const index = (y * sampleWidth + sampleX) * 4
            red += channel(index)
            green += channel(index + 1)
            blue += channel(index + 2)
            count += 1
          }
        }
      }
      if (count === 0) return null
      const background: [number, number, number] = [red / count, green / count, blue / count]
      const backgroundLuminance = 0.299 * background[0] + 0.587 * background[1] + 0.114 * background[2]
      // 只对浅色纸底/白底的采样区做检测，避免深色满幅插画误判。
      if (backgroundLuminance < 175) return null
      for (let y = fromY; y < toY; y += 1) {
        let hits = 0
        for (let x = 3; x < sampleWidth - 3; x += 1) {
          const index = (y * sampleWidth + x) * 4
          const difference =
            Math.abs(channel(index) - background[0]) +
            Math.abs(channel(index + 1) - background[1]) +
            Math.abs(channel(index + 2) - background[2])
          if (difference > 90 || luminance(index) < 120) hits += 1
        }
        if (hits >= 2) return Math.round((y / sampleHeight) * bitmap.height)
      }
      return null
    } catch {
      return null
    }
  },
  detectPanelBackgroundStart(bitmap: QuoteFrameBitmap, range?: QuoteContentTopRange): number | null {
    try {
      const sampleWidth = 96
      const sampleHeight = Math.max(1, Math.round((bitmap.height * sampleWidth) / Math.max(1, bitmap.width)))
      const canvas = document.createElement('canvas')
      canvas.width = sampleWidth
      canvas.height = sampleHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return null
      context.drawImage(bitmap as unknown as CanvasImageSource, 0, 0, sampleWidth, sampleHeight)
      const { data } = context.getImageData(0, 0, sampleWidth, sampleHeight)
      const channel = (index: number) => data[index] ?? 0
      const isPaper = (x: number, y: number): boolean => {
        const index = (y * sampleWidth + x) * 4
        const r = channel(index)
        const g = channel(index + 1)
        const b = channel(index + 2)
        const spread = Math.max(r, g, b) - Math.min(r, g, b)
        return r > 225 && g > 220 && b > 205 && spread < 45
      }
      const fromRatio = Math.min(1, Math.max(0, range?.fromRatio ?? 0.5))
      const toRatio = Math.min(1, Math.max(fromRatio, range?.toRatio ?? 0.68))
      const fromY = Math.min(sampleHeight - 1, Math.floor(fromRatio * sampleHeight))
      const toY = Math.min(sampleHeight, Math.max(fromY + 1, Math.ceil(toRatio * sampleHeight)))
      for (let y = fromY; y < toY; y += 1) {
        let light = 0
        let count = 0
        for (let x = 4; x < sampleWidth - 4; x += 1) {
          count += 1
          if (isPaper(x, y)) light += 1
        }
        if (count > 0 && light / count >= 0.65) return Math.round((y / sampleHeight) * bitmap.height)
      }
      return null
    } catch {
      return null
    }
  },
}

/** 把原始生成图满版铺入 1080x1440 白底黑框卡片（按标题安全区对齐），失败明确抛错。 */
export async function applyQuoteCardFrame(
  dataUrl: string,
  panelCount: 1 | 2,
  runtime: QuoteFrameRuntime = browserQuoteFrameRuntime,
  options: QuoteCardFrameOptions = {},
): Promise<string> {
  try {
    const bitmap = await runtime.decode(dataUrl)
    try {
      if (bitmap.width <= 0 || bitmap.height <= 0) {
        throw new AppError({ kind: 'validation', message: '生成图尺寸无效' })
      }
      const width = XHS_PUBLISH_SPEC.outputWidth
      const height = XHS_PUBLISH_SPEC.outputHeight
      const canvas = runtime.createCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) {
        throw new AppError({ kind: 'validation', message: '浏览器无法创建金句卡画布' })
      }
      if (!context.roundRect || !context.clip || !context.drawImage) {
        throw new AppError({ kind: 'validation', message: '浏览器画布不支持圆角面板裁剪' })
      }
      const layout = quoteCardFrameLayout(width, height, panelCount, options)
      const detectedBottomStart =
        panelCount === 2
          ? (runtime.detectPanelBackgroundStart?.(bitmap, { fromRatio: 0.5, toRatio: 0.68 }) ?? null)
          : null
      const bottomStart =
        detectedBottomStart !== null && detectedBottomStart > bitmap.height / 2 + 2 ? detectedBottomStart : null
      const contentTops =
        panelCount === 1
          ? [runtime.detectContentTop?.(bitmap, { fromRatio: 0, toRatio: 1 }) ?? null]
          : [
              runtime.detectContentTop?.(bitmap, { fromRatio: 0, toRatio: 0.5 }) ?? null,
              runtime.detectContentTop?.(bitmap, {
                fromRatio: bottomStart === null ? 0.5 : bottomStart / bitmap.height,
                toRatio: 1,
              }) ?? null,
            ]
      const tiles = quoteCardImageTiles(
        bitmap.width,
        bitmap.height,
        width,
        height,
        panelCount,
        contentTops,
        bottomStart,
        options,
      )
      context.fillStyle = QUOTE_CARD_PAPER_COLOR
      context.fillRect(0, 0, width, height)
      for (const tile of tiles) {
        const panel = layout.panels[tile.panelIndex]
        if (!panel) continue
        context.save()
        context.beginPath()
        context.roundRect(panel.x, panel.y, panel.width, panel.height, panel.radius)
        context.clip()
        context.drawImage(
          bitmap,
          tile.source.x,
          tile.source.y,
          tile.source.width,
          tile.source.height,
          tile.dest.x,
          tile.dest.y,
          tile.dest.width,
          tile.dest.height,
        )
        context.restore()
      }
      drawQuoteCardFrame(context, width, height, panelCount, options)
      return canvas.toDataURL('image/png')
    } finally {
      bitmap.close?.()
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({
      kind: 'validation',
      message: '生成图绘制金句卡边框失败，请重新生成',
      cause: error,
    })
  }
}
