import assert from 'node:assert/strict'
import test from 'node:test'
import { buildColorCsv, buildPerlerResult, estimateWorkload } from './result.ts'

const palette = [
  { code: 'P01', name: '黑', hex: '#000000' },
  { code: 'P02', name: '红', hex: '#FF0000' },
]
const config = {
  grid: 2,
  paletteId: 'essential24',
  beadSizeMm: 5,
  enhance: true,
  dither: false,
  rareMergeMin: 4,
  showBeadHoles: true,
}

test('统计数量、尺寸与底板数', () => {
  const result = buildPerlerResult(Uint8Array.from([0, 0, 1, 1]), 2, palette, config)
  assert.equal(result.total, 4)
  assert.equal(result.used.length, 2)
  assert.equal(result.used[0].count, 2)
  assert.equal(result.sizeCm, 1)
  assert.equal(result.boardCount, 1)
})

test('用量相同时按色号稳定排序', () => {
  const result = buildPerlerResult(Uint8Array.from([0, 1]), 2, palette, { ...config, grid: 2 })
  assert.deepEqual(
    result.used.map((color) => color.code),
    ['P01', 'P02'],
  )
})

test('64×5mm 的成品尺寸是 32cm，底板按 29 格估算', () => {
  const cells = new Uint8Array(64 * 64)
  const result = buildPerlerResult(cells, 64, palette, { ...config, grid: 64 })
  assert.equal(result.sizeCm, 32)
  assert.equal(result.boardGrid, 29)
  assert.equal(result.boardCount, 9)
  assert.equal(result.used.length, 1)
})

test('2.6mm 按 57×57 迷你板估算', () => {
  const mini = buildPerlerResult(new Uint8Array(57 * 57), 57, palette, { ...config, grid: 57, beadSizeMm: 2.6 })
  assert.equal(mini.boardGrid, 57)
  assert.equal(mini.boardCount, 1)
  assert.equal(mini.sizeCm, 14.8)
})

test('工时估算按豆数分档', () => {
  assert.equal(estimateWorkload(256).level, '入门')
  assert.equal(estimateWorkload(841).label, '30–60 分钟')
  assert.equal(estimateWorkload(1600).level, '进阶')
  assert.equal(estimateWorkload(4096).level, '大工程')
})

test('CSV 含表头、BOM 由导出层补', () => {
  const result = buildPerlerResult(Uint8Array.from([0, 0, 1, 1]), 2, palette, config)
  const csv = buildColorCsv(result)
  const lines = csv.split('\r\n')
  assert.equal(lines[0], '色号,颜色,HEX,数量(颗),占比')
  assert.equal(lines[1], 'P01,黑,#000000,2,50.0%')
  assert.equal(csv.charCodeAt(0) === 0xfeff, false)
})

test('颜色名带逗号时正确转义', () => {
  const result = buildPerlerResult(Uint8Array.from([0]), 1, [{ code: 'X', name: '红,蓝', hex: '#000000' }], {
    ...config,
    grid: 1,
  })
  assert.ok(buildColorCsv(result).includes('"红,蓝"'))
})
