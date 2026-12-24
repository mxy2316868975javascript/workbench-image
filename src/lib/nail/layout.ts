/** 美甲合成卡的纯布局计算，不依赖 Canvas，方便 Node 测试。 */

export const NAIL_CARD_COLORS = {
  paper: '#fbf7f0',
  panel: '#fffdf9',
  ink: '#1f1a17',
  muted: '#6f655d',
  line: '#ddd3c6',
  accent: '#c98b7a',
  accentSoft: '#f4e3dc',
  white: '#ffffff',
} as const

export interface NailCardRect {
  x: number
  y: number
  width: number
  height: number
}

export interface NailCardLabelValue {
  label: string
  value: string
}

export interface NailSizeGuideLayout {
  width: number
  height: number
  padding: number
  title: string
  subtitle: string
  header: NailCardRect
  product: NailCardRect
  meta: NailCardRect
  metaItems: NailCardLabelValue[]
  rows: Array<NailCardRect & NailCardLabelValue>
  footer: NailCardRect
  footerText: string
}

export function buildNailSizeGuideLayout(input: {
  width: number
  height: number
  title: string
  subtitle: string
  meta: NailCardLabelValue[]
  rows: NailCardLabelValue[]
  footer: string
}): NailSizeGuideLayout {
  const width = Math.max(320, Math.round(input.width))
  const height = Math.max(320, Math.round(input.height))
  const padding = Math.round(Math.min(width, height) * 0.07)
  const gap = Math.max(12, Math.round(padding * 0.35))
  const headerHeight = Math.round(height * 0.14)
  const footerHeight = Math.round(height * 0.075)
  const header = { x: padding, y: padding, width: width - padding * 2, height: headerHeight }
  const footer = {
    x: padding,
    y: height - padding - footerHeight,
    width: width - padding * 2,
    height: footerHeight,
  }
  const contentTop = header.y + header.height + gap
  const contentBottom = footer.y - gap
  const productSize = Math.max(
    120,
    Math.round(Math.min((width - padding * 2 - gap) * 0.42, (contentBottom - contentTop) * 0.44)),
  )
  const product = { x: padding, y: contentTop, width: productSize, height: productSize }
  const metaX = product.x + product.width + gap
  const meta = {
    x: metaX,
    y: contentTop,
    width: Math.max(1, width - padding - metaX),
    height: productSize,
  }
  const rowsTop = contentTop + productSize + gap
  const rowCount = Math.max(1, input.rows.length)
  const rowGap = Math.max(4, Math.round(gap * 0.25))
  const rowHeight = Math.max(24, Math.floor((contentBottom - rowsTop - rowGap * (rowCount - 1)) / rowCount))
  const rows = input.rows.map((row, index) => ({
    x: padding,
    y: rowsTop + index * (rowHeight + rowGap),
    width: width - padding * 2,
    height: rowHeight,
    label: row.label,
    value: row.value,
  }))
  return {
    width,
    height,
    padding,
    title: input.title,
    subtitle: input.subtitle,
    header,
    product,
    meta,
    metaItems: input.meta,
    rows,
    footer,
    footerText: input.footer,
  }
}

export interface NailApplyStepLayout extends NailCardRect {
  number: number
  title: string
  body: string
}

export interface NailApplyGuideLayout {
  width: number
  height: number
  padding: number
  title: string
  subtitle: string
  header: NailCardRect
  steps: NailApplyStepLayout[]
  footer: NailCardRect
  footerText: string
}

export function buildNailApplyGuideLayout(input: {
  width: number
  height: number
  title: string
  subtitle: string
  steps: Array<{ title: string; body: string }>
  footer: string
}): NailApplyGuideLayout {
  const width = Math.max(320, Math.round(input.width))
  const height = Math.max(320, Math.round(input.height))
  const padding = Math.round(Math.min(width, height) * 0.07)
  const gap = Math.max(12, Math.round(padding * 0.35))
  const headerHeight = Math.round(height * 0.14)
  const footerHeight = Math.round(height * 0.075)
  const header = { x: padding, y: padding, width: width - padding * 2, height: headerHeight }
  const footer = {
    x: padding,
    y: height - padding - footerHeight,
    width: width - padding * 2,
    height: footerHeight,
  }
  const contentTop = header.y + header.height + gap
  const contentBottom = footer.y - gap
  const stepGap = Math.max(10, Math.round(gap * 0.45))
  const columns = 2
  const rowCount = Math.max(1, Math.ceil(input.steps.length / columns))
  const widthPerCard = Math.floor((width - padding * 2 - stepGap * (columns - 1)) / columns)
  const heightPerCard = Math.floor((contentBottom - contentTop - stepGap * (rowCount - 1)) / rowCount)
  const steps = input.steps.map((step, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    return {
      x: padding + column * (widthPerCard + stepGap),
      y: contentTop + row * (heightPerCard + stepGap),
      width: widthPerCard,
      height: Math.max(80, heightPerCard),
      number: index + 1,
      title: step.title,
      body: step.body,
    }
  })
  return {
    width,
    height,
    padding,
    title: input.title,
    subtitle: input.subtitle,
    header,
    steps,
    footer,
    footerText: input.footer,
  }
}

