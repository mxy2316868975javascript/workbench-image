import assert from 'node:assert/strict'
import test from 'node:test'
import { extractJson } from './extract-json.ts'
import { parseChatJsonContent } from './jsonContent.ts'

test('parseChatJsonContent rejects length-truncated JSON instead of accepting repaired partial data', () => {
  const parsed = parseChatJsonContent(
    { content: '{"shape":"almond","style":"French"', reasoning: '', finishReason: 'length' },
    (raw) => extractJson(raw),
  )
  assert.equal(parsed.ok, false)
  assert.equal(parsed.truncated, true)
})

test('parseChatJsonContent accepts a complete JSON body even when finishReason is length', () => {
  const parsed = parseChatJsonContent({ content: '{"shape":"almond"}', reasoning: '', finishReason: 'length' }, (raw) =>
    extractJson(raw),
  )
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.ok ? parsed.data : null, { shape: 'almond' })
})

test('parseChatJsonContent still allows truncation repair when finishReason is stop', () => {
  const parsed = parseChatJsonContent(
    { content: '```json\n{"shape":"almond"', reasoning: '', finishReason: 'stop' },
    (raw) => extractJson(raw),
  )
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.ok ? parsed.data : null, { shape: 'almond' })
})

test('parseChatJsonContent ignores truncated reasoning when finishReason is length', () => {
  const parsed = parseChatJsonContent({ content: '', reasoning: '{"shape":"almond"', finishReason: 'length' }, (raw) =>
    extractJson(raw),
  )
  assert.equal(parsed.ok, false)
  assert.equal(parsed.truncated, true)
})
