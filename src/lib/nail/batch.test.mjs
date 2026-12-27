import assert from 'node:assert/strict'
import test from 'node:test'
import { batchProjects, buildNailBatchDrafts, groupNailProjects } from './batch.ts'

function concept(index, name) {
  return {
    code: `NC-test000${index}`,
    name,
    shape: 'coffin',
    length: 'long',
    sizeSystem: 'M',
    palette: `Color ${index} #B08B71, Color ${index} accent #D8A7A7`,
    style: `Style ${index} glossy finish`,
    decorations: `2mm rhinestones x${index + 2} at cuticle arc`,
    notes: `English summary for design ${index}.`,
    designPrompt: `Detailed English design brief ${index} with per-finger details.`,
    fingers: ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((finger) => ({
      finger,
      detail: `${finger} design ${index} detail.`,
    })),
    copy: {
      title: `Design ${index} Press-On Nails`,
      description: `English listing description ${index}.`,
      tags: ['press on nails', `style ${index}`, 'nail art'],
    },
  }
}

function project(id, batch) {
  return { id, updatedAt: 1, draft: { name: id, batch } }
}

const batch = (index, id = 'b1', size = 3) => ({
  id,
  name: '春季批次',
  index,
  size,
  createdAt: '2026-12-24T00:00:00.000Z',
})

test('group projects keeps singles and sorts batch children by index', () => {
  const projects = [
    project('single-1', null),
    project('b1-3', batch(2)),
    project('b2-1', batch(0, 'b2', 2)),
    project('b1-1', batch(0)),
    project('b1-2', batch(1)),
    project('single-2', null),
  ]
  const groups = groupNailProjects(projects)
  assert.deepEqual(
    groups.map((group) =>
      group.kind === 'batch' ? `${group.id}:${group.projects.map((item) => item.id).join(',')}` : group.id,
    ),
    ['single-1', 'b1:b1-1,b1-2,b1-3', 'b2:b2-1', 'single-2'],
  )
  const firstBatch = groups[1]
  assert.equal(firstBatch.kind, 'batch')
  assert.equal(firstBatch.name, '春季批次')
  assert.equal(firstBatch.projects.length, 3)
})

test('batchProjects filters one batch in index order', () => {
  const projects = [project('a', batch(1, 'b1')), project('b', batch(0, 'b2')), project('c', batch(0, 'b1'))]
  assert.deepEqual(
    batchProjects(projects, 'b1').map((item) => item.id),
    ['c', 'a'],
  )
  assert.deepEqual(batchProjects(projects, 'missing'), [])
})

test('buildNailBatchDrafts creates independent English sub-projects from LLM concepts', () => {
  const concepts = [concept(1, 'Aurora Chrome French'), concept(2, 'Midnight Cat-Eye'), concept(3, 'Daisy Jelly Ombre')]
  const { batch: info, drafts } = buildNailBatchDrafts({
    name: 'Spring Collection',
    concepts,
    platform: 'etsy',
    spec: { shape: 'coffin', length: 'long', sizeSystem: 'M' },
    brand: 'Momo Nails',
    skuPrefix: 'PA',
    batchId: 'batch-fixed',
    createdAt: '2026-12-24T00:00:00.000Z',
  })
  assert.equal(info.size, 3)
  assert.equal(info.name, 'Spring Collection')
  assert.equal(drafts.length, 3)
  assert.deepEqual(
    drafts.map((draft) => draft.name),
    ['Aurora Chrome French', 'Midnight Cat-Eye', 'Daisy Jelly Ombre'],
  )
  assert.deepEqual(
    drafts.map((draft) => draft.sku),
    ['PA-01', 'PA-02', 'PA-03'],
  )
  assert.deepEqual(
    drafts.map((draft) => draft.batch?.index),
    [0, 1, 2],
  )
  assert.equal(new Set(drafts.map((draft) => draft.concept?.code)).size, 3)
  for (let index = 0; index < drafts.length; index += 1) {
    const draft = drafts[index]
    const item = concepts[index]
    assert.equal(draft.batch?.id, 'batch-fixed')
    assert.equal(draft.batch?.size, 3)
    assert.equal(draft.language, 'en')
    assert.equal(draft.spec.shape, 'coffin')
    assert.equal(draft.spec.length, 'long')
    assert.equal(draft.spec.sizeSystem, 'M')
    assert.equal(draft.spec.palette, item.palette)
    assert.equal(draft.spec.style, item.style)
    assert.equal(draft.spec.decorations, item.decorations)
    assert.equal(draft.spec.notes, item.notes)
    assert.equal(draft.designPrompt, item.designPrompt)
    assert.deepEqual(draft.copy, item.copy)
    assert.equal(draft.concept?.code, item.code)
    assert.equal(draft.plans.length, 9)
    assert.match(draft.plans[0].prompt, new RegExp(`Design name: ${item.name}`))
    assert.doesNotMatch(draft.plans[0].prompt, /reference image/i)
    assert.match(draft.plans[0].prompt, new RegExp(item.name))
  }
})

test('buildNailBatchDrafts falls back to English batch name and copy', () => {
  const { batch, drafts } = buildNailBatchDrafts({
    name: '  ',
    concepts: [concept(1, 'Aurora Chrome French')],
    platform: 'shopify',
    createdAt: '2026-12-24T00:00:00.000Z',
  })
  assert.equal(batch.name, 'Nail Collection 2026-12-24')
  assert.equal(drafts[0].name, 'Aurora Chrome French')
})
