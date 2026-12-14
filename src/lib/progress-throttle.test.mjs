import assert from 'node:assert/strict'
import test from 'node:test'
import { createProgressThrottle, withProgress } from './progress-throttle.ts'

test('首个进度立即写入', () => {
  const writes = []
  const throttle = createProgressThrottle((value) => writes.push(value), 100)

  throttle.push(1)

  assert.deepEqual(writes, [1])
  throttle.dispose()
})

test('窗口内的高频更新合并为最新值', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const writes = []
  const throttle = createProgressThrottle((value) => writes.push(value), 100)

  throttle.push(1)
  throttle.push(2)
  throttle.push(3)
  assert.deepEqual(writes, [1])

  t.mock.timers.tick(99)
  assert.deepEqual(writes, [1])

  t.mock.timers.tick(1)
  assert.deepEqual(writes, [1, 3])

  throttle.push(4)
  t.mock.timers.tick(100)
  assert.deepEqual(writes, [1, 3, 4])
  throttle.dispose()
})

test('dispose 丢弃挂起值并忽略后续 push', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const writes = []
  const throttle = createProgressThrottle((value) => writes.push(value), 100)

  throttle.push(1)
  throttle.push(2)
  throttle.dispose()
  t.mock.timers.tick(500)

  throttle.push(3)
  t.mock.timers.tick(500)

  assert.deepEqual(writes, [1])
})

test('任务失败时也会 dispose 挂起值', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const writes = []
  const throttle = createProgressThrottle((value) => writes.push(value), 100)

  await assert.rejects(
    withProgress(throttle, async () => {
      throttle.push(1)
      throttle.push(2)
      throw new Error('boom')
    }),
  )

  t.mock.timers.tick(500)
  assert.deepEqual(writes, [1])
})
