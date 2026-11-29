/**
 * 拆解图绘制：Canvas 2D，只负责把版式、图片和文字画出来。
 * 版式计算在 sheet-layout.ts；这里不做业务判断。
 */
import { GARMENT_CATEGORY_LABELS, GARMENT_EVIDENCE_LABELS } from './spec'
import type { GarmentEvidence, GarmentSpec } from './types'
import {
  planGarmentSheet,
  type GarmentSheetLayout,
  type GarmentSheetOptions,
  type SheetRect,
} from './sheet-layout'

const FONT_STACK = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'

interface Palette {
  bg: string
  panel: string
  ink: string
  ink2: string
  line: string
  accent: string
  evidence: Record<GarmentEvidence, string>
}

const PALETTES: Record<GarmentSheetOptions['theme'], Palette> = {
  light: {
    bg: '#f6f5f2',
    panel: '#ffffff',
    ink: '#1c1d1f',
    ink2: '#6b6d70',
    line: '#dedcd6',
    accent: '#2f5d50',
    evidence: { visible: '#2f7a5a', inferred: '#b07d24', assumed: '#8a8d93' },
  },
  dark: {
    bg: '#15171b',
    panel: '#1e2126',
    ink: '#f2f1ed',
    ink2: '#a1a5ac',
    line: '#2e333b',
    accent: '#8fb9a8',
    evidence: { visible: '#4f9f7a', inferred: '#c79a3e', assumed: '#7d828b' },
  },
}

export interface SheetRenderPart {
  name: string
  evidence: GarmentEvidence
  blob?: Blob
}

export interface SheetRenderInput {
  title: string
  subtitle: string
  spec: GarmentSpec
  cover?: Blob
  parts: SheetRenderPart[]
  options: GarmentSheetOptions
  createdAt: number
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let result = text
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1)
  }
  return `${result}…`
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  rect: SheetRect,
  lineHeight: number,
  maxLines: number,
): void {
  const source = text.trim()
  if (!source) return
  const lines: string[] = []
  let current = ''
  for (const char of source) {
    const next = current + char
    if (ctx.measureText(next).width > rect.w && current) {
      lines.push(current)
      current = char
      if (lines.length >= maxLines) break
    } else {
      current = next
    }
  }
  if (lines.length < maxLines && current) lines.push(current)
  if (lines.length === maxLines && (current.length > 0 || source.length > lines.join('').length)) {
    lines[maxLines - 1] = ellipsize(ctx, `${lines[maxLines - 1]}…`, rect.w)
  }
  lines.forEach((line, index) => {
    ctx.fillText(line, rect.x, rect.y + index * lineHeight + lineHeight * 0.75)
  })
}

function drawCover(ctx: CanvasRenderingContext2D, bitmap: ImageBitmap, rect: SheetRect): void {
  const scale = Math.max(rect.w / bitmap.width, rect.h / bitmap.height)
  const w = bitmap.width * scale
  const h = bitmap.height * scale
  const x = rect.x + (rect.w - w) / 2
  const y = rect.y + (rect.h - h) / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(rect.x, rect.y, rect.w, rect.h)
  ctx.clip()
  ctx.drawImage(bitmap, x, y, w, h)
  ctx.restore()
}

function drawContain(ctx: CanvasRenderingContext2D, bitmap: ImageBitmap, rect: SheetRect): void {
  const pad = 12
  const boxW = rect.w - pad * 2
  const boxH = rect.h - pad * 2
  const scale = Math.min(boxW / bitmap.width, boxH / bitmap.height)
  const w = bitmap.width * scale
  const h = bitmap.height * scale
  ctx.drawImage(bitmap, rect.x + (rect.w - w) / 2, rect.y + (rect.h - h) / 2, w, h)
}

function evidencePill(
  ctx: CanvasRenderingContext2D,
  label: string,
  color: string,
  x: number,
  y: number,
  font: string,
): void {
  ctx.font = font
  const textW = ctx.measureText(label).width
  const w = textW + 16
  const h = 22
  ctx.fillStyle = color
  rounded(ctx, x, y, w, h, 6)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + 8, y + h / 2 + 0.5)
  ctx.textBaseline = 'alphabetic'
}

function sectionTitle(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, palette: Palette): void {
  ctx.fillStyle = palette.accent
  ctx.font = `600 22px ${FONT_STACK}`
  ctx.fillText(text, x, y)
}

async function toBitmap(blob: Blob | undefined): Promise<ImageBitmap | undefined> {
  if (!blob) return undefined
  try {
    return await createImageBitmap(blob)
  } catch {
    return undefined
  }
}

