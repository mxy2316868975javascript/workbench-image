import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeRareColors, quantizeGrid } from './quantize.ts'

const palette = [
  { code: 'P01', name: '红', hex: '#FF0000' },
  { code: 'P02', name: '蓝', hex: '#0000FF' },
  { code: 'P03', name: '白', hex: '#FFFFFF' },
]

function rgb(cells) {
  return Uint8ClampedArray.from(cells.flat())
}

test('无抖动时按最近色映射', () => {
  const grid = rgb([
    [250, 10, 10],
    [10, 10, 250],
    [250, 250, 250],
    [245, 5, 5],
  ])
  const cells = quantizeGrid(grid, 2, palette, { enhance: false, dither: false })
  assert.deepEqual(Array.from(cells), [0, 1, 2, 0])
})

test('抖动结果确定：同样输入两次一致', () => {
  const grid = rgb([
    [200, 20, 20],
    [20, 20, 200],
    [200, 20, 20],
    [20, 20, 200],
  ])
  const first = quantizeGrid(grid, 2, palette, { enhance: true, dither: true })
  const second = quantizeGrid(grid, 2, palette, { enhance: true, dither: true })
  assert.deepEqual(Array.from(first), Array.from(second))
})

test('杂色合并到最近色，且不留下孤色', () => {
  // 3 颗红 + 1 颗蓝；阈值 2 时蓝色应并入红
  const cells = Uint8Array.from([0, 0, 0, 1])
  const merged = mergeRareColors(cells, palette, 2)
  assert.deepEqual(Array.from(merged), [0, 0, 0, 0])
})

test('阈值 0 时不合并', () => {
  const cells = Uint8Array.from([0, 0, 0, 1])
  mergeRareColors(cells, palette, 0)
  assert.deepEqual(Array.from(cells), [0, 0, 0, 1])
})

test('空色板返回全 0，不崩溃', () => {
  const cells = quantizeGrid(rgb([[1, 2, 3]]), 1, [], { enhance: false, dither: false })
  assert.deepEqual(Array.from(cells), [0])
})
