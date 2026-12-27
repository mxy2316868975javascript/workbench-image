import assert from 'node:assert/strict'
import test from 'node:test'
import { parseNailConcept } from './concept.ts'
import { createNailDraft } from './plan.ts'
import { buildNailPrompt, nailReferenceRoles } from './prompt.ts'

const CONCEPT = parseNailConcept(
  JSON.stringify({
    name: 'Aurora Chrome French',
    shape: 'coffin',
    length: 'long',
    sizeSystem: 'M',
    palette: 'Milky white #F3E7D3, chrome silver #C9CED6, dusty rose #D8A7A7',
    style: 'Glossy chrome French with modern editorial finish',
    decorations: '2mm champagne rhinestones x3 at cuticle arc on accent nails',
    notes: 'A sharp chrome French set with an aurora accent nail.',
    designPrompt: 'A high-shine neutral base with thin chrome French tips and aurora accent nails.',
    fingers: [
      {
        finger: 'Thumb',
        detail: 'Milky white #F3E7D3 jelly base, glossy finish, solid technique, 2mm rhinestones x3 at cuticle arc.',
      },
      { finger: 'Index', detail: 'Milky white #F3E7D3 base, glossy finish, thin chrome French tip 2mm, no hardware.' },
      { finger: 'Middle', detail: 'Milky white #F3E7D3 base, glossy finish, solid technique, no motif, no hardware.' },
      { finger: 'Ring', detail: 'Dusty rose #D8A7A7 base, aurora finish, ombre technique, star motif, no hardware.' },
      { finger: 'Pinky', detail: 'Milky white #F3E7D3 base, glossy finish, solid technique, no motif, no hardware.' },
    ],
    copy: {
      title: 'Chrome French Press-On Nails',
      description: 'Glossy milky white French tips with a dusty rose aurora accent.',
      tags: ['press on nails', 'chrome nails', 'french nails'],
    },
  }),
)

test('listing hand prompt locks design reference and forbids text/anatomy errors', () => {
  const draft = createNailDraft('listing')
  draft.brand = 'Momo Nails'
  draft.spec.palette = 'Milky white, champagne gold'
  const prompt = buildNailPrompt({
    draft,
    slot: 'hand',
    referenceRoles: ['design', 'hand'],
  })
  assert.match(prompt, /Reference image 1 = press-on nail design/)
  assert.match(prompt, /reference image 2 = hand\/model reference/i)
  assert.match(prompt, /Milky white, champagne gold/)
  assert.match(prompt, /no extra fingers/)
  assert.match(prompt, /No text, letters, numbers, watermark/)
  assert.doesNotMatch(prompt, /[\u4e00-\u9fff]/)
})

test('preview prompt only edits the nail area and keeps hand context', () => {
  const draft = createNailDraft('preview')
  const prompt = buildNailPrompt({
    draft,
    slot: 'preview-close',
    referenceRoles: ['hand', 'design'],
  })
  assert.match(prompt, /Reference image 1 = hand photo to edit/)
  assert.match(prompt, /reference image 2 = press-on nail design/i)
  assert.match(prompt, /Edit only the nail area in reference image 1/)
  assert.match(prompt, /Keep the hand pose, finger count and shape/)
  assert.match(prompt, /\[Slot: close-up preview\]/)
  assert.doesNotMatch(prompt, /[\u4e00-\u9fff]/)
})

test('all uploads optional: prompts support text-only and partial references', () => {
  const listing = createNailDraft('listing')
  const textOnly = buildNailPrompt({ draft: listing, slot: 'hand', referenceRoles: [] })
  assert.match(textOnly, /Realistic close photograph of one natural hand wearing the press-on nail set/)
  assert.match(textOnly, /Nail shape: Almond/)
  assert.match(textOnly, /exactly five fingers and five nails/)
  assert.doesNotMatch(textOnly, /reference image/i)
  assert.doesNotMatch(textOnly, /[\u4e00-\u9fff]/)

  const preview = createNailDraft('preview')
  const handOnly = buildNailPrompt({ draft: preview, slot: 'preview-full', referenceRoles: ['hand'] })
  assert.match(handOnly, /Reference image 1 = hand photo to edit; no design reference image/)
  const designOnly = buildNailPrompt({ draft: preview, slot: 'preview-full', referenceRoles: ['design'] })
  assert.match(designOnly, /Reference image 1 = press-on nail design/)
  assert.match(designOnly, /no hand photo for this request/)
})

