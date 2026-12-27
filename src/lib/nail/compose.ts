/** 美甲合成卡渲染：尺寸卡、粘贴步骤卡、定制规格卡和品牌卡都用 Canvas 画文字，避免图片模型写错字。 */

import { AppError } from '../errors.ts'
import { containImageRect } from '../image-data.ts'
import {
  buildNailApplyGuideLayout,
  buildNailBrandCardLayout,
  buildNailSizeGuideLayout,
  buildNailSpecCardLayout,
  NAIL_CARD_COLORS,
  type NailCardRect,
} from './layout.ts'
import { nailLengthEnLabel, nailShapeEnLabel, nailSizeSystemEnLabel } from './presets.ts'
import type { NailDraft, NailSlot } from './types.ts'

export type NailCompositeSlot = 'size-guide' | 'apply-guide' | 'whats-included' | 'brand-card' | 'spec-card'

export function isNailCompositeSlot(slot: NailSlot): slot is NailCompositeSlot {
  return (
    slot === 'size-guide' ||
    slot === 'apply-guide' ||
    slot === 'whats-included' ||
    slot === 'brand-card' ||
    slot === 'spec-card'
  )
}

const FONT_FAMILY = '"Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'

function setFont(ctx: CanvasRenderingContext2D, size: number, weight = 500): void {
  ctx.font = `${weight} ${Math.max(10, Math.round(size))}px ${FONT_FAMILY}`
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function fillRoundRect(ctx: CanvasRenderingContext2D, rect: NailCardRect, color: string, radius = 0): void {
  ctx.fillStyle = color
  if (radius <= 0) {
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height)
    return
  }
  roundedRectPath(ctx, rect.x, rect.y, rect.width, rect.height, radius)
  ctx.fill()
}

function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  rect: NailCardRect,
  color: string,
  lineWidth: number,
  radius = 0,
): void {
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  if (radius <= 0) {
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height)
    return
  }
  roundedRectPath(ctx, rect.x, rect.y, rect.width, rect.height, radius)
  ctx.stroke()
}

function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return ''
  if (ctx.measureText(text).width <= maxWidth) return text
  const chars = Array.from(text)
  let low = 0
  let high = chars.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    const candidate = `${chars.slice(0, mid).join('')}…`
    if (ctx.measureText(candidate).width <= maxWidth) low = mid
    else high = mid - 1
  }
  return low <= 0 ? '…' : `${chars.slice(0, low).join('')}…`
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  input: {
    size: number
    color: string
    weight?: number
    align?: CanvasTextAlign
    maxWidth?: number
  },
): void {
  setFont(ctx, input.size, input.weight ?? 500)
  ctx.fillStyle = input.color
  ctx.textAlign = input.align ?? 'left'
  ctx.textBaseline = 'middle'
  const value = input.maxWidth ? truncateToWidth(ctx, text, input.maxWidth) : text
  ctx.fillText(value, x, y)
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  if (!text.trim() || maxWidth <= 0 || maxLines <= 0) return []
  const lines: string[] = []
  const paragraphs = text.split(/\n+/)
  for (const paragraph of paragraphs) {
    const chars = Array.from(paragraph.trim())
    let line = ''
    for (const char of chars) {
      const next = line + char
      if (ctx.measureText(next).width <= maxWidth || line.length === 0) {
        line = next
      } else {
        lines.push(line)
        line = char
        if (lines.length >= maxLines) break
      }
    }
    if (lines.length >= maxLines) break
    if (line) lines.push(line)
    if (lines.length >= maxLines) break
  }
  if (lines.length > maxLines) lines.length = maxLines
  const hasMore = lines.length === maxLines && text.length > lines.join('').length
  const last = lines[maxLines - 1]
  if (hasMore && last !== undefined) {
    lines[maxLines - 1] = truncateToWidth(ctx, `${last}…`, maxWidth)
  }
  return lines
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  rect: NailCardRect,
  input: {
    size: number
    color: string
    weight?: number
    lineHeight?: number
    maxLines?: number
    align?: CanvasTextAlign
    startY?: number
  },
): void {
  setFont(ctx, input.size, input.weight ?? 500)
  const lineHeight = input.lineHeight ?? Math.round(input.size * 1.45)
  const maxLines = input.maxLines ?? Math.max(1, Math.floor(rect.height / lineHeight))
  const lines = wrapText(ctx, text, rect.width, maxLines)
  ctx.fillStyle = input.color
  ctx.textAlign = input.align ?? 'left'
  ctx.textBaseline = 'middle'
  const startY = input.startY ?? rect.y + lineHeight / 2
  lines.forEach((line, index) => {
    ctx.fillText(line, input.align === 'center' ? rect.x + rect.width / 2 : rect.x, startY + index * lineHeight)
  })
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new AppError({ kind: 'validation', message: '合成卡读取设计图失败' }))
    image.src = dataUrl
  })
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  rect: NailCardRect,
  radius: number,
): void {
  fillRoundRect(ctx, rect, NAIL_CARD_COLORS.panel, radius)
  strokeRoundRect(ctx, rect, NAIL_CARD_COLORS.line, 2, radius)
  if (!image) return
  const inset = Math.max(12, Math.round(Math.min(rect.width, rect.height) * 0.05))
  const inner = {
    x: rect.x + inset,
    y: rect.y + inset,
    width: Math.max(1, rect.width - inset * 2),
    height: Math.max(1, rect.height - inset * 2),
  }
  const fit = containImageRect(image.naturalWidth, image.naturalHeight, inner.width, inner.height)
  ctx.save()
  roundedRectPath(ctx, inner.x, inner.y, inner.width, inner.height, Math.max(0, radius - inset * 0.3))
  ctx.clip()
  ctx.drawImage(image, inner.x + fit.x, inner.y + fit.y, fit.width, fit.height)
  ctx.restore()
}

