import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateGrowthImageCheck, postImageLines } from './image-lines.ts'

test('postImageLines 过滤空行并按主标题、副标题、要点排序', () => {
  const lines = postImageLines({
    imageTitle: ' Ship faster ',
    imageSubtitle: '',
    imagePoints: [' Define scope ', 'Review risks', ''],
  })
  assert.deepEqual(lines, ['Ship faster', 'Define scope', 'Review risks'])
})

test('未校对状态不触发重绘', () => {
  const result = evaluateGrowthImageCheck(null)
  assert.equal(result.status, 'unverified')
  assert.equal(result.needsRedraw, false)
  assert.equal(result.summary, '未校对')
})

test('全部匹配判为通过', () => {
  const result = evaluateGrowthImageCheck({ matched: true, missing: [], extra: [], mismatched: [] })
  assert.equal(result.status, 'passed')
  assert.equal(result.needsRedraw, false)
  assert.equal(result.summary, '文字校对通过')
})

test('错字行按需重绘且不重复计入缺行', () => {
  const result = evaluateGrowthImageCheck({
    matched: false,
    missing: ['Ship faster'],
    extra: ['Shp faster'],
    mismatched: [{ expected: 'Ship faster', actual: 'Shp faster' }],
  })
  assert.equal(result.status, 'needs_check')
  assert.equal(result.needsRedraw, true)
  assert.equal(result.summary, '需检查：错 1 行')
})

test('缺行和多余文字分别统计，短噪声不算多余文字', () => {
  const result = evaluateGrowthImageCheck({
    matched: false,
    missing: ['A', 'B'],
    extra: ['extra line', ' · '],
    mismatched: [],
  })
  assert.equal(result.needsRedraw, true)
  assert.equal(result.unexpected.length, 1)
  assert.equal(result.summary, '需检查：缺 2 行 / 多余文字 1 处')

  const noiseOnly = evaluateGrowthImageCheck({
    matched: false,
    missing: [],
    extra: ['·'],
    mismatched: [],
  })
  assert.equal(noiseOnly.status, 'passed')
  assert.equal(noiseOnly.needsRedraw, false)
})
