import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeNailProject } from './nailRepo.ts'

test('sanitizeNailProject fills defaults and rebuilds plans for a minimal legacy draft', () => {
  const project = sanitizeNailProject({
    id: 'nail-1',
    schemaVersion: 1,
    draft: {
      id: 'nail-1',
      mode: 'listing',
      spec: { shape: 'bad-shape', length: 'medium' },
      plans: [{ slot: 'hero', status: 'done', selected: false }],
    },
  })
  assert.ok(project)
  assert.equal(project?.draft.spec.shape, 'almond')
  assert.equal(project?.draft.spec.length, 'medium')
  assert.equal(project?.draft.plans[0].status, 'done')
  assert.equal(project?.draft.plans[0].selected, false)
  assert.equal(project?.draft.plans.length, 6)
  assert.ok(project?.name)
})

test('sanitizeNailProject rejects records without an id', () => {
  assert.equal(sanitizeNailProject({ draft: {} }), null)
  assert.equal(sanitizeNailProject(null), null)
})