export function parseNailSizes(value: string): string[] {
  return value
    .split(/[\s,，/|;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 5)
}

export function fingerLabels(): string[] {
  return ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']
}

export function applySteps(): Array<{ title: string; body: string }> {
  return [
    { title: 'Clean & dry', body: 'Wash hands, push back cuticles, and remove oil and moisture.' },
    {
      title: 'Match sizes',
      body: 'Match each nail width; when between sizes, choose the larger one and gently file edges.',
    },
    { title: 'Press & hold', body: 'Apply adhesive tabs or glue, then press from cuticle to tip for 10-15 seconds.' },
    { title: 'Wear & remove', body: 'Avoid water for the first hour. Soak in warm water before gently removing.' },
  ]
}

function drawCardHeader(
  ctx: CanvasRenderingContext2D,
  layout: { width: number; header: NailCardRect; title: string; subtitle: string },
): void {
  const titleSize = Math.round(layout.width * 0.042)
  const subtitleSize = Math.round(layout.width * 0.021)
  drawText(ctx, layout.title, layout.header.x, layout.header.y + layout.header.height * 0.42, {
    size: titleSize,
    color: NAIL_CARD_COLORS.ink,
    weight: 700,
    maxWidth: layout.header.width,
  })
  drawText(ctx, layout.subtitle, layout.header.x, layout.header.y + layout.header.height * 0.76, {
    size: subtitleSize,
    color: NAIL_CARD_COLORS.muted,
    weight: 500,
    maxWidth: layout.header.width,
  })
  ctx.strokeStyle = NAIL_CARD_COLORS.line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(layout.header.x, layout.header.y + layout.header.height)
  ctx.lineTo(layout.header.x + layout.header.width, layout.header.y + layout.header.height)
  ctx.stroke()
}

function drawCardFooter(ctx: CanvasRenderingContext2D, width: number, footer: NailCardRect, text: string): void {
  ctx.strokeStyle = NAIL_CARD_COLORS.line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(footer.x, footer.y)
  ctx.lineTo(footer.x + footer.width, footer.y)
  ctx.stroke()
  drawText(ctx, text, footer.x, footer.y + footer.height * 0.55, {
    size: Math.round(width * 0.019),
    color: NAIL_CARD_COLORS.muted,
    weight: 500,
    maxWidth: footer.width,
  })
}

export function sizeGuideText(draft: NailDraft): {
  title: string
  subtitle: string
  meta: Array<{ label: string; value: string }>
  rows: Array<{ label: string; value: string }>
  footer: string
} {
  const parsed = parseNailSizes(draft.spec.sizes)
  return {
    title: 'SIZE & SHAPE GUIDE',
    subtitle: [draft.brand, draft.sku].filter(Boolean).join(' · ') || 'Press-on nail sizing reference',
    meta: [
      { label: 'SHAPE', value: nailShapeEnLabel(draft.spec.shape) },
      { label: 'LENGTH', value: nailLengthEnLabel(draft.spec.length) },
      { label: 'SIZE', value: nailSizeSystemEnLabel(draft.spec.sizeSystem) },
    ],
    rows: fingerLabels().map((label, index) => ({
      label,
      value: parsed[index] ?? '—',
    })),
    footer: 'Measure the widest part of each nail and match the five sizes.',
  }
}

export interface NailInfoCardText {
  title: string
  subtitle: string
  meta: Array<{ label: string; value: string }>
  rows: Array<{ label: string; value: string }>
  footer: string
}

export function whatsIncludedText(draft: NailDraft): NailInfoCardText {
  return {
    title: "WHAT'S INCLUDED",
    subtitle: [draft.brand, draft.sku].filter(Boolean).join(' · ') || 'Your complete press-on nail kit',
    meta: [
      { label: 'KIT', value: '5 items' },
      { label: 'NAILS', value: '10 pcs' },
    ],
    rows: [
      { label: 'Press-on nails', value: '10 pcs' },
      { label: 'Adhesive tabs', value: '24 pcs' },
      { label: 'Mini nail file', value: '1 pc' },
      { label: 'Cuticle stick', value: '1 pc' },
      { label: 'Storage box', value: '1 pc' },
    ],
    footer: 'Everything you need for a salon-quality manicure at home.',
  }
}

function drawInfoCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  image: HTMLImageElement | null,
  content: NailInfoCardText,
): void {
  const layout = buildNailSizeGuideLayout({
    width,
    height,
    title: content.title,
    subtitle: content.subtitle,
    meta: content.meta,
    rows: content.rows,
    footer: content.footer,
  })
  drawCardHeader(ctx, layout)
  drawImageContain(ctx, image, layout.product, Math.round(width * 0.025))

  const metaSize = Math.round(width * 0.023)
  const metaLabelSize = Math.round(width * 0.016)
  const itemHeight = layout.meta.height / Math.max(1, layout.metaItems.length)
  layout.metaItems.forEach((item, index) => {
    const y = layout.meta.y + index * itemHeight
    drawText(ctx, item.label, layout.meta.x, y + itemHeight * 0.28, {
      size: metaLabelSize,
      color: NAIL_CARD_COLORS.muted,
      weight: 600,
      maxWidth: layout.meta.width,
    })
    drawText(ctx, item.value, layout.meta.x, y + itemHeight * 0.67, {
      size: metaSize,
      color: NAIL_CARD_COLORS.ink,
      weight: 600,
      maxWidth: layout.meta.width,
    })
  })

  layout.rows.forEach((row, index) => {
    const radius = Math.round(row.height * 0.28)
    fillRoundRect(ctx, row, index % 2 === 0 ? NAIL_CARD_COLORS.panel : NAIL_CARD_COLORS.accentSoft, radius)
    strokeRoundRect(ctx, row, NAIL_CARD_COLORS.line, 1.5, radius)
    const centerY = row.y + row.height / 2
    drawText(ctx, row.label, row.x + row.height * 0.35, centerY, {
      size: Math.round(width * 0.021),
      color: NAIL_CARD_COLORS.ink,
      weight: 600,
      maxWidth: row.width * 0.55,
    })
    drawText(ctx, row.value, row.x + row.width - row.height * 0.35, centerY, {
      size: Math.round(width * 0.022),
      color: NAIL_CARD_COLORS.accent,
      weight: 700,
      align: 'right',
      maxWidth: row.width * 0.35,
    })
  })
  drawCardFooter(ctx, width, layout.footer, layout.footerText)
}

