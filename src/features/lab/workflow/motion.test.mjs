import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveStatusMotion, shouldPlayEntrance } from './motionModel.ts'

test('idle -> running triggers only the activation signal', () => {
  assert.deepEqual(resolveStatusMotion('idle', 'running'), {
    activate: true,
    settle: false,
    fail: false,
    ready: false,
  })
})

test('running -> success triggers the completion signal', () => {
  assert.deepEqual(resolveStatusMotion('running', 'success'), {
    activate: false,
    settle: true,
    fail: false,
    ready: false,
  })
})

test('running -> error triggers the failure signal', () => {
  assert.deepEqual(resolveStatusMotion('running', 'error'), {
    activate: false,
    settle: false,
    fail: true,
    ready: false,
  })
})

test('idle -> ready triggers the waiting signal', () => {
  assert.deepEqual(resolveStatusMotion('idle', 'ready'), {
    activate: false,
    settle: false,
    fail: false,
    ready: true,
  })
})

test('same status never replays one-shot animations', () => {
  for (const status of ['idle', 'ready', 'running', 'success', 'warning', 'error', 'skipped']) {
    assert.deepEqual(resolveStatusMotion(status, status), {
      activate: false,
      settle: false,
      fail: false,
      ready: false,
    })
  }
})

test('entrance only plays for a fresh session that has not played yet', () => {
  assert.equal(shouldPlayEntrance(false, false), true)
  assert.equal(shouldPlayEntrance(true, false), false)
  assert.equal(shouldPlayEntrance(false, true), false)
  assert.equal(shouldPlayEntrance(true, true), false)
})
