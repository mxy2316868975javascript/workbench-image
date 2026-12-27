import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildNailPlans,
  createNailDraft,
  mergeNailPlans,
  resetNailSlots,
  sourceDependentSlots,
  syncNailPlans,
} from './plan.ts'

const CONCEPT = {
  code: 'NC-test0001',
  name: 'Milky French',
  shape: 'almond',
  length: 'medium',
  sizeSystem: 'S',
  palette: 'Milky white #F3E7D3',
  style: 'Glossy French',
  decorations: '2mm rhinestones x3 at cuticle arc',
  notes: 'A clean milky French set.',
  designPrompt: 'Milky white base with thin French tips and rhinestone accents.',
  fingers: ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((finger) => ({
    finger,
    detail: `${finger}: milky white #F3E7D3 glossy base, no motif, no hardware.`,
  })),
  copy: { title: 'Milky French Nails', description: 'Glossy press-ons.', tags: ['press on nails', 'french nails'] },
}

test('listing draft builds nine base slots in order', () => {
  const draft = createNailDraft('listing')
  assert.deepEqual(
    draft.plans.map((plan) => plan.slot),
    ['hero', 'full-set', 'hand', 'lifestyle', 'detail', 'light-change', 'size-guide', 'apply-guide', 'whats-included'],
  )
  assert.equal(draft.plans.length, 9)
  assert.equal(draft.plans[0].width, 1080)
  assert.equal(draft.plans[0].requestSize, '1024x1024')
  assert.equal(draft.plans[6].kind, 'composite')
  assert.equal(draft.plans[7].kind, 'composite')
  assert.equal(draft.plans[8].kind, 'composite')
  assert.ok(draft.plans.every((plan) => plan.selected && plan.status === 'pending'))
  assert.match(draft.plans[1].prompt, /Overhead flat lay photograph of the complete 10-piece press-on nail set/)
  assert.match(draft.plans[1].prompt, /exactly 10 nails arranged in two neat rows of 5/)
  assert.match(draft.plans[5].prompt, /split into two equal side-by-side panels/)
  assert.doesNotMatch(draft.plans[1].prompt, /reference image/i)
  assert.doesNotMatch(draft.plans[5].prompt, /reference image/i)
  assert.equal(draft.plans[6].prompt, '')
  assert.equal(draft.plans[7].prompt, '')
  assert.equal(draft.plans[8].prompt, '')
  assert.equal(draft.plans[8].width, 1080)
  assert.equal(draft.plans[8].height, 1080)
})

test('brand card is appended only when enabled', () => {
  const draft = createNailDraft('listing')
  draft.includeBrandCard = true
  const plans = buildNailPlans(draft)
  assert.equal(plans.length, 10)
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

test('sync keeps the locked concept and only refreshes slot prompts', () => {
  const draft = createNailDraft('listing', { concept: CONCEPT })
  const synced = syncNailPlans({ ...draft, spec: { ...draft.spec, shape: 'oval', length: 'short' } })
  assert.equal(synced.concept?.code, CONCEPT.code)
  assert.equal(synced.concept?.name, CONCEPT.name)
  assert.match(synced.plans[0].prompt, /Nail shape: Oval \(oval\)/)
  assert.match(synced.plans[0].prompt, /Nail length: Short \(short\)/)
  assert.match(synced.plans[0].prompt, /Design name: Milky French/)
})

test('source change invalidates affected slots while preserving selection and unrelated slots', () => {
  const listing = createNailDraft('listing')
  listing.includeBrandCard = true
  listing.plans = buildNailPlans(listing)
  const designSlots = sourceDependentSlots(listing, 'design')
  assert.ok(designSlots.includes('hero'))
  assert.ok(designSlots.includes('full-set'))
  assert.ok(designSlots.includes('size-guide'))
  assert.ok(designSlots.includes('whats-included'))
  assert.ok(designSlots.includes('brand-card'))
  assert.ok(!designSlots.includes('apply-guide'))

  const preview = createNailDraft('preview')
  preview.handImageId = 'hand-1'
  assert.deepEqual(sourceDependentSlots(preview, 'hand'), ['preview-full', 'preview-close'])

  listing.plans = listing.plans.map((plan) => ({ ...plan, status: 'done', selected: false }))
  const reset = resetNailSlots(listing, ['hero', 'size-guide'])
  const bySlot = new Map(reset.plans.map((plan) => [plan.slot, plan]))
  assert.equal(bySlot.get('hero')?.status, 'pending')
  assert.equal(bySlot.get('size-guide')?.status, 'pending')
  assert.equal(bySlot.get('hero')?.selected, false)
  assert.equal(bySlot.get('full-set')?.status, 'done')
})
