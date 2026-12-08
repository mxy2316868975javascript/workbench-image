import assert from 'node:assert/strict'
import test from 'node:test'
import { canExportPage, createCandidateSession, getSlot, guardRunningRequests } from './candidateSession.ts'

async function* batch(...urls) {
  yield* urls
}

test('generating only caches; preview is local, cancel restores, confirm calls the draft owner once', async () => {
  const store = createCandidateSession()
  const api = store.getState()
  const slot = () => getSlot(store.getState(), 'p', 0)
  await api.generate('p', 0, () => batch('a', 'b', 'a'))
  assert.deepEqual(new Set(slot().candidates), new Set(['a', 'b']))
  assert.equal(slot().candidates.length, 2)
  assert.equal(slot().trial, null)
  let persisted = 'old'
  api.preview('p', 0, 'a')
  assert.equal(slot().trial ?? persisted, 'a')
  assert.equal(getSlot(store.getState(), 'p', 1).trial, null)
  assert.equal(persisted, 'old')
  api.cancel('p', 0)
  assert.equal(slot().trial ?? persisted, 'old')
  api.preview('p', 0, 'b')
  const patches = []
  const patch = (url) => {
    patches.push(url)
    persisted = url
  }
  api.confirm('p', 0, patch)
  api.confirm('p', 0, patch)
  assert.deepEqual(patches, ['b'])
  assert.equal(slot().trial, null)
  assert.equal(slot().trial ?? persisted, 'b')
})

test('unsaved candidates keep the save error and can be registered after retry', async () => {
  const store = createCandidateSession()
  const api = store.getState()
  const slot = () => getSlot(store.getState(), 'p', 0)
  const feed = async function* () {
    yield { url: 'a', imageId: 'id-a' }
    yield { url: 'b', saveError: 'quota', historyId: 'h-1' }
  }

  await api.generate('p', 0, feed)
  assert.deepEqual(slot().imageIds, { a: 'id-a' })
  assert.deepEqual(slot().unsaved, { b: { message: 'quota', historyId: 'h-1' } })
  assert.equal(slot().saveError, 'quota')

  api.registerImage('p', 0, 'b', 'id-b')
  assert.deepEqual(slot().imageIds, { a: 'id-a', b: 'id-b' })
  assert.deepEqual(slot().unsaved, {})
  assert.equal(slot().saveError, null)
})

test('a delayed request always completes for its original slot, even after another page starts', async () => {
  const store = createCandidateSession()
  const api = store.getState()
  const gate = Promise.withResolvers()
  const task = api.generate('old', 1, async function* () {
    await gate.promise
    yield 'old-image'
  })
  assert.equal(getSlot(store.getState(), 'old', 1).status, 'streaming')
  assert.equal((await api.generate('old', 1, () => batch('duplicate request'))).started, false)
  await api.generate('new', 1, () => batch('new-image'))
  gate.resolve()
  await task
  assert.deepEqual(getSlot(store.getState(), 'old', 1).candidates, ['old-image'])
  assert.deepEqual(getSlot(store.getState(), 'new', 1).candidates, ['new-image'])
})

test('stopped streams discard late completions but retain already received candidates', async () => {
  const store = createCandidateSession()
  const api = store.getState()
  const gate = Promise.withResolvers()
  const received = Promise.withResolvers()
  const task = api.generate('p', 0, async function* () {
    yield 'first'
    received.resolve()
    await gate.promise
    yield 'late'
  })
  await received.promise
  api.stop('p', 0)
  gate.resolve()
  await task
  const slot = getSlot(store.getState(), 'p', 0)
  assert.equal(slot.status, 'aborted')
  assert.deepEqual(slot.candidates, ['first'])
})

test('external abort signal stops the active feed and reports aborted', async () => {
  const store = createCandidateSession()
  const api = store.getState()
  const controller = new AbortController()
  const gate = Promise.withResolvers()
  const received = Promise.withResolvers()
  const task = api.generate(
    'p',
    0,
    async function* () {
      yield 'first'
      received.resolve()
      await gate.promise
      yield 'late'
    },
    { signal: controller.signal },
  )
  await received.promise
  controller.abort()
  gate.resolve()
  const result = await task
  assert.equal(result.started, true)
  assert.equal(result.status, 'aborted')
  assert.deepEqual(getSlot(store.getState(), 'p', 0).candidates, ['first'])
})

test('slot count, candidate count and string budget are bounded; new batches do not dislodge the trial', async () => {
  const store = createCandidateSession({ maxSlots: 2, maxCharsPerSlot: 10 })
  const api = store.getState()
  await api.generate('p', 0, () => batch('12345'))
  api.preview('p', 0, '12345')
  await api.generate('p', 0, () => batch('67890', 'abcde'))
  assert.deepEqual(getSlot(store.getState(), 'p', 0).candidates, ['abcde', '12345'])
  await api.generate('q', 1, () => batch(...'0123456789'))
  assert.equal(getSlot(store.getState(), 'q', 1).candidates.length, 8)
  await api.generate('r', 0, () => batch('r'))
  assert.equal(store.getState().slots.size, 2)
  assert.deepEqual(getSlot(store.getState(), 'q', 1).candidates, [])
  assert.equal(getSlot(store.getState(), 'p', 0).trial, '12345')
})

test('reload warning lasts until the last in-flight request settles', async () => {
  const store = createCandidateSession()
  const target = new EventTarget()
  const cleanup = guardRunningRequests(store, target)
  const canUnload = () => target.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  const gates = [Promise.withResolvers(), Promise.withResolvers()]
  assert.equal(canUnload(), true)
  const tasks = gates.map((gate, i) =>
    store.getState().generate('p', i, async function* () {
      await gate.promise
      yield 'done'
    }),
  )
  assert.equal(canUnload(), false)
  gates[0].resolve()
  await tasks[0]
  assert.equal(canUnload(), false)
  gates[1].resolve()
  await tasks[1]
  assert.equal(canUnload(), true)
  cleanup()
})

test('export requires two decoded committed sources, no trial, and ready fonts', () => {
  const check = (overrides = {}) =>
    canExportPage({
      selected: ['a', 'b'],
      loaded: ['a', 'b'],
      trials: [null, null],
      fontReady: true,
      ...overrides,
    })
  assert.equal(check(), true)
  for (const invalid of [
    { loaded: ['a', null] },
    { selected: [null, 'b'] },
    { loaded: ['old', 'b'] },
    { trials: [null, 'b'] },
    { fontReady: false },
  ]) {
    assert.equal(check(invalid), false)
  }
})

test('completed candidates can carry a persisted image id for selection', async () => {
  const store = createCandidateSession()
  const api = store.getState()
  await api.generate('p', 0, () =>
    (async function* () {
      yield { url: 'data:image/png;base64,a', imageId: 'img-a' }
      yield 'data:image/png;base64,b'
    })(),
  )
  assert.equal(api.getImageId('p', 0, 'data:image/png;base64,a'), 'img-a')
  assert.equal(api.getImageId('p', 0, 'data:image/png;base64,b'), null)
  api.previewImage('p', 0, 'data:image/png;base64,b', 'img-b')
  assert.equal(getSlot(store.getState(), 'p', 0).trial, 'data:image/png;base64,b')
  assert.equal(api.getImageId('p', 0, 'data:image/png;base64,b'), 'img-b')
})
