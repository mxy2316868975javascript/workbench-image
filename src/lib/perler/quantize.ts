/** 量化：把缩放后的 RGB 网格映射到固定色板，支持可选的误差扩散和杂色合并。 */
import { enhanceRgb, hexToRgb, nearestPaletteIndex, paletteToLab, rgbToLab } from './color.ts'
import type { PaletteColor } from './types.ts'

export interface QuantizeOptions {
  enhance: boolean
  dither: boolean
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

/** 返回长度 size² 的色板下标数组。 */
export function quantizeGrid(
  rgb: Uint8ClampedArray,
  size: number,
  palette: PaletteColor[],
  options: QuantizeOptions,
): Uint8Array {
  const cells = new Uint8Array(size * size)
  if (palette.length === 0) return cells

  const paletteLabs = paletteToLab(palette.map((color) => color.hex))
  const paletteRgb = palette.map((color) => hexToRgb(color.hex))

  const read = (offset: number, enabled: boolean) => {
    const r = rgb[offset] ?? 0
    const g = rgb[offset + 1] ?? 0
    const b = rgb[offset + 2] ?? 0
    return enabled ? enhanceRgb({ r, g, b }) : { r, g, b }
  }

  if (!options.dither) {
    for (let index = 0; index < size * size; index += 1) {
      const color = read(index * 3, options.enhance)
      cells[index] = nearestPaletteIndex(rgbToLab(color), paletteLabs)
    }
    return cells
  }

  // Floyd–Steinberg：误差在 0..255 的 RGB 上扩散，够用且比 Lab 误差快
  const buffer = new Float32Array(rgb)
  const push = (index: number, channel: number, error: number) => {
    const offset = index * 3 + channel
    if (offset >= 0 && offset < buffer.length) buffer[offset] = (buffer[offset] ?? 0) + error
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x
      const offset = index * 3
      const current = {
        r: clampChannel(buffer[offset] ?? 0),
        g: clampChannel(buffer[offset + 1] ?? 0),
        b: clampChannel(buffer[offset + 2] ?? 0),
      }
      const chosen = nearestPaletteIndex(rgbToLab(options.enhance ? enhanceRgb(current) : current), paletteLabs)
      cells[index] = chosen
      const target = paletteRgb[chosen]
      if (!target) continue
      const errR = current.r - target.r
      const errG = current.g - target.g
      const errB = current.b - target.b
      const spread = [
        [x + 1, y, 7 / 16],
        [x - 1, y + 1, 3 / 16],
        [x, y + 1, 5 / 16],
        [x + 1, y + 1, 1 / 16],
      ] as const
      for (const [nx, ny, weight] of spread) {
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        const neighbor = ny * size + nx
        push(neighbor, 0, errR * weight)
        push(neighbor, 1, errG * weight)
        push(neighbor, 2, errB * weight)
      }
    }
  }

  return cells
}

/**
 * 把只出现少量次的颜色并入最近的常用色，避免为几颗豆买整包。
 * 直接修改传入的 cells 并返回，便于在计算管线里复用。
 */
export function mergeRareColors(cells: Uint8Array, palette: PaletteColor[], minCount: number): Uint8Array {
  if (minCount <= 0 || palette.length <= 1) return cells

  for (let round = 0; round < 8; round += 1) {
    const counts = new Uint32Array(palette.length)
    for (const index of cells) {
      if (index < counts.length) counts[index] = (counts[index] ?? 0) + 1
    }
    const present: number[] = []
    const rare: number[] = []
    counts.forEach((count, index) => {
      if (count === 0) return
      present.push(index)
      if (count < minCount) rare.push(index)
    })
    if (rare.length === 0 || present.length <= 1) break

    const keep = present.filter((index) => !rare.includes(index))
    if (keep.length === 0) break
    const keepLabs = paletteToLab(keep.map((index) => palette[index]?.hex ?? '#000000'))
    const replacement = new Map<number, number>()
    for (const index of rare) {
      const color = palette[index]
      if (!color) continue
      replacement.set(index, keep[nearestPaletteIndex(rgbToLab(hexToRgb(color.hex)), keepLabs)] ?? keep[0] ?? 0)
    }

    for (let offset = 0; offset < cells.length; offset += 1) {
      const next = replacement.get(cells[offset] ?? 0)
      if (next !== undefined) cells[offset] = next
    }
  }

  return cells
}
