import assert from 'node:assert/strict'
import test from 'node:test'
import { runShotQueue } from './shotRun.ts'

for (const late of ['success', 'failure']) {
  test(`stopping during image preparation drops a late ${late} and skips the queue`, async () => {
    const controller = new AbortController()
    const writes = []
    const errors = []
    const started = []
    let release
    const run = runShotQueue(
      ['first', 'second'],
      controller.signal,
      (shot) => {
        started.push(shot)
        return new Promise((resolve, reject) => {
          release = () => (late === 'success' ? resolve('old image') : reject(Error('old error')))
        })
      },
      (shot, image) => writes.push([shot, image]),
      (shot) => errors.push(shot),
    )
    controller.abort()
    await runShotQueue(
      ['replacement'],
      new AbortController().signal,
      async () => 'new image',
      (shot, image) => writes.push([shot, image]),
      (shot) => errors.push(shot),
    )
    release()
    await run
    assert.deepEqual(started, ['first'])
    assert.deepEqual(writes, [['replacement', 'new image']])
    assert.deepEqual(errors, [])
  })
}

test('a single failure does not discard the remaining shots', async () => {
  const outcomes = []
  await runShotQueue(
    [1, 2],
    new AbortController().signal,
    async (shot) => {
      if (shot === 1) throw Error('failed')
      return 'ok'
    },
    (shot, result) => outcomes.push([shot, result]),
    (shot, error) => outcomes.push([shot, error.message]),
  )
  assert.deepEqual(outcomes, [
    [1, 'failed'],
    [2, 'ok'],
  ])
})
