import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CONTENT_NODE_STATUS_META,
  CONTENT_RUN_STATUS_META,
  edgeTone,
  formatDetail,
  formatDuration,
  isRetryableStatus,
} from './status.ts'

test('node status meta covers every status with label, tone and border', () => {
  const statuses = ['idle', 'running', 'waiting_human', 'success', 'warning', 'error', 'skipped']
  for (const status of statuses) {
    const meta = CONTENT_NODE_STATUS_META[status]
    assert.ok(meta, `missing meta for ${status}`)
    assert.ok(meta.label.length > 0)
    assert.ok(meta.tone.length > 0)
    assert.ok(meta.border.length > 0)
  }
  assert.equal(CONTENT_NODE_STATUS_META.error.tone, 'danger')
  assert.equal(CONTENT_NODE_STATUS_META.waiting_human.tone, 'warn')
})

test('run status meta labels the six run states', () => {
  assert.deepEqual(Object.keys(CONTENT_RUN_STATUS_META).sort(), [
    'canceled',
    'error',
    'idle',
    'running',
    'success',
    'waiting_human',
  ])
  assert.equal(CONTENT_RUN_STATUS_META.error.tone, 'danger')
})

test('edge tone follows the downstream node', () => {
  assert.equal(edgeTone('success', 'running'), 'active')
  assert.equal(edgeTone('success', 'error'), 'error')
  assert.equal(edgeTone('success', 'waiting_human'), 'warn')
  assert.equal(edgeTone('success', 'warning'), 'warn')
})

test('edge between progressed nodes is done, otherwise idle', () => {
  assert.equal(edgeTone('success', 'success'), 'done')
  assert.equal(edgeTone('warning', 'skipped'), 'done')
  assert.equal(edgeTone('idle', 'idle'), 'idle')
})

test('only failed and warning nodes are retryable', () => {
  assert.equal(isRetryableStatus('error'), true)
  assert.equal(isRetryableStatus('warning'), true)
  assert.equal(isRetryableStatus('success'), false)
  assert.equal(isRetryableStatus('idle'), false)
})

test('formatDuration returns null before start and rounds to seconds/minutes', () => {
  assert.equal(formatDuration(null, null), null)
  assert.equal(formatDuration(1_000, 13_400), '12s')
  assert.equal(formatDuration(1_000, 65_000), '1m4s')
  assert.equal(formatDuration(1_000, 500), '0s')
  assert.equal(formatDuration(1_000, null, 13_000), '12s')
})

test('formatDetail handles primitives, objects and truncation', () => {
  assert.equal(formatDetail(undefined), null)
  assert.equal(formatDetail(null), null)
  assert.equal(formatDetail('   '), null)
  assert.equal(formatDetail('已生成 2 格'), '已生成 2 格')
  assert.equal(formatDetail(3), '3')
  assert.equal(formatDetail({ ok: true }), '{\n  "ok": true\n}')
  assert.equal(formatDetail('abcdef', 3), 'abc…')
  assert.ok(formatDetail({ text: 'x'.repeat(40) }, 12).endsWith('\n…'))
})
