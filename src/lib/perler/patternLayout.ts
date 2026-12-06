/** 图纸版式计算：只在纯函数里算尺寸，Canvas 渲染层照着画。 */

export const PATTERN_MARGIN = 56
export const PATTERN_HEADER = 58
export const PATTERN_GUTTER = 26
export const PATTERN_LEGEND_COLUMNS = 4
export const PATTERN_LEGEND_ROW_HEIGHT = 32
export const PATTERN_SCREEN_CELL = 16
export const PATTERN_MAX_CANVAS = 5600
export const PATTERN_EXPORT_SCALE = 2

export interface PatternLayoutOptions {
  grid: number
  cell: number
  usedCount: number
  showLegend?: boolean
}

export interface PatternLayout {
  cell: number
  margin: number
  headerHeight: number
  gutter: number
  gridPx: number
  gridLeft: number
  gridTop: number
  width: number
  height: number
  legendTop: number
  legendColumns: number
  legendRows: number
  legendRowHeight: number
}

export function computePatternLayout(options: PatternLayoutOptions): PatternLayout {
  const grid = Math.max(1, Math.round(options.grid))
  const cell = Math.max(2, Math.round(options.cell))
  const showLegend = options.showLegend ?? true
  const gridPx = grid * cell
  const gridLeft = PATTERN_MARGIN + PATTERN_GUTTER
  const gridTop = PATTERN_MARGIN + PATTERN_HEADER + PATTERN_GUTTER
  const legendRows = showLegend ? Math.max(1, Math.ceil(Math.max(1, options.usedCount) / PATTERN_LEGEND_COLUMNS)) : 0
  const legendTop = gridTop + gridPx + PATTERN_GUTTER
  const legendHeight = showLegend ? 30 + 26 + legendRows * PATTERN_LEGEND_ROW_HEIGHT + 16 : 0

  return {
    cell,
    margin: PATTERN_MARGIN,
    headerHeight: PATTERN_HEADER,
    gutter: PATTERN_GUTTER,
    gridPx,
    gridLeft,
    gridTop,
    width: gridLeft + gridPx + PATTERN_GUTTER + PATTERN_MARGIN,
    height: legendTop + legendHeight + PATTERN_MARGIN,
    legendTop,
    legendColumns: PATTERN_LEGEND_COLUMNS,
    legendRows,
    legendRowHeight: PATTERN_LEGEND_ROW_HEIGHT,
  }
}

/** 导出时按网格与图例反推格子像素，保证整张图纸不超过约 5600px。 */
export function choosePatternCell(
  grid: number,
  usedCount = 1,
  maxCanvas = PATTERN_MAX_CANVAS,
  scale = PATTERN_EXPORT_SCALE,
): number {
  const safeGrid = Math.max(1, Math.round(grid))
  const maxLogical = maxCanvas / Math.max(1, scale)
  const legendRows = Math.max(1, Math.ceil(Math.max(1, usedCount) / PATTERN_LEGEND_COLUMNS))
  const legendHeight = 30 + 26 + legendRows * PATTERN_LEGEND_ROW_HEIGHT + 16
  const availableWidth = maxLogical - PATTERN_MARGIN * 2 - PATTERN_GUTTER * 2
  const availableHeight = maxLogical - PATTERN_MARGIN * 2 - PATTERN_HEADER - PATTERN_GUTTER * 2 - legendHeight
  const fit = Math.floor(Math.min(availableWidth, availableHeight) / safeGrid)
  return Math.max(8, Math.min(28, fit))
}
