import assert from 'node:assert/strict'
import test from 'node:test'
import { buildNailPlans, createNailDraft, mergeNailPlans, syncNailPlans } from './plan.ts'

test('listing draft builds six base slots in order', () => {
  const draft = createNailDraft('listing')
  assert.deepEqual(
    draft.plans.map((plan) => plan.slot),
    ['hero', 'hand', 'lifestyle', 'detail', 'size-guide', 'apply-guide'],
  )
  assert.equal(draft.plans.length, 6)
  assert.equal(draft.plans[0].width, 1080)
  assert.equal(draft.plans[0].requestSize, '1024x1024')
  assert.equal(draft.plans[4].kind, 'composite')
  assert.ok(draft.plans.every((plan) => plan.selected && plan.status === 'pending'))
  assert.ok((draft.plans[0].prompt ?? '').length > 50)
  assert.equal(draft.plans[4].prompt, '')
})

test('brand card is appended only when enabled', () => {
  const draft = createNailDraft('listing')
  draft.includeBrandCard = true
  const plans = buildNailPlans(draft)
  assert.equal(plans.length, 7)
  assert.equal(plans.at(-1)?.slot, 'brand-card')
})

test('preview draft uses hand photo aspect ratio and spec card is portrait', () => {
  const draft = createNailDraft('preview')
  draft.handImageId = 'hand-1'
  draft.sourceSizes = { 'hand-1': { width: 3000, height: 4000 } }
  const plans = buildNailPlans(draft)
  assert.deepEqual(
    plans.map((plan) => plan.slot),
    ['preview-full', 'preview-close', 'spec-card'],
  )
  assert.equal(plans[0].width, 1152)
  assert.equal(plans[0].height, 1536)
  assert.equal(plans[0].requestSize, '1152x1536')
  assert.equal(plans[2].width, 1080)
  assert.equal(plans[2].height, 1350)
  assert.equal(plans[2].kind, 'composite')
})

test('sync preserves existing status and selection while updating prompt', () => {
  const draft = createNailDraft('listing')
  draft.plans[0].status = 'done'
  draft.plans[0].selected = false
  draft.spec.palette = 'New Palette'
  const synced = syncNailPlans(draft)
  assert.equal(synced.plans[0].status, 'done')
  assert.equal(synced.plans[0].selected, false)
  assert.match(synced.plans[0].prompt, /New Palette/)
})

test('merge ignores plans whose slot no longer exists', () => {
  const old = createNailDraft('listing').plans
  old[0].status = 'error'
  const next = buildNailPlans(createNailDraft('preview'))
  const merged = mergeNailPlans(old, next)
  assert.equal(merged.length, 3)
  assert.ok(merged.every((plan) => plan.status === 'pending'))
})
