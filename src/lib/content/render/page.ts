/**
 * 1080×1440 成页渲染：预览和导出共用同一套坐标、字体和裁切。
 * 绘制是同步的；调用方需要先等 document.fonts.load 完成，否则会退回系统字体。
 */

import { AppError } from '../../errors.ts'
import { CONTENT_PAGE_HEIGHT, CONTENT_PAGE_WIDTH } from '../constants.ts'
import type { ContentPage, Template, TextBlock } from '../types.ts'
import { layoutTextBlock } from './layout.ts'
import { blockColor, blockFontFamily } from './template.ts'

/** 按 panelId 或 imageId 索引已解码的图片；缺失时画占位。 */
export type PageRenderImages = Record<string, HTMLImageElement | null | undefined>

const RADIUS = 28
const BORDER_WIDTH = 8
const OUTER_BORDER = 6
const OUTER_INSET = 14
const PLACEHOLDER_BG = '#fffdf7'
const PLACEHOLDER_DASH = '#c9c4b4'
const PLACEHOLDER_TEXT = '#9a9585'
const PLACEHOLDER_FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'

const GENERIC_FAMILIES = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui'])

function fontStack(family: string): string {
  const clean = family.trim().replace(/"/g, '')
  const generic = GENERIC_FAMILIES.has(clean.toLowerCase())
  const primary = clean ? (generic ? `${clean}, ` : `"${clean}", `) : ''
  return `${primary}"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`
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
  if (image.width <= 0 || image.height <= 0) return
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
  ctx.strokeStyle = PLACEHOLDER_DASH
  ctx.lineWidth = 3
  ctx.setLineDash([18, 14])
  roundRectPath(ctx, x + 32, y + 32, width - 64, height - 64, 20)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = PLACEHOLDER_TEXT
  ctx.font = `36px ${PLACEHOLDER_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`第 ${index} 格待生成`, x + width / 2, y + height / 2)
  ctx.restore()
}

function textFamily(block: TextBlock, template: Template, titleFamily: string): string {
  if (block.role === 'title' || block.role === 'emphasis') {
    return titleFamily.trim() || blockFontFamily(block, template)
  }
  return blockFontFamily(block, template)
}

function drawBlock(ctx: CanvasRenderingContext2D, block: TextBlock, template: Template, titleFamily: string): void {
  const content = block.content.trim()
  if (!content) return

  const family = textFamily(block, template, titleFamily)
  const stack = fontStack(family)
  const measure = (text: string, size: number) => {
    ctx.font = `${size}px ${stack}`
    return ctx.measureText(text).width
  }
  const layout = layoutTextBlock(block, measure)
  if (layout.lines.length === 0) return

  ctx.save()
  ctx.font = `${layout.fontSize}px ${stack}`
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(3, Math.round(layout.fontSize * (block.role === 'title' ? 0.14 : 0.1)))
  ctx.strokeStyle = template.tokens.paperColor
  ctx.fillStyle = blockColor(block, template)

  layout.lines.forEach((line, index) => {
    const lineWidth = ctx.measureText(line).width
    let x = block.x
    if (block.align === 'center') x = block.x + (block.width - lineWidth) / 2
    else if (block.align === 'right') x = block.x + block.width - lineWidth
    const y = block.y + index * layout.lineHeightPx
    // 底边超出的行直接跳过，避免压到下一格。
    if (y + layout.fontSize > block.y + block.height + 0.5) return
    ctx.strokeText(line, x, y)
    ctx.fillText(line, x, y)
  })
  ctx.restore()
}

function panelImage(page: ContentPage, panelIndex: number, images: PageRenderImages): HTMLImageElement | null {
  const panel = page.panels.find((item) => item.index === panelIndex)
  const byPanel = panel ? images[panel.id] : undefined
  if (byPanel) return byPanel
  if (panel?.selectedImageId) return images[panel.selectedImageId] ?? null
  return null
}

/**
 * 渲染整页。page.textBlocks 为空时只画背景和占位，不做隐式补文案；
 * 预览/导出组件先用模板生成 textBlocks 再传进来。
 */
export function renderContentPage(
  canvas: HTMLCanvasElement,
  page: ContentPage,
  template: Template,
  images: PageRenderImages,
  fontFamily: string,
): void {
  canvas.width = CONTENT_PAGE_WIDTH
  canvas.height = CONTENT_PAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = template.tokens.paperColor
  ctx.fillRect(0, 0, CONTENT_PAGE_WIDTH, CONTENT_PAGE_HEIGHT)

  const drawn = new Set<string>()
  const panels = [...template.panels].sort((a, b) => a.index - b.index)

  for (const slot of panels) {
    const pagePanel = page.panels.find((item) => item.index === slot.index)
    const panelId = pagePanel?.id ?? slot.id
    const blocks = page.textBlocks.filter((block) => block.panelId === panelId || block.panelId === slot.id)
    for (const block of blocks) drawn.add(block.id)

    ctx.save()
    roundRectPath(ctx, slot.x, slot.y, slot.width, slot.height, RADIUS)
    ctx.clip()
    ctx.fillStyle = PLACEHOLDER_BG
    ctx.fillRect(slot.x, slot.y, slot.width, slot.height)
    const image = panelImage(page, slot.index, images)
    if (image) {
      drawCover(ctx, image, slot.x, slot.y, slot.width, slot.height)
    } else {
      drawPlaceholder(ctx, slot.x, slot.y, slot.width, slot.height, slot.index + 1)
    }
    ctx.restore()

    ctx.save()
    roundRectPath(ctx, slot.x, slot.y, slot.width, slot.height, RADIUS)
    ctx.clip()
    for (const block of blocks) drawBlock(ctx, block, template, fontFamily)
    ctx.restore()

    ctx.save()
    roundRectPath(ctx, slot.x, slot.y, slot.width, slot.height, RADIUS)
    ctx.lineWidth = BORDER_WIDTH
    ctx.strokeStyle = template.tokens.panelBorderColor
    ctx.stroke()
    ctx.restore()
  }

  // 不属于任何格子的文字块画在页面层，裁到内边框以内。
  ctx.save()
  roundRectPath(
    ctx,
    OUTER_INSET,
    OUTER_INSET,
    CONTENT_PAGE_WIDTH - OUTER_INSET * 2,
    CONTENT_PAGE_HEIGHT - OUTER_INSET * 2,
    RADIUS - 2,
  )
  ctx.clip()
  for (const block of page.textBlocks) {
    if (!drawn.has(block.id)) drawBlock(ctx, block, template, fontFamily)
  }
  ctx.restore()

  ctx.save()
  roundRectPath(
    ctx,
    OUTER_INSET,
    OUTER_INSET,
    CONTENT_PAGE_WIDTH - OUTER_INSET * 2,
    CONTENT_PAGE_HEIGHT - OUTER_INSET * 2,
    RADIUS - 2,
  )
  ctx.lineWidth = OUTER_BORDER
  ctx.strokeStyle = template.tokens.panelBorderColor
  ctx.stroke()
  ctx.restore()
}

/** 导出用：离屏渲染成 PNG 字节，文件路径由导出模块统一命名。 */
export async function renderContentPageToPng(
  page: ContentPage,
  template: Template,
  images: PageRenderImages,
  fontFamily: string,
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  renderContentPage(canvas, page, template, images, fontFamily)
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })
  if (!blob) {
    throw new AppError({ kind: 'unknown', message: '画布导出失败：浏览器没有生成 PNG' })
  }
  return new Uint8Array(await blob.arrayBuffer())
}