test('reference roles follow slot and available uploads', () => {
  const listing = createNailDraft('listing')
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'hero', hasDesign: false, hasHand: false }), [])
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'hand', hasDesign: false, hasHand: true }), ['hand'])
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'lifestyle', hasDesign: true, hasHand: true }), [
    'design',
  ])
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'whats-included', hasDesign: true, hasHand: false }), [])
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'full-set', hasDesign: true, hasHand: false }), [
    'design',
  ])
  assert.deepEqual(nailReferenceRoles({ draft: listing, slot: 'light-change', hasDesign: false, hasHand: false }), [])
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
  assert.equal(buildNailPrompt({ draft, slot: 'whats-included' }), '')
  assert.equal(buildNailPrompt({ draft, slot: 'brand-card' }), '')
})

test('full-set and light-change prompts are detailed English slots', () => {
  const draft = createNailDraft('listing')
  const fullSet = buildNailPrompt({ draft, slot: 'full-set', referenceRoles: ['design'] })
  assert.match(fullSet, /\[Slot: full 10-piece set flat lay\]/)
  assert.match(fullSet, /reference image 1/)
  assert.match(fullSet, /exactly 10 nails/)
  assert.match(fullSet, /two neat rows of 5/)
  assert.match(fullSet, /no hands, people, packaging, props, or text/)
  assert.doesNotMatch(fullSet, /[\u4e00-\u9fff]/)

  const lightChange = buildNailPrompt({ draft, slot: 'light-change', referenceRoles: [] })
  assert.match(lightChange, /One square image split into two equal side-by-side panels/)
  assert.match(lightChange, /soft diffused light/)
  assert.match(lightChange, /directional warm light/)
  assert.match(lightChange, /no hands, people, or text/)
  assert.doesNotMatch(lightChange, /reference image/i)
  assert.doesNotMatch(lightChange, /[\u4e00-\u9fff]/)
})

test('concept prompt spells out per-finger English design and stays identical across slots', () => {
  const draft = createNailDraft('listing', {
    concept: CONCEPT,
    spec: {
      shape: CONCEPT.shape,
      length: CONCEPT.length,
      sizeSystem: CONCEPT.sizeSystem,
      palette: CONCEPT.palette,
      style: CONCEPT.style,
      decorations: CONCEPT.decorations,
      notes: CONCEPT.notes,
    },
    designPrompt: CONCEPT.designPrompt,
  })
  const hero = buildNailPrompt({ draft, slot: 'hero', referenceRoles: [] })
  const hand = buildNailPrompt({ draft, slot: 'hand', referenceRoles: [] })
  assert.match(hero, /Design name: Aurora Chrome French/)
  assert.match(hero, /Nail shape: Coffin \(coffin\)/)
  assert.match(hero, /Nail length: Long \(long\)/)
  assert.match(hero, /Size system: M/)
  assert.match(hero, /Exact per-finger design:/)
  assert.match(hero, /Thumb — Milky white/)
  assert.match(hero, /Pinky — Milky white/)
  assert.ok(hero.includes('#D8A7A7'))
  assert.match(hero, /Keep every nail identical to the design above across all fingers/)
  assert.doesNotMatch(hero, /reference image/i)
  assert.doesNotMatch(hero, /[\u4e00-\u9fff]/)
  const designBlock = (text) => text.slice(text.indexOf('Nail shape:'), text.indexOf('Realistic high-end'))
  assert.equal(designBlock(hero), designBlock(hand))

  const heroRef = buildNailPrompt({ draft, slot: 'hero', referenceRoles: ['design'] })
  const handRef = buildNailPrompt({ draft, slot: 'hand', referenceRoles: ['design'] })
  assert.match(heroRef, /\[Design Concept\] Aurora Chrome French/)
  assert.match(heroRef, /- Thumb: Milky white/)
  const conceptBlock = (text) => text.slice(text.indexOf('[Design Concept]'), text.indexOf('[Slot:'))
  assert.equal(conceptBlock(heroRef), conceptBlock(handRef))
})
