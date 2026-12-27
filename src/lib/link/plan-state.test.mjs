import assert from 'node:assert/strict'
import test from 'node:test'
import { isPlanComplete, resetPlanOutputs, resetPlanOutputsForRole, selectPlanImageRecords } from './plan-state.ts'

function plan(overrides = {}) {
  return {
    index: 0,
    sourceUrl: 'https://example.com/0.webp',
    illustration: '画面描述',
    textLines: ['第一行'],
    imageId: 'image-1',
    status: 'done',
    ...overrides,
  }
}

function record(index, kind, id = `${index}-${kind}`) {
  return { id, index, kind }
}

test('resetPlanOutputs clears status and imageId but keeps the plan text', () => {
  const reset = resetPlanOutputs([
    plan({ index: 0, status: 'done', imageId: 'a' }),
    plan({ index: 1, status: 'error', imageId: 'b' }),
  ])
  assert.deepEqual(
    reset.map((item) => [item.index, item.status, item.imageId]),
    [
      [0, 'idle', null],
      [1, 'idle', null],
    ],
  )
  assert.equal(reset[0].illustration, '画面描述')
  assert.deepEqual(reset[0].textLines, ['第一行'])
})

test('isPlanComplete treats sample and done as complete', () => {
  assert.equal(isPlanComplete(plan({ status: 'sample' })), true)
  assert.equal(isPlanComplete(plan({ status: 'done' })), true)
  assert.equal(isPlanComplete(plan({ status: 'idle' })), false)
  assert.equal(isPlanComplete(plan({ status: 'error' })), false)
  assert.equal(isPlanComplete(plan({ status: 'generating' })), false)
})

test('done plans prefer the generated record', () => {
  const picked = selectPlanImageRecords(
    [record(0, 'sample'), record(0, 'generated')],
    [plan({ index: 0, status: 'done' })],
  )
  assert.equal(picked.get(0)?.kind, 'generated')
})

test('sample plans prefer the sample record even when generated exists', () => {
  const picked = selectPlanImageRecords(
    [record(0, 'generated'), record(0, 'sample')],
    [plan({ index: 0, status: 'sample' })],
  )
  assert.equal(picked.get(0)?.kind, 'sample')
})

test('idle and generating plans restore nothing', () => {
  const records = [record(0, 'sample'), record(0, 'generated')]
  assert.equal(selectPlanImageRecords(records, [plan({ status: 'idle' })]).size, 0)
  assert.equal(selectPlanImageRecords(records, [plan({ status: 'generating' })]).size, 0)
})

test('failed plans keep the last successful image as fallback', () => {
  const picked = selectPlanImageRecords([record(0, 'sample')], [plan({ status: 'error' })])
  assert.equal(picked.get(0)?.kind, 'sample')
})

test('selection does not depend on record order', () => {
  const plans = [plan({ index: 0, status: 'done' })]
  const forward = selectPlanImageRecords([record(0, 'sample'), record(0, 'generated')], plans)
  const reverse = selectPlanImageRecords([record(0, 'generated'), record(0, 'sample')], plans)
  assert.equal(forward.get(0)?.kind, 'generated')
  assert.equal(reverse.get(0)?.kind, 'generated')
})

test('resetPlanOutputs clears failure reason and stopped flag for fresh retries', () => {
  const [reset] = resetPlanOutputs([
    plan({ status: 'error', error: '接口超时', stopped: false }),
    plan({ status: 'idle', error: null, stopped: true }),
  ])
  assert.equal(reset.error, null)
  assert.equal(reset.stopped, false)
})

test('resetPlanOutputsForRole only resets the cover plan and keeps page outputs', () => {
  const plans = [
    plan({ index: 0, role: 'cover', status: 'sample', imageId: 'cover-image', error: 'old' }),
    plan({ index: 1, role: 'page', status: 'done', imageId: 'page-image', error: null }),
  ]
  const reset = resetPlanOutputsForRole(plans, 'cover')
  assert.deepEqual(
    reset.map((item) => [item.index, item.status, item.imageId]),
    [
      [0, 'idle', null],
      [1, 'done', 'page-image'],
    ],
  )
  assert.equal(reset[0]?.error, null)
  assert.equal(reset[1]?.error, null)
})
