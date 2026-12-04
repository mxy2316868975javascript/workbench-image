import assert from 'node:assert/strict'
import test from 'node:test'
import { createCharacterShot, createThreeViewShots, ensureThreeViewShots, THREE_VIEW_NEGATIVE } from './draft.ts'
import { validateDraft } from './validate.ts'

function draftWith(shots) {
  return {
    name: '测试角色',
    species: '',
    proportion: '',
    face: '',
    palette: [],
    outfit: '',
    markers: '',
    lineStyle: '',
    style: '',
    locks: [],
    flexible: '',
    notes: '',
    tags: [],
    shots,
    generation: {
      negativePrompt: '',
      seedMode: 'random',
      seed: null,
      consistency: { mode: 'off', threshold: 80, maxRetries: 0 },
    },
    threeViewsInitialized: false,
  }
}

test('三视图槽位是 full、1024x1536、reference，并带独立负向词', () => {
  const views = createThreeViewShots()
  assert.deepEqual(
    views.map((shot) => shot.view),
    ['front', 'side', 'back'],
  )
  for (const shot of views) {
    assert.equal(shot.promptMode, 'full')
    assert.equal(shot.size, '1024x1536')
    assert.equal(shot.role, 'reference')
    assert.equal(shot.negativePrompt, THREE_VIEW_NEGATIVE)
    assert.ok(shot.prompt.length > 100)
    assert.ok(!shot.prompt.includes('FRONT'))
    assert.ok(!shot.prompt.includes('SIDE'))
    assert.ok(!shot.prompt.includes('BACK'))
  }
})

test('ensureThreeViewShots 只补缺失槽位，并在 flag 后停止自动补', () => {
  const base = draftWith([
    createCharacterShot({ purpose: '封面', prompt: '封面提示词', role: 'cover' }),
    createThreeViewShots()[0],
  ])

  const ensured = ensureThreeViewShots(base)
  assert.equal(ensured.threeViewsInitialized, true)
  assert.deepEqual(
    ensured.shots.map((shot) => shot.view),
    [null, 'front', 'side', 'back'],
  )
  assert.deepEqual(validateDraft(ensured, 0), [])

  const again = ensureThreeViewShots(ensured)
  assert.equal(again.shots.length, ensured.shots.length)

  const deleted = {
    ...ensured,
    shots: ensured.shots.filter((shot) => shot.view !== 'side' && shot.view !== 'back'),
  }
  assert.equal(ensureThreeViewShots(deleted).shots.length, deleted.shots.length)
})
