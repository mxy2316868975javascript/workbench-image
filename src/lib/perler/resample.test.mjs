import assert from 'node:assert/strict'
import test from 'node:test'
import { resampleSquare } from './resample.ts'

function image(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixel(x, y)
      const offset = (y * width + x) * 4
      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = a
    }
  }
  return { data, width, height }
}

test('纯色图缩到 1×1 仍保持原色', () => {
  const source = image(8, 8, () => [214, 47, 47, 255])
  const result = resampleSquare(source, 1)
  assert.equal(result.length, 3)
  assert.ok(Math.abs(result[0] - 214) <= 1)
  assert.ok(Math.abs(result[1] - 47) <= 1)
  assert.ok(Math.abs(result[2] - 47) <= 1)
})

test('上下分半的图缩成 2×2 后按行分色', () => {
  const source = image(4, 4, (_x, y) => (y < 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]))
  const result = resampleSquare(source, 2)
  assert.deepEqual(Array.from(result.slice(0, 3)), [255, 255, 255])
  assert.deepEqual(Array.from(result.slice(3, 6)), [255, 255, 255])
  assert.deepEqual(Array.from(result.slice(6, 9)), [0, 0, 0])
  assert.deepEqual(Array.from(result.slice(9, 12)), [0, 0, 0])
})

test('居中裁切：4×2 的图只取中间 2×2', () => {
  // 左右黑、中间白，裁切后应全白
  const source = image(4, 2, (x) => (x === 1 || x === 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]))
  const result = resampleSquare(source, 2)
  assert.deepEqual(Array.from(result), [255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255])
})

test('透明像素按白底合成', () => {
  const source = image(4, 4, () => [0, 0, 0, 0])
  const result = resampleSquare(source, 1)
  assert.deepEqual(Array.from(result), [255, 255, 255])
})

test('取景范围缩小时只取中心区域', () => {
  // 8×8 图，中心 4×4 是红色，外圈蓝色；50% 取景应全红
  const source = image(8, 8, (x, y) => (x >= 2 && x <= 5 && y >= 2 && y <= 5 ? [255, 0, 0, 255] : [0, 0, 255, 255]))
  const result = resampleSquare(source, 2, 0.5)
  for (let index = 0; index < result.length; index += 3) {
    assert.ok(result[index] > 250)
    assert.equal(result[index + 1], 0)
    assert.equal(result[index + 2], 0)
  }
})

test('输出长度固定为 size²×3', () => {
  const source = image(37, 23, (x, y) => [x * 6, y * 8, 120, 255])
  assert.equal(resampleSquare(source, 6).length, 6 * 6 * 3)
})
