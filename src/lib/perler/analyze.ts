/** 图片细节评估：用“主色块数量 + 边缘密度”判断这张图适合多少格。 */
import { type RgbaImage, resampleSquare } from './resample.ts'

export interface PerlerDetail {
  /** 128×128 采样后的拉普拉斯方差，仅用于调试/展示 */
  score: number
  /** 覆盖至少 0.5% 像素的颜色桶数量，忽略抗锯齿产生的过渡色 */
  dominantColors: number
  /** 出现过的颜色桶总数（含少量过渡色） */
  occupiedColors: number
  /** 高梯度像素占比，用来识别线稿 */
  edgeDensity: number
  recommendedGrid: 16 | 24 | 40 | 58
  label: string
}

const SAMPLE_GRID = 128
const BIN_BITS = 4
const DOMINANT_FRACTION = 0.005
const EDGE_THRESHOLD = 40

/**
 * 主色块少、边缘也不密的图（图标、简笔）16–24 格就够；
 * 主色块多或边缘密的图（照片、人像、毛发）需要 40–58 格。
 * 用颜色桶而不是唯一色，避免抗锯齿把 5 色图标算成几十色。
 */
export function analyzePerlerDetail(source: RgbaImage, cropScale = 1): PerlerDetail {
  const rgb = resampleSquare(source, SAMPLE_GRID, cropScale)
  const pixels = SAMPLE_GRID * SAMPLE_GRID
  const luminance = new Float32Array(pixels)
  const bins = new Uint32Array(1 << (3 * BIN_BITS))

  for (let index = 0; index < pixels; index += 1) {
    const offset = index * 3
    const r = rgb[offset] ?? 0
    const g = rgb[offset + 1] ?? 0
    const b = rgb[offset + 2] ?? 0
    luminance[index] = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    bins[key] = (bins[key] ?? 0) + 1
  }

  let dominantColors = 0
  let occupiedColors = 0
  const minimum = pixels * DOMINANT_FRACTION
  for (const count of bins) {
    if (count === 0) continue
    occupiedColors += 1
    if (count >= minimum) dominantColors += 1
  }

  let sum = 0
  let sumSquares = 0
  let edgePixels = 0
  let count = 0
  for (let y = 1; y < SAMPLE_GRID - 1; y += 1) {
    for (let x = 1; x < SAMPLE_GRID - 1; x += 1) {
      const index = y * SAMPLE_GRID + x
      const laplacian =
        4 * (luminance[index] ?? 0) -
        (luminance[index - 1] ?? 0) -
        (luminance[index + 1] ?? 0) -
        (luminance[index - SAMPLE_GRID] ?? 0) -
        (luminance[index + SAMPLE_GRID] ?? 0)
      sum += laplacian
      sumSquares += laplacian * laplacian
      if (Math.abs(laplacian) > EDGE_THRESHOLD) edgePixels += 1
      count += 1
    }
  }

  const mean = count > 0 ? sum / count : 0
  const score = count > 0 ? sumSquares / count - mean * mean : 0
  const edgeDensity = count > 0 ? edgePixels / count : 0

  if (dominantColors <= 8 && edgeDensity > 0.28 && occupiedColors <= 96) {
    return { score, dominantColors, occupiedColors, edgeDensity, recommendedGrid: 40, label: '线条较密，建议 40×40' }
  }
  if (dominantColors <= 5 && occupiedColors <= 160 && edgeDensity <= 0.28) {
    return { score, dominantColors, occupiedColors, edgeDensity, recommendedGrid: 16, label: '图形很简单，建议 16×16' }
  }
  if (dominantColors <= 8 && occupiedColors <= 180) {
    return { score, dominantColors, occupiedColors, edgeDensity, recommendedGrid: 24, label: '图形较简单，建议 24×24' }
  }
  if (dominantColors <= 18) {
    return { score, dominantColors, occupiedColors, edgeDensity, recommendedGrid: 40, label: '中等细节，建议 40×40' }
  }
  return { score, dominantColors, occupiedColors, edgeDensity, recommendedGrid: 58, label: '细节丰富，建议 58×58' }
}
