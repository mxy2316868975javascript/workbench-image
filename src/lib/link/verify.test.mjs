import assert from 'node:assert/strict'
import test from 'node:test'
import { compareLines, findUnexpectedText } from './text-compare.ts'

test('reports full match when every line is present', () => {
  const result = compareLines(['第一行', '第二行'], ['第一行', '第二行'])
  assert.equal(result.matched, true)
  assert.deepEqual(result.missing, [])
  assert.deepEqual(result.extra, [])
})

test('ignores punctuation and whitespace differences', () => {
  const result = compareLines(['1. 忘忧草其实是黄花菜。'], ['1 忘忧草其实是黄花菜'])
  assert.equal(result.matched, true)
})

test('reports missing lines', () => {
  const result = compareLines(['第一行', '第二行'], ['第一行'])
  assert.equal(result.matched, false)
  assert.deepEqual(result.missing, ['第二行'])
})

test('reports extra lines', () => {
  const result = compareLines(['第一行'], ['第一行', '多出来的一行'])
  assert.equal(result.matched, false)
  assert.deepEqual(result.extra, ['多出来的一行'])
})

test('treats malformed glyph reports as mismatched even when OCR reads the expected line', () => {
  const result = compareLines(
    ['异宠：一只稀有球蟒'],
    ['异宠：一只稀有球蟒'],
    [],
    [{ char: '蟒', line: '异宠：一只稀有球蟒', detail: '右半部分少一点' }],
  )
  assert.equal(result.matched, false)
  assert.equal(result.mismatched.length, 1)
  assert.equal(result.mismatched[0]?.expected, '异宠：一只稀有球蟒')
  assert.equal(result.mismatched[0]?.actual, '蟒（右半部分少一点）')
})

test('pairs near-length lines as mismatched characters', () => {
  const result = compareLines(['忘忧草其实是黄花菜'], ['忘忧草其实是黄花莱'])
  assert.equal(result.matched, false)
  assert.equal(result.mismatched.length, 1)
  assert.equal(result.mismatched[0]?.expected, '忘忧草其实是黄花菜')
  assert.equal(result.mismatched[0]?.actual, '忘忧草其实是黄花莱')
})

test('matches a line split across several OCR lines', () => {
  const result = compareLines(['1. The daylily is edible'], ['1.', 'The daylily is edible'])
  assert.equal(result.matched, true)
})

test('matches several expected lines merged into one OCR line', () => {
  const result = compareLines(['第一行', '第二行'], ['第一行第二行'])
  assert.equal(result.matched, true)
})

test('flags labels, numbers and diagram text that are not expected', () => {
  const hits = findUnexpectedText(['500', 'Stomach', 'Size', 'Lone', '风油精', '@嗨 momo', 'I', '·'], ['@嗨 momo'])
  assert.deepEqual(hits, ['500', 'Stomach', 'Size', 'Lone', '风油精'])
})

test('keeps the allowed signature and expected title lines out of the hit list', () => {
  assert.deepEqual(findUnexpectedText(['水在真空里先沸腾再结冰', '@嗨 momo'], ['@嗨 momo']), ['水在真空里先沸腾再结冰'])
})

test('allowed signature lines do not show up as extra or mismatched text', () => {
  const result = compareLines(['第一行', '第二行'], ['第一行', '@嗨momo'], ['@嗨 momo'])
  assert.equal(result.matched, false)
  assert.deepEqual(result.missing, ['第二行'])
  assert.deepEqual(result.extra, [])
  assert.deepEqual(result.mismatched, [])
})