function drawSizeGuide(
  ctx: CanvasRenderingContext2D,
  draft: NailDraft,
  width: number,
  height: number,
  image: HTMLImageElement | null,
): void {
  drawInfoCard(ctx, width, height, image, sizeGuideText(draft))
}

function drawWhatsIncluded(
  ctx: CanvasRenderingContext2D,
  draft: NailDraft,
  width: number,
  height: number,
  image: HTMLImageElement | null,
): void {
  drawInfoCard(ctx, width, height, image, whatsIncludedText(draft))
}

function drawApplyGuide(ctx: CanvasRenderingContext2D, _draft: NailDraft, width: number, height: number): void {
  const layout = buildNailApplyGuideLayout({
    width,
    height,
    title: 'HOW TO APPLY',
    subtitle: '4 easy steps for a secure, natural fit',
    steps: applySteps(),
    footer: 'Tip: use adhesive tabs first to test the fit.',
  })
  drawCardHeader(ctx, layout)
  for (const step of layout.steps) {
    const radius = Math.round(width * 0.022)
    fillRoundRect(ctx, step, NAIL_CARD_COLORS.panel, radius)
    strokeRoundRect(ctx, step, NAIL_CARD_COLORS.line, 2, radius)
    const circleSize = Math.round(Math.min(step.width, step.height) * 0.22)
    const circleX = step.x + step.height * 0.18
    const circleY = step.y + step.height * 0.28
    ctx.fillStyle = NAIL_CARD_COLORS.accent
    ctx.beginPath()
    ctx.arc(circleX + circleSize / 2, circleY + circleSize / 2, circleSize / 2, 0, Math.PI * 2)
    ctx.fill()
    drawText(ctx, String(step.number), circleX + circleSize / 2, circleY + circleSize / 2 + 1, {
      size: Math.round(circleSize * 0.5),
      color: NAIL_CARD_COLORS.white,
      weight: 700,
      align: 'center',
    })
    const textX = step.x + step.height * 0.18 + circleSize + Math.round(width * 0.018)
    const textWidth = step.x + step.width - textX - Math.round(width * 0.03)
    drawText(ctx, step.title, textX, step.y + step.height * 0.28, {
      size: Math.round(width * 0.023),
      color: NAIL_CARD_COLORS.ink,
      weight: 700,
      maxWidth: textWidth,
    })
    const bodyTop = step.y + step.height * 0.42
    drawWrappedText(
      ctx,
      step.body,
      { x: textX, y: bodyTop, width: textWidth, height: step.height * 0.46 },
      {
        size: Math.round(width * 0.019),
        color: NAIL_CARD_COLORS.muted,
        weight: 500,
        lineHeight: Math.round(width * 0.028),
        maxLines: 3,
      },
    )
  }
  drawCardFooter(ctx, width, layout.footer, layout.footerText)
}