function bomText(spec: GarmentSpec, column: 'fabric' | 'craft' | 'trim'): string[] {
  if (column === 'fabric') {
    return [
      ...spec.fabrics.map((item) => `面料候选：${item}`),
      spec.weight && `厚薄：${spec.weight}`,
      spec.stretch && `弹性：${spec.stretch}`,
      spec.sheen && `光泽：${spec.sheen}`,
    ].filter(Boolean) as string[]
  }
  if (column === 'craft') {
    return [
      ...spec.crafts.map((item) => `工艺：${item}`),
      ...spec.seams.map((item) => `分割线：${item}`),
    ]
  }
  return [
    ...spec.trims.map((item) => `辅料：${item}`),
    spec.lining && `里布：${spec.lining}`,
  ].filter(Boolean) as string[]
}

function drawBomColumn(
  ctx: CanvasRenderingContext2D,
  title: string,
  lines: string[],
  rect: SheetRect,
  palette: Palette,
): void {
  ctx.fillStyle = palette.ink2
  ctx.font = `600 16px ${FONT_STACK}`
  ctx.fillText(title, rect.x, rect.y)
  ctx.fillStyle = palette.ink
  ctx.font = `400 18px ${FONT_STACK}`
  lines.slice(0, 12).forEach((line, index) => {
    ctx.fillText(ellipsize(ctx, line, rect.w), rect.x, rect.y + 32 + index * 28)
  })
  if (lines.length === 0) {
    ctx.fillStyle = palette.ink2
    ctx.fillText('（未识别）', rect.x, rect.y + 32)
  }
}

