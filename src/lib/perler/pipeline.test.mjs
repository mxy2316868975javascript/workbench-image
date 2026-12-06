import assert from 'node:assert/strict'
import test from 'node:test'
import { computePerlerResult } from './pipeline.ts'
import { DEFAULT_PERLER_CONFIG } from './types.ts'

function image(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixel(x, y)
      const offset = (y * width + x) * 4
      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = 255
    }
  }
  return { data, width, height }
}

test('纯色图经过完整管线只剩一种颜色', () => {
  const source = image(16, 16, () => [214, 47, 47])
  const result = computePerlerResult(source, {
    ...DEFAULT_PERLER_CONFIG,
    grid: 8,
    enhance: false,
  })
  assert.equal(result.total, 64)
  assert.equal(result.used.length, 1)
  assert.equal(result.used[0].count, 64)
  assert.ok(result.used[0].hex)
})

test('上下分半的图至少映射出两种颜色', () => {
  const source = image(16, 16, (_x, y) => (y < 8 ? [250, 250, 250] : [15, 15, 15]))
  const result = computePerlerResult(source, {
    ...DEFAULT_PERLER_CONFIG,
    grid: 8,
    enhance: false,
    rareMergeMin: 0,
  })
  assert.ok(result.used.length >= 2)
  assert.equal(
    result.used.reduce((sum, color) => sum + color.count, 0),
    result.total,
  )
})
