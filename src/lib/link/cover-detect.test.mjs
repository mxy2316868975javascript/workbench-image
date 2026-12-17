import assert from 'node:assert/strict'
import test from 'node:test'
import { fallbackExtraCover, hasExternalCover, parseCoverModeResult } from './cover-detect.ts'

test('parses both cover modes and clamps confidence', () => {
  assert.deepEqual(parseCoverModeResult('{"mode":"first-image-cover","confidence":1.2,"reason":"标题页"}'), {
    mode: 'first-image-cover',
    confidence: 1,
    reason: '标题页',
  })
  assert.equal(parseCoverModeResult('{"mode":"extra-cover","confidence":-1,"reason":""}').mode, 'extra-cover')
})

test('rejects malformed cover mode output so chatJson can retry', () => {
  assert.throws(() => parseCoverModeResult('{"mode":"maybe"}'), /封面判断结果/)
  assert.throws(() => parseCoverModeResult('{}'), /封面判断结果/)
})

test('external platform cover always keeps all content pages', () => {
  assert.equal(
    hasExternalCover({ coverUrl: 'https://example.com/cover.jpg', imageUrls: ['https://example.com/1.jpg'] }),
    true,
  )
  assert.equal(
    hasExternalCover({ coverUrl: 'https://example.com/1.jpg', imageUrls: ['https://example.com/1.jpg'] }),
    false,
  )
  assert.equal(fallbackExtraCover('失败').mode, 'extra-cover')
})
