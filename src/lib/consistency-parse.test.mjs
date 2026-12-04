import assert from 'node:assert/strict'
import test from 'node:test'
import { parseScoreResponse } from './consistency-parse.ts'

test('parses fenced JSON, clamps scores and keeps per-index issues', () => {
  const parsed = parseScoreResponse(
    '```json\n{"scores":[{"index":0,"score":120,"issues":["换了喙形"]},{"index":1,"score":-5}]}\n```',
    2,
  )
  assert.equal(parsed[0]?.score, 100)
  assert.deepEqual(parsed[0]?.issues, ['换了喙形'])
  assert.equal(parsed[1]?.score, 0)
})

test('missing or bad entries become null without dropping the batch', () => {
  const parsed = parseScoreResponse('{"scores":[{"score":"high"},{"index":1,"score":72}]}', 3)
  assert.equal(parsed[0], null)
  assert.equal(parsed[1]?.score, 72)
  assert.equal(parsed[2], null)
})

test('non-JSON returns all null', () => {
  assert.deepEqual(parseScoreResponse('not json', 2), [null, null])
})