export function draftSpecRows(draft: NailDraft): Array<{ label: string; value: string }> {
  const rows = [
    { label: 'Shape', value: nailShapeEnLabel(draft.spec.shape) },
    { label: 'Length', value: nailLengthEnLabel(draft.spec.length) },
    {
      label: 'Size',
      value: `${nailSizeSystemEnLabel(draft.spec.sizeSystem)}${draft.spec.sizes.trim() ? ` · ${draft.spec.sizes.trim()}` : ''}`,
    },
    { label: 'Palette', value: draft.spec.palette.trim() || '—' },
    { label: 'Style', value: draft.spec.style.trim() || '—' },
    { label: 'Decor', value: draft.spec.decorations.trim() || '—' },
  ]
  return rows.map((row) => ({ label: row.label, value: row.value || '—' }))
}

function drawSpecCard(
  ctx: CanvasRenderingContext2D,
  draft: NailDraft,
  width: number,
  height: number,
  image: HTMLImageElement | null,
): void {
  const notes = [draft.spec.notes.trim(), draft.designPrompt.trim()].filter(Boolean).join('\n')
  const layout = buildNailSpecCardLayout({
    width,
    height,
    title: 'CUSTOM NAIL SPEC',
    subtitle: [draft.brand, draft.sku].filter(Boolean).join(' · ') || 'Confirm design and sizing before production',
    rows: draftSpecRows(draft),
    notes: notes || 'No extra notes',
    footer: 'Please confirm these details before production.',
  })
  drawCardHeader(ctx, layout)
  drawImageContain(ctx, image, layout.product, Math.round(width * 0.025))

  for (const row of layout.rows) {
    const radius = Math.round(width * 0.015)
    fillRoundRect(ctx, row, NAIL_CARD_COLORS.panel, radius)
    strokeRoundRect(ctx, row, NAIL_CARD_COLORS.line, 1.5, radius)
    drawText(ctx, row.label, row.x + row.height * 0.25, row.y + row.height * 0.32, {
      size: Math.round(width * 0.015),
      color: NAIL_CARD_COLORS.muted,
      weight: 600,
      maxWidth: row.width - row.height * 0.5,
    })
    drawText(ctx, row.value, row.x + row.height * 0.25, row.y + row.height * 0.68, {
      size: Math.round(width * 0.019),
      color: NAIL_CARD_COLORS.ink,
      weight: 600,
      maxWidth: row.width - row.height * 0.5,
    })
  }

  const notesRadius = Math.round(width * 0.015)
  fillRoundRect(ctx, layout.notes, NAIL_CARD_COLORS.accentSoft, notesRadius)
  drawText(ctx, 'NOTES', layout.notes.x + layout.notes.height * 0.22, layout.notes.y + layout.notes.height * 0.32, {
    size: Math.round(width * 0.015),
    color: NAIL_CARD_COLORS.muted,
    weight: 600,
    maxWidth: layout.notes.width - layout.notes.height * 0.44,
  })
  drawWrappedText(
    ctx,
    layout.notesText,
    {
      x: layout.notes.x + layout.notes.height * 0.22,
      y: layout.notes.y + layout.notes.height * 0.48,
      width: layout.notes.width - layout.notes.height * 0.44,
      height: layout.notes.height * 0.44,
    },
    {
      size: Math.round(width * 0.018),
      color: NAIL_CARD_COLORS.ink,
      weight: 500,
      lineHeight: Math.round(width * 0.026),
      maxLines: 2,
    },
  )
  drawCardFooter(ctx, width, layout.footer, layout.footerText)
}