export interface NailSpecCardLayout {
  width: number
  height: number
  padding: number
  title: string
  subtitle: string
  header: NailCardRect
  product: NailCardRect
  rows: Array<NailCardRect & NailCardLabelValue>
  notes: NailCardRect
  notesText: string
  footer: NailCardRect
  footerText: string
}

export function buildNailSpecCardLayout(input: {
  width: number
  height: number
  title: string
  subtitle: string
  rows: NailCardLabelValue[]
  notes: string
  footer: string
}): NailSpecCardLayout {
  const width = Math.max(320, Math.round(input.width))
  const height = Math.max(320, Math.round(input.height))
  const padding = Math.round(Math.min(width, height) * 0.065)
  const gap = Math.max(10, Math.round(padding * 0.3))
  const headerHeight = Math.round(height * 0.13)
  const footerHeight = Math.round(height * 0.065)
  const header = { x: padding, y: padding, width: width - padding * 2, height: headerHeight }
  const footer = {
    x: padding,
    y: height - padding - footerHeight,
    width: width - padding * 2,
    height: footerHeight,
  }
  const contentTop = header.y + header.height + gap
  const contentBottom = footer.y - gap
  const contentHeight = contentBottom - contentTop
  const productHeight = Math.round(contentHeight * 0.42)
  const product = {
    x: padding,
    y: contentTop,
    width: width - padding * 2,
    height: productHeight,
  }
  const rowsTop = product.y + product.height + gap
  const notesHeight = Math.max(42, Math.round(contentHeight * 0.14))
  const rowsHeight = Math.max(1, contentBottom - rowsTop - notesHeight - gap)
  const columns = 2
  const rowCount = Math.max(1, Math.ceil(input.rows.length / columns))
  const cellGap = Math.round(gap * 0.55)
  const cellWidth = Math.floor((width - padding * 2 - cellGap * (columns - 1)) / columns)
  const cellHeight = Math.max(30, Math.floor((rowsHeight - cellGap * (rowCount - 1)) / rowCount))
  const rows = input.rows.map((row, index) => {
    const column = index % columns
    const line = Math.floor(index / columns)
    return {
      x: padding + column * (cellWidth + cellGap),
      y: rowsTop + line * (cellHeight + cellGap),
      width: cellWidth,
      height: cellHeight,
      label: row.label,
      value: row.value,
    }
  })
  const notes = {
    x: padding,
    y: contentBottom - notesHeight,
    width: width - padding * 2,
    height: notesHeight,
  }
  return {
    width,
    height,
    padding,
    title: input.title,
    subtitle: input.subtitle,
    header,
    product,
    rows,
    notes,
    notesText: input.notes,
    footer,
    footerText: input.footer,
  }
}

export interface NailBrandCardLayout {
  width: number
  height: number
  padding: number
  brand: NailCardRect
  brandText: string
  tagline: NailCardRect
  taglineText: string
  product: NailCardRect
  footer: NailCardRect
  footerText: string
}

export function buildNailBrandCardLayout(input: {
  width: number
  height: number
  brand: string
  tagline: string
  footer: string
}): NailBrandCardLayout {
  const width = Math.max(320, Math.round(input.width))
  const height = Math.max(320, Math.round(input.height))
  const padding = Math.round(Math.min(width, height) * 0.08)
  const brandHeight = Math.round(height * 0.18)
  const taglineHeight = Math.round(height * 0.09)
  const footerHeight = Math.round(height * 0.075)
  const brand = { x: padding, y: padding, width: width - padding * 2, height: brandHeight }
  const tagline = {
    x: padding,
    y: brand.y + brand.height,
    width: width - padding * 2,
    height: taglineHeight,
  }
  const footer = {
    x: padding,
    y: height - padding - footerHeight,
    width: width - padding * 2,
    height: footerHeight,
  }
  const productTop = tagline.y + tagline.height + padding * 0.5
  const productHeight = Math.max(120, footer.y - productTop - padding * 0.5)
  const productSize = Math.min(width - padding * 2, productHeight)
  const product = {
    x: Math.round((width - productSize) / 2),
    y: productTop,
    width: productSize,
    height: productSize,
  }
  return {
    width,
    height,
    padding,
    brand,
    brandText: input.brand,
    tagline,
    taglineText: input.tagline,
    product,
    footer,
    footerText: input.footer,
  }
}
