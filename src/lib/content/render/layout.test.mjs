import assert from 'node:assert/strict'
import test from 'node:test'
import { estimateTextWidth, layoutText, layoutTextBlock, wrapText } from './layout.ts'

/** 每个字符固定 1em，便于精确断言。 */
const emMeasure = (text, fontSize) => Array.from(text).length * fontSize

test('wraps CJK text by character width', () => {
  const lines = wrapText('一二三四五六', 4 * 20, 20, emMeasure)
  assert.deepEqual(lines, ['一二三四', '五六'])
})

test('keeps latin words intact and trims trailing spaces', () => {
  const lines = wrapText('hello world', 5 * 10, 10, emMeasure)
  assert.deepEqual(lines, ['hello', 'world'])
})

test('hard-splits a word wider than one line', () => {
  const lines = wrapText('abcdefgh', 3 * 10, 10, emMeasure)
  assert.deepEqual(lines, ['abc', 'def', 'gh'])
})

test('preserves explicit line breaks and blank lines', () => {
  const lines = wrapText('第一行\n\n第二行', 1000, 20, emMeasure)
  assert.deepEqual(lines, ['第一行', '', '第二行'])
})

test('keeps internal blank paragraphs and drops edge blank lines', () => {
  assert.deepEqual(wrapText('第一行\n   \n第二行', 1000, 20, emMeasure), ['第一行', '', '第二行'])
  assert.deepEqual(wrapText('\n开头\n', 1000, 20, emMeasure), ['开头'])
})

test('returns no lines for empty content', () => {
  const layout = layoutText(
    { text: '   ', width: 200, height: 100, fontSize: 40, lineHeight: 1.2, maxLines: 2 },
    emMeasure,
  )
  assert.deepEqual(layout.lines, [])
  assert.equal(layout.overflow, false)
})

test('shrinks the font size until the content fits', () => {
  const layout = layoutText(
    { text: '一二三四五六七八', width: 200, height: 300, fontSize: 64, lineHeight: 1.2, maxLines: 2 },
    emMeasure,
  )
  assert.ok(layout.fontSize < 64)
  assert.equal(layout.lines.length, 2)
  assert.equal(layout.overflow, false)
  assert.ok(layout.requiredHeight <= 300)
})

test('reports overflow when even the smallest font cannot fit', () => {
  const text = '一二三四五六七八九十'.repeat(6)
  const layout = layoutText({ text, width: 60, height: 40, fontSize: 40, lineHeight: 1.2, maxLines: 2 }, emMeasure)
  assert.equal(layout.overflow, true)
  assert.equal(layout.lines.length, 2)
  assert.ok(layout.clippedLines > 0)
})

test('reports height overflow when line count is within maxLines', () => {
  const layout = layoutText(
    { text: '一二三四五六七八九十', width: 1000, height: 20, fontSize: 40, lineHeight: 1.2, maxLines: 3 },
    emMeasure,
  )
  assert.equal(layout.totalLines, 1)
  assert.equal(layout.overflow, true)
})

test('layoutTextBlock reads TextBlock fields', () => {
  const block = {
    content: '一二三四五六',
    width: 120,
    height: 120,
    fontSize: 40,
    lineHeight: 1.2,
    maxLines: 2,
  }
  const layout = layoutTextBlock(block, emMeasure)
  assert.equal(layout.overflow, false)
  assert.deepEqual(layout.lines, ['一二三', '四五六'])
})

test('estimateTextWidth charges full em for CJK and less for latin', () => {
  assert.equal(estimateTextWidth('中', 40), 40)
  assert.ok(estimateTextWidth('abc', 40) < 3 * 40)
  assert.ok(estimateTextWidth('abc', 40) > 0)
})
