import assert from 'node:assert/strict'
import test from 'node:test'
import { createPendingWritesTracker } from './pendingWrites.ts'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('wait resolves after all tracked writes settle including failures', async () => {
  const tracker = createPendingWritesTracker()
  const first = deferred()
  const second = deferred()
  tracker.track(first.promise)
  tracker.track(second.promise)
  let done = false
  const waiting = tracker.wait().then(() => {
    done = true
  })
  await Promise.resolve()
  assert.equal(done, false)
  first.resolve('ok')
  second.reject(new Error('boom'))
  await waiting
  assert.equal(done, true)
})

test('wait resolves immediately when nothing is tracked and handles new writes while waiting', async () => {
  const tracker = createPendingWritesTracker()
  await tracker.wait()
  const first = deferred()
  const second = deferred()
  tracker.track(first.promise)
  const waiting = tracker.wait()
  tracker.track(second.promise)
  first.resolve()
  second.resolve()
  await waiting
})
