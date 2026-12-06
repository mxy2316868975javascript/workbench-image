import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzePerlerDetail } from './analyze.ts'

function image(size, pixel) {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = pixel(x, y)
      const offset = (y * size + x) * 4
      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = 255
    }
  }
  return { data, width: size, height: size }
}

test('纯色图推荐 16', () => {
  const detail = analyzePerlerDetail(image(64, () => [200, 200, 200]))
  assert.equal(detail.recommendedGrid, 16)
  assert.ok(detail.score < 1)
})

test('大色块图标推荐 16–24', () => {
  // 白底 + 橙色圆 + 黑色粗边，模拟简单图标
  const detail = analyzePerlerDetail(
    image(128, (x, y) => {
      const dx = x - 64
      const dy = y - 64
      const distance = Math.sqrt(dx * dx + dy * dy)
      if (distance > 52) return [255, 255, 255]
      if (distance > 40) return [0, 0, 0]
      return [240, 140, 40]
    }),
  )
  assert.ok(detail.recommendedGrid === 16 || detail.recommendedGrid === 24)
})

test('高对比棋盘格边缘密，推荐 40', () => {
  const detail = analyzePerlerDetail(image(128, (x, y) => ((x + y) % 2 === 0 ? [0, 0, 0] : [255, 255, 255])))
  assert.equal(detail.recommendedGrid, 40)
  assert.ok(detail.edgeDensity > 0.28)
})

test('多色噪点推荐 58', () => {
  let seed = 1
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed % 256
  }
  const detail = analyzePerlerDetail(image(128, () => [random(), random(), random()]))
  assert.equal(detail.recommendedGrid, 58)
  assert.ok(detail.dominantColors > 18)
})
