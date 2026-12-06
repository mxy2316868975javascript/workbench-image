/** 拼豆计算管线：裁切缩放 → 色板量化 → 杂色合并 → 统计。 */

import { getPerlerPalette } from './palettes.ts'
import { mergeRareColors, quantizeGrid } from './quantize.ts'
import { type RgbaImage, resampleSquare } from './resample.ts'
import { buildPerlerResult } from './result.ts'
import type { PerlerConfig, PerlerResult } from './types.ts'

export function computePerlerResult(source: RgbaImage, config: PerlerConfig): PerlerResult {
  const palette = getPerlerPalette(config.paletteId).colors
  const rgb = resampleSquare(source, config.grid, config.cropScale)
  const cells = quantizeGrid(rgb, config.grid, palette, {
    enhance: config.enhance,
    dither: config.dither,
  })
  mergeRareColors(cells, palette, config.rareMergeMin)
  return buildPerlerResult(cells, config.grid, palette, config)
}
