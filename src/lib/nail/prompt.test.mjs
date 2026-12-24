import assert from 'node:assert/strict'
import test from 'node:test'
import { createNailDraft } from './plan.ts'
import { buildNailPrompt, nailReferenceRoles } from './prompt.ts'

test('listing hand prompt locks design reference and forbids text/anatomy errors', () => {
  const draft = createNailDraft('listing')
  draft.language = 'zh'
  draft.brand = 'Momo Nails'
  draft.spec.palette = '奶油白、香槟金'
  const prompt = buildNailPrompt({
    draft,
    slot: 'hand',
    referenceRoles: ['design', 'hand'],
  })
  assert.match(prompt, /参考图 1 = 穿戴甲设计图/)
  assert.match(prompt, /参考图 2 = 手部\/手模参考/)
  assert.match(prompt, /奶油白、香槟金/)
  assert.match(prompt, /禁止多余手指/)
  assert.match(prompt, /画面内不要出现任何文字/)
})

test('preview prompt only edits the nail area and keeps hand context', () => {
  const draft = createNailDraft('preview')
  const prompt = buildNailPrompt({
    draft,
    slot: 'preview-close',
    referenceRoles: ['hand', 'design'],
  })
  assert.match(prompt, /参考图 1 = 需要编辑的手部照片/)
  assert.match(prompt, /参考图 2 = 穿戴甲设计图/)
  assert.match(prompt, /只修改参考图 1 中指甲区域/)
  assert.match(prompt, /保持参考图 1 的手部姿势/)
  assert.match(prompt, /局部特写预览/)
})

test('all uploads optional: prompts support text-only and partial references', () => {
  const listing = createNailDraft('listing')
  const textOnly = buildNailPrompt({ draft: listing, slot: 'hand', referenceRoles: [] })
  assert.match(textOnly, /本次没有参考图/)
  assert.doesNotMatch(textOnly, /参考图 1 = 穿戴甲设计图/)
  assert.match(textOnly, /【款式规格】/)

  const preview = createNailDraft('preview')
  const handOnly = buildNailPrompt({ draft: preview, slot: 'preview-full', referenceRoles: ['hand'] })
  assert.match(handOnly, /参考图 1 = 需要编辑的手部照片；本次没有设计参考图/)
  const designOnly = buildNailPrompt({ draft: preview, slot: 'preview-full', referenceRoles: ['design'] })
  assert.match(designOnly, /参考图 1 = 穿戴甲设计图/)
  assert.match(designOnly, /本次没有手部照片/)
})

test('reference roles follow slot and available uploads', () => {
  const listing = createNailDraft('listing')
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'hero', hasDesign: false, hasHand: false }), [])
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'hand', hasDesign: false, hasHand: true }), ['hand'])
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'lifestyle', hasDesign: true, hasHand: true }), [
    'design',
  ])
  const preview = createNailDraft('preview')
  assert.deepEqual(nailReferenceRoles({ draft: preview, slot: 'preview-close', hasDesign: true, hasHand: true }), [
    'hand',
    'design',
  ])
  assert.deepEqual(nailReferenceRoles({ draft: preview, slot: 'preview-close', hasDesign: false, hasHand: true }), [
    'hand',
  ])
})

test('composite slots have no image-model prompt', () => {
  const draft = createNailDraft('listing')
  assert.equal(buildNailPrompt({ draft, slot: 'size-guide' }), '')
  assert.equal(buildNailPrompt({ draft, slot: 'apply-guide' }), '')
  assert.equal(buildNailPrompt({ draft, slot: 'brand-card' }), '')
})
