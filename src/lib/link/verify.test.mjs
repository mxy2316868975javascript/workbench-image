import assert from 'node:assert/strict'
import test from 'node:test'
import { compareLines } from './text-compare.ts'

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
