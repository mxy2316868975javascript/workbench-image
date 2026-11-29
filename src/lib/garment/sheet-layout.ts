/**
 * 拆解图的版式计算：只算矩形，不做绘制，便于在 node 环境单测。
 * 固定 A4 比例、3 列网格，最多展示 12 个部件，超出部分在页脚提示。
 */
export interface SheetRect {
  x: number
  y: number
  w: number
  h: number
}

export interface SheetPartSlot extends SheetRect {
  /** 部件名称与证据标注区域 */
  label: SheetRect
  index: number
}

export interface GarmentSheetOptions {
  theme: 'light' | 'dark'
  showColors: boolean
  showBom: boolean
  showEvidence: boolean
  showUnknowns: boolean
}

export interface GarmentSheetLayout {
  width: number
  height: number
  margin: number
  header: SheetRect
  title: SheetRect
  subtitle: SheetRect
  cover: SheetRect
  coverCaption: SheetRect
  grid: SheetRect
  parts: SheetPartSlot[]
  columns: number
  rows: number
  overflow: number
  colors: SheetRect | null
  bom: SheetRect | null
  bomColumns: SheetRect[]
  footer: SheetRect
}

export const SHEET_SIZE = { width: 1600, height: 2263 }
export const SHEET_COLUMNS = 3
export const MAX_SHEET_PARTS = 12

export const DEFAULT_SHEET_OPTIONS: GarmentSheetOptions = {
  theme: 'light',
  showColors: true,
  showBom: true,
  showEvidence: true,
  showUnknowns: true,
}

function rect(x: number, y: number, w: number, h: number): SheetRect {
  return { x, y, w, h }
}

export function planGarmentSheet(
  partCount: number,
  options: GarmentSheetOptions = DEFAULT_SHEET_OPTIONS,
  size: { width: number; height: number } = SHEET_SIZE,
): GarmentSheetLayout {
  const margin = 96
  const gap = 40
  const innerW = size.width - margin * 2
  const headerH = 130
  const mainH = 1080
  const colorsH = options.showColors ? 120 : 0
  const bomH = options.showBom ? 500 : 0

  const header = rect(margin, 56, innerW, headerH)
  const title = rect(margin, header.y + 4, innerW - 300, 52)
  const subtitle = rect(margin, header.y + 62, innerW - 300, 34)

  const coverW = 620
  const coverGap = 40
  const cover = rect(margin, header.y + headerH + gap, coverW, mainH)
  const coverCaption = rect(cover.x, cover.y + cover.h + 10, coverW, 30)

  const gridX = margin + coverW + coverGap
  const grid = rect(gridX, cover.y, size.width - margin - gridX, mainH)
  const columns = SHEET_COLUMNS
  const shown = Math.max(0, Math.min(MAX_SHEET_PARTS, Math.floor(partCount)))
  const rows = shown <= 9 ? 3 : 4
  const cellW = Math.floor((grid.w - gap * (columns - 1)) / columns)
  const rowH = Math.floor((grid.h - gap * (rows - 1)) / rows)
  const labelH = Math.min(48, Math.max(34, Math.floor(rowH * 0.16)))
  const imageH = rowH - labelH - 8

  const parts: SheetPartSlot[] = []
  for (let index = 0; index < shown; index++) {
    const col = index % columns
    const row = Math.floor(index / columns)
    const x = grid.x + col * (cellW + gap)
    const y = grid.y + row * (rowH + gap)
    parts.push({
      index,
      x,
      y,
      w: cellW,
      h: imageH,
      label: rect(x, y + imageH + 8, cellW, labelH),
    })
  }

  let cursor = cover.y + mainH + gap
  const colors = colorsH > 0 ? rect(margin, cursor, innerW, colorsH) : null
  if (colors) cursor += colorsH + gap
  const bom = bomH > 0 ? rect(margin, cursor, innerW, bomH) : null
  const bomColumns: SheetRect[] = []
  if (bom) {
    const colGap = 32
    const colW = Math.floor((bom.w - colGap * 2) / 3)
    for (let index = 0; index < 3; index++) {
      bomColumns.push(rect(bom.x + index * (colW + colGap), bom.y + 64, colW, bom.h - 88))
    }
  }

  const footer = rect(margin, size.height - margin - 72, innerW, 72)

  return {
    width: size.width,
    height: size.height,
    margin,
    header,
    title,
    subtitle,
    cover,
    coverCaption,
    grid,
    parts,
    columns,
    rows,
    overflow: Math.max(0, Math.floor(partCount) - MAX_SHEET_PARTS),
    colors,
    bom,
    bomColumns,
    footer,
  }
}
