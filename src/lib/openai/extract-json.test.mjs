import assert from 'node:assert/strict'
import test from 'node:test'
import { extractJson } from './extract-json.ts'

test('parses plain JSON and fenced JSON', () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 })
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 })
  assert.deepEqual(extractJson('```\n{"a":1}\n```'), { a: 1 })
})

test('ignores leading explanation and trailing notes', () => {
  assert.deepEqual(extractJson('好的，结果如下：{"a":1} 以上。'), { a: 1 })
  assert.deepEqual(extractJson('这是分析。\n```json\n{"a":1}\n```\n请查收。'), { a: 1 })
})

test('keeps braces inside strings intact', () => {
  assert.deepEqual(extractJson('{"text":"a { b } c","list":["}"]}'), { text: 'a { b } c', list: ['}'] })
})

test('parses array output', () => {
  assert.deepEqual(extractJson('[{"a":1},{"b":2}]'), [{ a: 1 }, { b: 2 }])
})

test('repairs a truncated object', () => {
  assert.deepEqual(extractJson('{"images":[{"index":0,'), { images: [{ index: 0 }] })
  assert.deepEqual(extractJson('{"a":{"b":1'), { a: { b: 1 } })
})

test('repairs a truncated array of objects', () => {
  const value = extractJson('{"segments":[{"text":"第一条"},{"text":"第二')
  assert.ok(Array.isArray(value.segments))
})

test('throws with raw detail when nothing parses', () => {
  assert.throws(
    () => extractJson('完全不是 JSON'),
    (error) => error instanceof Error && error.message.includes('没有返回可解析的 JSON'),
  )
})
