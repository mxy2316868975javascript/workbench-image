/** 颜色工具：sRGB/CIELAB 转换、最近色、可读文字色。CIELAB 用 CIE76 距离，足够做拼豆取色。 */

export interface Rgb {
  r: number
  g: number
  b: number
}

export interface Lab {
  l: number
  a: number
  b: number
}

const SRGB_TO_LINEAR = new Float32Array(256)
for (let value = 0; value < 256; value += 1) {
  const channel = value / 255
  SRGB_TO_LINEAR[value] = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

const WHITE = { x: 0.95047, y: 1, z: 1.08883 }

export function srgbToLinear(value: number): number {
  const clamped = Math.max(0, Math.min(255, Math.round(value)))
  return SRGB_TO_LINEAR[clamped] ?? 0
}

export function linearToSrgb(value: number): number {
  const channel = Math.max(0, Math.min(1, value))
  const encoded = channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055
  return Math.round(encoded * 255)
}

export function hexToRgb(hex: string): Rgb {
  const normalized = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return { r: 0, g: 0, b: 0 }
  }
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  }
}

export function rgbToHex(rgb: Rgb): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  return `#${channel(rgb.r)}${channel(rgb.g)}${channel(rgb.b)}`
}

export function rgbToLab(rgb: Rgb): Lab {
  const r = srgbToLinear(rgb.r)
  const g = srgbToLinear(rgb.g)
  const b = srgbToLinear(rgb.b)

  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / WHITE.x
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / WHITE.y
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / WHITE.z

  const f = (value: number) => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116)
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  }
}

export function labDistanceSq(left: Lab, right: Lab): number {
  const dl = left.l - right.l
  const da = left.a - right.a
  const db = left.b - right.b
  return dl * dl + da * da + db * db
}

/** 色板 Lab 平铺成 Float32Array，量化时避免反复转换。 */
export function paletteToLab(hexes: string[]): Float32Array {
  const data = new Float32Array(hexes.length * 3)
  hexes.forEach((hex, index) => {
    const lab = rgbToLab(hexToRgb(hex))
    data[index * 3] = lab.l
    data[index * 3 + 1] = lab.a
    data[index * 3 + 2] = lab.b
  })
  return data
}

export function nearestPaletteIndex(lab: Lab, paletteLabs: Float32Array): number {
  let bestIndex = 0
  let bestDistance = Number.POSITIVE_INFINITY
  const count = Math.floor(paletteLabs.length / 3)
  for (let index = 0; index < count; index += 1) {
    const dl = lab.l - (paletteLabs[index * 3] ?? 0)
    const da = lab.a - (paletteLabs[index * 3 + 1] ?? 0)
    const db = lab.b - (paletteLabs[index * 3 + 2] ?? 0)
    const distance = dl * dl + da * da + db * db
    if (distance < bestDistance) {
      bestDistance = distance
      bestIndex = index
    }
  }
  return bestIndex
}

/** 轻微提饱和、提对比；网格化后画面容易发灰，默认开启。 */
export function enhanceRgb(rgb: Rgb, saturation = 1.08, contrast = 1.04): Rgb {
  const luma = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b
  const saturate = (channel: number) => luma + (channel - luma) * saturation
  const applyContrast = (channel: number) => (channel - 128) * contrast + 128
  return {
    r: Math.max(0, Math.min(255, applyContrast(saturate(rgb.r)))),
    g: Math.max(0, Math.min(255, applyContrast(saturate(rgb.g)))),
    b: Math.max(0, Math.min(255, applyContrast(saturate(rgb.b)))),
  }
}

export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * srgbToLinear(rgb.r) + 0.7152 * srgbToLinear(rgb.g) + 0.0722 * srgbToLinear(rgb.b)
}

/** 图纸格子里标注色号时，按底色亮度选黑字或白字。 */
export function readableInk(hex: string): string {
  return relativeLuminance(hexToRgb(hex)) > 0.42 ? '#1a1a1a' : '#ffffff'
}