function drawBrandCard(
  ctx: CanvasRenderingContext2D,
  draft: NailDraft,
  width: number,
  height: number,
  image: HTMLImageElement | null,
): void {
  const layout = buildNailBrandCardLayout({
    width,
    height,
    brand: draft.brand.trim() || draft.name.trim() || 'PRESS-ON NAILS',
    tagline: draft.sku.trim() ? `SKU ${draft.sku.trim()}` : 'Handmade press-on nails',
    footer: 'Thank you for choosing handmade press-on nails.',
  })
  drawText(
    ctx,
    layout.brandText,
    layout.brand.x + layout.brand.width / 2,
    layout.brand.y + layout.brand.height * 0.55,
    {
      size: Math.round(width * 0.058),
      color: NAIL_CARD_COLORS.ink,
      weight: 700,
      align: 'center',
      maxWidth: layout.brand.width,
    },
  )
  drawText(
    ctx,
    layout.taglineText,
    layout.tagline.x + layout.tagline.width / 2,
    layout.tagline.y + layout.tagline.height * 0.45,
    {
      size: Math.round(width * 0.022),
      color: NAIL_CARD_COLORS.muted,
      weight: 500,
      align: 'center',
      maxWidth: layout.tagline.width,
    },
  )
  drawImageContain(ctx, image, layout.product, Math.round(width * 0.04))
  drawCardFooter(ctx, width, layout.footer, layout.footerText)
}

/** 渲染一张合成卡并返回 PNG data URL。 */
export async function composeNailCard(input: {
  draft: NailDraft
  slot: NailCompositeSlot
  designDataUrl?: string
  width?: number
  height?: number
}): Promise<string> {
  const plan = input.draft.plans.find((item) => item.slot === input.slot)
  const width = Math.max(320, Math.round(input.width ?? plan?.width ?? 1080))
  const height = Math.max(320, Math.round(input.height ?? plan?.height ?? 1080))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AppError({ kind: 'unknown', message: '当前浏览器不支持 Canvas' })
  ctx.fillStyle = NAIL_CARD_COLORS.paper
  ctx.fillRect(0, 0, width, height)
  const image = input.designDataUrl ? await loadImage(input.designDataUrl) : null
  switch (input.slot) {
    case 'size-guide':
      drawSizeGuide(ctx, input.draft, width, height, image)
      break
    case 'apply-guide':
      drawApplyGuide(ctx, input.draft, width, height)
      break
    case 'whats-included':
      drawWhatsIncluded(ctx, input.draft, width, height, image)
      break
    case 'brand-card':
      drawBrandCard(ctx, input.draft, width, height, image)
      break
    case 'spec-card':
      drawSpecCard(ctx, input.draft, width, height, image)
      break
  }
  return canvas.toDataURL('image/png')
}
