/** 结果统计与导出文本：用量、成品尺寸、底板估算、CSV。 */
import type { PaletteColor, PerlerConfig, PerlerResult, UsedColor } from './types.ts'

const BOARD_GRID = 29

export function buildPerlerResult(
  cells: Uint8Array,
  grid: number,
  palette: PaletteColor[],
  config: PerlerConfig,
): PerlerResult {
  const total = grid * grid
  const counts = new Uint32Array(palette.length)
  for (let index = 0; index < total; index += 1) {
    const value = cells[index] ?? 0
    if (value < counts.length) counts[value] = (counts[value] ?? 0) + 1
  }

  const used: UsedColor[] = []
  counts.forEach((count, index) => {
    const color = palette[index]
    if (count > 0 && color) used.push({ ...color, index, count })
  })
  used.sort((left, right) => right.count - left.count || left.code.localeCompare(right.code))

  const sizeCm = Math.round(((grid * config.beadSizeMm) / 10) * 10) / 10
  const boardCount = Math.ceil(grid / BOARD_GRID) ** 2

  return {
    grid,
    cells,
    palette,
    used,
    total,
    sizeCm,
    boardCount,
  }
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

/** 不含 BOM；写文件时由导出层补，保证 Excel 识别 UTF-8。 */
export function buildColorCsv(result: PerlerResult): string {
  const rows = [['色号', '颜色', 'HEX', '数量(颗)', '占比']]
  for (const color of result.used) {
    rows.push([
      color.code,
      color.name,
      color.hex,
      String(color.count),
      `${((color.count / result.total) * 100).toFixed(1)}%`,
    ])
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}
