/** 结果统计与导出文本：用量、成品尺寸、底板估算、CSV。 */
import type { PaletteColor, PerlerConfig, PerlerResult, PerlerWorkload, UsedColor } from './types.ts'

const BOARD_GRID_5MM = 29
const BOARD_GRID_MINI = 57

/** 粗略工时：按摆豆 + 熨烫，不含选图；给用户一个“这事多大”的直觉。 */
export function estimateWorkload(beads: number): PerlerWorkload {
  if (beads <= 300) return { level: '入门', label: '10–20 分钟' }
  if (beads <= 600) return { level: '入门', label: '20–40 分钟' }
  if (beads <= 900) return { level: '入门', label: '30–60 分钟' }
  if (beads <= 1700) return { level: '进阶', label: '1–2 小时' }
  if (beads <= 3500) return { level: '进阶', label: '3–5 小时' }
  if (beads <= 6500) return { level: '大工程', label: '6–10 小时' }
  return { level: '大工程', label: '10 小时以上' }
}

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
  const boardGrid = config.beadSizeMm === 2.6 ? BOARD_GRID_MINI : BOARD_GRID_5MM
  const boardCount = Math.ceil(grid / boardGrid) ** 2

  return {
    grid,
    cells,
    palette,
    used,
    total,
    sizeCm,
    boardGrid,
    boardCount,
    workload: estimateWorkload(total),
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
