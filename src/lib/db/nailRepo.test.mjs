import assert from 'node:assert/strict'
import test from 'node:test'
import { applyConceptToSpec, parseNailConcept } from '../nail/concept.ts'
import { createNailDraft } from '../nail/plan.ts'
import { sanitizeNailProject, toNailProjectRecord } from './nailRepo.ts'

function makeConcept(name = 'Aurora Chrome French') {
  return parseNailConcept(
    JSON.stringify({
      name,
      shape: 'coffin',
      length: 'long',
      sizeSystem: 'M',
      palette: 'Milky white #F3E7D3, chrome silver #C9CED6',
      style: 'Glossy chrome French',
      decorations: '2mm champagne rhinestones x3 at cuticle arc',
      notes: 'A sharp chrome French set.',
      designPrompt: 'Milky white base with thin chrome French tips and rhinestone accents.',
      fingers: ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((finger) => ({
        finger,
        detail: `${finger}: milky white #F3E7D3 base, glossy finish, no motif, no hardware.`,
      })),
      copy: {
        title: 'Chrome French Press-On Nails',
        description: 'Glossy milky white French tips with chrome edge.',
        tags: ['press on nails', 'chrome nails', 'french nails'],
      },
    }),
  )
}

test('sanitizeNailProject fills defaults and rebuilds plans for a minimal legacy draft', () => {
  const project = sanitizeNailProject({
    id: 'nail-1',
    schemaVersion: 1,
    draft: {
      id: 'nail-1',
      mode: 'listing',
      language: 'zh',
      spec: { shape: 'bad-shape', length: 'medium' },
      plans: [{ slot: 'hero', status: 'done', selected: false }],
    },
  })
  assert.ok(project)
  assert.equal(project?.draft.spec.shape, 'almond')
  assert.equal(project?.draft.spec.length, 'medium')
  assert.equal(project?.draft.plans[0].status, 'done')
  assert.equal(project?.draft.plans[0].selected, false)
  assert.equal(project?.draft.plans.length, 9)
  const bySlot = new Map(project?.draft.plans.map((plan) => [plan.slot, plan]) ?? [])
  for (const slot of ['full-set', 'light-change', 'whats-included']) {
    assert.equal(bySlot.get(slot)?.status, 'pending')
    assert.equal(bySlot.get(slot)?.selected, true)
  }
  assert.equal(bySlot.get('whats-included')?.prompt, '')
  assert.equal(project?.draft.concept, null)
  assert.equal(project?.draft.batch, null)
  assert.equal(project?.draft.language, 'en')
  assert.ok(project?.name)
})

test('sanitizeNailProject recognizes and preserves whats-included plan state', () => {
  const project = sanitizeNailProject({
    id: 'nail-old',
    draft: {
      id: 'nail-old',
      mode: 'listing',
      plans: [
        { slot: 'hero', status: 'done', selected: true },
        { slot: 'whats-included', status: 'done', selected: false },
      ],
    },
  })
  const bySlot = new Map(project?.draft.plans.map((plan) => [plan.slot, plan]) ?? [])
  assert.equal(bySlot.get('whats-included')?.status, 'done')
  assert.equal(bySlot.get('whats-included')?.selected, false)
  assert.equal(bySlot.get('whats-included')?.kind, 'composite')
  assert.equal(project?.draft.plans.length, 9)
})

test('sanitizeNailProject keeps concept and batch membership in English', () => {
  const concept = makeConcept()
  const batch = { id: 'batch-1', name: 'Spring Collection', index: 1, size: 3, createdAt: '2026-12-24T00:00:00.000Z' }
  const draft = createNailDraft('listing', {
    name: concept.name,
    concept,
    batch,
    spec: applyConceptToSpec(createNailDraft('listing').spec, concept),
    designPrompt: concept.designPrompt,
    copy: concept.copy,
  })
  const project = sanitizeNailProject({ id: draft.id, draft })
  assert.ok(project)
  assert.equal(project?.draft.concept?.code, concept.code)
  assert.equal(project?.draft.concept?.name, concept.name)
  assert.deepEqual(project?.draft.batch, batch)
  assert.equal(project?.draft.spec.shape, 'coffin')
  assert.equal(project?.draft.copy.title, 'Chrome French Press-On Nails')
  assert.match(project?.draft.plans[0].prompt ?? '', /Design name: Aurora Chrome French/)
  assert.doesNotMatch(project?.draft.plans[0].prompt ?? '', /reference image/i)
  assert.doesNotMatch(project?.draft.plans[0].prompt ?? '', /[\u4e00-\u9fff]/)
})

test('sanitizeNailProject drops legacy recipe and concept overridden by a design image', () => {
  const legacy = sanitizeNailProject({
    id: 'legacy-1',
    draft: { id: 'legacy-1', language: 'zh', recipe: { code: 'NR-12345678', name: '旧配方' } },
  })
  assert.equal(legacy?.draft.concept, null)
  assert.equal(legacy?.draft.language, 'en')

  const concept = makeConcept()
  const draft = createNailDraft('listing', { concept })
  draft.designImageIds = ['design-1']
  const project = sanitizeNailProject({ id: draft.id, draft })
  assert.equal(project?.draft.concept, null)
})

test('sanitizeNailProject rejects records without an id', () => {
  assert.equal(sanitizeNailProject({ draft: {} }), null)
  assert.equal(sanitizeNailProject(null), null)
})

test('toNailProjectRecord builds the persisted project record with timestamps', () => {
  const draft = createNailDraft('listing', { name: 'Milky French' })
  const record = toNailProjectRecord(draft, 1735689600000)
  assert.equal(record.id, draft.id)
  assert.equal(record.name, 'Milky French')
  assert.equal(record.createdAt, Date.parse(draft.createdAt) || 1735689600000)
  assert.equal(record.updatedAt, 1735689600000)
  assert.equal(record.draft.updatedAt, new Date(1735689600000).toISOString())
})