function drawSheet(
  ctx: CanvasRenderingContext2D,
  layout: GarmentSheetLayout,
  input: SheetRenderInput,
  cover: ImageBitmap | undefined,
  partBitmaps: Array<ImageBitmap | undefined>,
): void {
  const palette = PALETTES[input.options.theme]
  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, layout.width, layout.height)

  // 页头
  ctx.fillStyle = palette.ink
  ctx.font = `700 44px ${FONT_STACK}`
  ctx.fillText(ellipsize(ctx, input.title, layout.title.w), layout.title.x, layout.title.y + 42)
  ctx.fillStyle = palette.ink2
  ctx.font = `400 20px ${FONT_STACK}`
  ctx.fillText(ellipsize(ctx, input.subtitle, layout.subtitle.w), layout.subtitle.x, layout.subtitle.y + 24)
  ctx.textAlign = 'right'
  const date = new Date(input.createdAt)
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  ctx.fillText(stamp, layout.header.x + layout.header.w, layout.title.y + 42)
  ctx.textAlign = 'left'

  // 主图
  ctx.fillStyle = palette.panel
  rounded(ctx, layout.cover.x, layout.cover.y, layout.cover.w, layout.cover.h, 10)
  ctx.fill()
  ctx.strokeStyle = palette.line
  ctx.lineWidth = 1
  ctx.stroke()
  if (cover) {
    drawCover(ctx, cover, layout.cover)
  } else {
    ctx.fillStyle = palette.ink2
    ctx.font = `400 20px ${FONT_STACK}`
    ctx.fillText('没有可用原图', layout.cover.x + 24, layout.cover.y + 48)
  }
  ctx.fillStyle = palette.ink2
  ctx.font = `400 17px ${FONT_STACK}`
  ctx.fillText('原始参考图', layout.coverCaption.x, layout.coverCaption.y + 16)

  // 部件网格
  layout.parts.forEach((slot, index) => {
    ctx.fillStyle = palette.panel
    rounded(ctx, slot.x, slot.y, slot.w, slot.h, 8)
    ctx.fill()
    ctx.strokeStyle = palette.line
    ctx.stroke()

    const bitmap = partBitmaps[index]
    if (bitmap) drawContain(ctx, bitmap, slot)
    else {
      ctx.fillStyle = palette.ink2
      ctx.font = `400 16px ${FONT_STACK}`
      ctx.textAlign = 'center'
      ctx.fillText('未生成', slot.x + slot.w / 2, slot.y + slot.h / 2)
      ctx.textAlign = 'left'
    }

    ctx.fillStyle = palette.ink
    ctx.font = `500 19px ${FONT_STACK}`
    const pillW = input.options.showEvidence ? 54 : 0
    ctx.fillText(ellipsize(ctx, input.parts[index].name, slot.label.w - pillW), slot.label.x, slot.label.y + 22)
    if (input.options.showEvidence) {
      const part = input.parts[index]
      evidencePill(
        ctx,
        GARMENT_EVIDENCE_LABELS[part.evidence],
        palette.evidence[part.evidence],
        slot.label.x + slot.label.w - 50,
        slot.label.y + 2,
        `500 13px ${FONT_STACK}`,
      )
    }
  })

  // 配色
  const colorsRect = layout.colors
  if (colorsRect) {
    sectionTitle(ctx, '配色', colorsRect.x, colorsRect.y + 22, palette)
    const swatch = 52
    input.spec.colors.slice(0, 6).forEach((color, index) => {
      const x = colorsRect.x + index * 220
      const y = colorsRect.y + 42
      ctx.fillStyle = color.hex
      rounded(ctx, x, y, swatch, swatch, 8)
      ctx.fill()
      ctx.strokeStyle = palette.line
      ctx.stroke()
      ctx.fillStyle = palette.ink
      ctx.font = `500 17px ${FONT_STACK}`
      ctx.fillText(ellipsize(ctx, color.name, 140), x + swatch + 12, y + 20)
      ctx.fillStyle = palette.ink2
      ctx.font = `400 14px ${FONT_STACK}`
      ctx.fillText(color.hex.toUpperCase(), x + swatch + 12, y + 40)
      if (color.area) ctx.fillText(ellipsize(ctx, color.area, 140), x + swatch + 12, y + 56)
    })
    if (input.spec.colors.length === 0) {
      ctx.fillStyle = palette.ink2
      ctx.font = `400 17px ${FONT_STACK}`
      ctx.fillText('（未识别配色）', colorsRect.x, colorsRect.y + 72)
    }
  }

  // 面料 / 工艺 / 辅料
  if (layout.bom) {
    sectionTitle(ctx, '面料 / 工艺 / 辅料', layout.bom.x, layout.bom.y + 22, palette)
    const columns: Array<['fabric' | 'craft' | 'trim', string]> = [
      ['fabric', '面料'],
      ['craft', '工艺'],
      ['trim', '辅料'],
    ]
    columns.forEach(([key, title], index) => {
      drawBomColumn(ctx, title, bomText(input.spec, key), layout.bomColumns[index], palette)
    })
    if (input.options.showUnknowns && input.spec.unknowns.length > 0) {
      ctx.fillStyle = palette.ink2
      ctx.font = `500 16px ${FONT_STACK}`
      const text = `待确认：${input.spec.unknowns.slice(0, 6).join('；')}`
      drawLines(ctx, text, { x: layout.bom.x, y: layout.bom.y + layout.bom.h - 58, w: layout.bom.w, h: 48 }, 24, 2)
    }
  }

  // 页脚
  ctx.strokeStyle = palette.line
  ctx.beginPath()
  ctx.moveTo(layout.footer.x, layout.footer.y - 18)
  ctx.lineTo(layout.footer.x + layout.footer.w, layout.footer.y - 18)
  ctx.stroke()
  ctx.fillStyle = palette.ink2
  ctx.font = `400 16px ${FONT_STACK}`
  const note =
    '本图为图像推断的拆解示意，不是生产纸样；尺寸、成分、克重与工艺参数需人工复核。'
  ctx.fillText(note, layout.footer.x, layout.footer.y + 8)
  const tail = [
    input.spec.summary,
    layout.overflow > 0 ? `另有 ${layout.overflow} 个部件未展示` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  if (tail) ctx.fillText(ellipsize(ctx, tail, layout.footer.w), layout.footer.x, layout.footer.y + 38)
}

export async function renderGarmentSheet(input: SheetRenderInput): Promise<Blob> {
  const layout = planGarmentSheet(input.parts.length, input.options)
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建画布')

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready
    } catch {
      /* 字体加载失败时退回系统字体 */
    }
  }

  const cover = await toBitmap(input.cover)
  const partBitmaps = await Promise.all(input.parts.map((part) => toBitmap(part.blob)))
  drawSheet(ctx, layout, input, cover, partBitmaps)
  cover?.close()
  partBitmaps.forEach((bitmap) => bitmap?.close())

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('导出拆解图失败'))
    }, 'image/png')
  })
}

/** 下载文件名：品类 + 日期，避免中文标点 */
export function garmentSheetFilename(spec: GarmentSpec | undefined, now = Date.now()): string {
  const category = spec ? GARMENT_CATEGORY_LABELS[spec.category] : '服装'
  const date = new Date(now)
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  return `拆解图-${category.replace(/\s+/g, '')}-${stamp}.png`
}
