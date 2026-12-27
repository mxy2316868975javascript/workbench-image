import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyImageRetryFailure } from './image-retry.ts'

const emptyCheck = { matched: true, missing: [], extra: [], mismatched: [] }

test('classifies signature and text verification failures with LLM rewrite feedback', () => {
  const own = classifyImageRetryFailure({
    cover: false,
    drawnSignature: ['作者名'],
    hits: [],
    unexpected: [],
    check: emptyCheck,
  })
  assert.equal(own?.kind, 'self-signature')
  assert.ok(own?.failure.signature?.includes('作者名'))
  assert.match(own?.exhaustedMessage ?? '', /自行绘制了署名/)

  const third = classifyImageRetryFailure({
    cover: true,
    drawnSignature: [],
    hits: ['@某作者'],
    unexpected: [],
    check: emptyCheck,
  })
  assert.equal(third?.kind, 'third-party-signature')
  assert.match(third?.failure.message ?? '', /第三方作者署名/)

  const extra = classifyImageRetryFailure({
    cover: true,
    drawnSignature: [],
    hits: [],
    unexpected: ['第一期'],
    check: emptyCheck,
  })
  assert.equal(extra?.kind, 'cover-extra-text')
  assert.deepEqual(extra?.failure.extra, ['第一期'])

  const missing = classifyImageRetryFailure({
    cover: false,
    drawnSignature: [],
    hits: [],
    unexpected: [],
    check: {
      matched: false,
      missing: ['图上文字'],
      extra: [],
      mismatched: [{ expected: '正确', actual: '错误' }],
    },
  })
  assert.equal(missing?.kind, 'missing-text')
  assert.deepEqual(missing?.failure.missing, ['图上文字'])
  assert.deepEqual(missing?.failure.mismatched, ['错误≠正确'])
  assert.equal(missing?.exhaustedMessage, null)
})

test('non-cover extra text is not a retry and clean results return null', () => {
  assert.equal(
    classifyImageRetryFailure({
      cover: false,
      drawnSignature: [],
      hits: [],
      unexpected: ['多余文字'],
      check: emptyCheck,
    }),
    null,
  )
  assert.equal(
    classifyImageRetryFailure({
      cover: true,
      drawnSignature: [],
      hits: [],
      unexpected: [],
      check: emptyCheck,
    }),
    null,
  )
})
