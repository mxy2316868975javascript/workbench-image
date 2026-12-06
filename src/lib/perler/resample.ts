/** 图像缩放：居中正方形裁切 + 面积平均，在线性光空间求均值，避免缩小时发暗。 */
import { linearToSrgb, srgbToLinear } from './color.ts'

export interface RgbaImage {
  data: Uint8ClampedArray
  width: number
  height: number
}

/**
 * 把 RGBA 图居中裁成正方形，再缩放到 size×size，返回 RGB（每像素 3 字节）。
 * 用分数重叠权重做面积平均，比最近邻和浏览器 drawImage 更稳定。
 */
export function resampleSquare(source: RgbaImage, size: number, cropScale = 1): Uint8ClampedArray {
  const grid = Math.max(1, Math.round(size))
  const side = Math.min(source.width, source.height) * Math.min(1, Math.max(0.05, cropScale))
  const cropX = (source.width - side) / 2
  const cropY = (source.height - side) / 2
  const scale = side / grid
  const out = new Uint8ClampedArray(grid * grid * 3)
  const data = source.data

  for (let oy = 0; oy < grid; oy += 1) {
    const top = cropY + oy * scale
    const bottom = cropY + (oy + 1) * scale
    const yStart = Math.max(0, Math.floor(top))
    const yEnd = Math.min(source.height, Math.ceil(bottom))

    for (let ox = 0; ox < grid; ox += 1) {
      const left = cropX + ox * scale
      const right = cropX + (ox + 1) * scale
      const xStart = Math.max(0, Math.floor(left))
      const xEnd = Math.min(source.width, Math.ceil(right))

      let sumR = 0
      let sumG = 0
      let sumB = 0
      let weight = 0

      for (let sy = yStart; sy < yEnd; sy += 1) {
        const wy = Math.min(bottom, sy + 1) - Math.max(top, sy)
        if (wy <= 0) continue
        for (let sx = xStart; sx < xEnd; sx += 1) {
          const wx = Math.min(right, sx + 1) - Math.max(left, sx)
          if (wx <= 0) continue
          const w = wx * wy
          const offset = (sy * source.width + sx) * 4
          const alpha = (data[offset + 3] ?? 255) / 255
          // 透明区域按白底合成，和上传时的处理保持一致
          const r = (data[offset] ?? 0) * alpha + 255 * (1 - alpha)
          const g = (data[offset + 1] ?? 0) * alpha + 255 * (1 - alpha)
          const b = (data[offset + 2] ?? 0) * alpha + 255 * (1 - alpha)
          sumR += srgbToLinear(r) * w
          sumG += srgbToLinear(g) * w
          sumB += srgbToLinear(b) * w
          weight += w
        }
      }

      const target = (oy * grid + ox) * 3
      if (weight <= 0) {
        out[target] = 255
        out[target + 1] = 255
        out[target + 2] = 255
        continue
      }
      out[target] = linearToSrgb(sumR / weight)
      out[target + 1] = linearToSrgb(sumG / weight)
      out[target + 2] = linearToSrgb(sumB / weight)
    }
  }

  return out
}
