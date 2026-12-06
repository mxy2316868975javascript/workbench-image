import assert from 'node:assert/strict'
import test from 'node:test'
import { choosePatternCell, computePatternLayout, PATTERN_MAX_CANVAS } from './patternLayout.ts'

test('图纸尺寸随网格与图例增长', () => {
  const small = computePatternLayout({ grid: 50, cell: 16, usedCount: 12 })
  const large = computePatternLayout({ grid: 96, cell: 16, usedCount: 24 })
  assert.ok(large.width > small.width)
  assert.ok(large.height > small.height)
  assert.equal(small.gridPx, 800)
})

test('图例行数按 4 列计算', () => {
  assert.equal(computePatternLayout({ grid: 64, cell: 16, usedCount: 9 }).legendRows, 3)
  assert.equal(computePatternLayout({ grid: 64, cell: 16, usedCount: 1 }).legendRows, 1)
  assert.equal(computePatternLayout({ grid: 64, cell: 16, usedCount: 9, showLegend: false }).legendRows, 0)
})

test('导出格子尺寸被限制在 8..28，整图不超过上限', () => {
  assert.equal(choosePatternCell(24), 28)
  const cell = choosePatternCell(128, 48)
  assert.ok(cell >= 8 && cell <= 28)
  const layout = computePatternLayout({ grid: 128, cell, usedCount: 48 })
  assert.ok(layout.height * 2 <= PATTERN_MAX_CANVAS)
  assert.ok(layout.width * 2 <= PATTERN_MAX_CANVAS)
})
