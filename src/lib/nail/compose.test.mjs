import assert from 'node:assert/strict'
import test from 'node:test'
import { applySteps, draftSpecRows, fingerLabels, sizeGuideText, whatsIncludedText } from './compose.ts'
import { createNailDraft } from './plan.ts'

function englishDraft() {
  const draft = createNailDraft('listing')
  draft.language = 'zh'
  draft.brand = 'Momo Nails'
  draft.sku = 'PA-001'
  draft.spec = {
    ...draft.spec,
    shape: 'almond',
    length: 'medium',
    sizeSystem: 'S',
    sizes: '15, 12, 11, 9, 7',
    palette: 'Milky white, champagne gold',
    style: 'Glossy French',
    decorations: '2mm rhinestones x3',
    notes: 'Keep colors accurate.',
  }
  return draft
}

test('compose card text is English even if a legacy draft keeps language zh', () => {
  const draft = englishDraft()
  const sizeGuide = sizeGuideText(draft)
  assert.equal(sizeGuide.title, 'SIZE & SHAPE GUIDE')
  assert.deepEqual(sizeGuide.meta, [
    { label: 'SHAPE', value: 'Almond' },
    { label: 'LENGTH', value: 'Medium' },
    { label: 'SIZE', value: 'S' },
  ])
  assert.deepEqual(fingerLabels(), ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'])
  assert.deepEqual(
    sizeGuide.rows.map((row) => row.label),
    fingerLabels(),
  )
  assert.deepEqual(
    sizeGuide.rows.map((row) => row.value),
    ['15', '12', '11', '9', '7'],
  )
  assert.equal(sizeGuide.footer, 'Measure the widest part of each nail and match the five sizes.')
  assert.doesNotMatch(JSON.stringify(sizeGuide), /[\u4e00-\u9fff]/)
})

test('spec card rows and apply steps render English values', () => {
  const draft = englishDraft()
  const rows = draftSpecRows(draft)
  assert.deepEqual(
    rows.map((row) => `${row.label}:${row.value}`),
    [
      'Shape:Almond',
      'Length:Medium',
      'Size:S · 15, 12, 11, 9, 7',
      'Palette:Milky white, champagne gold',
      'Style:Glossy French',
      'Decor:2mm rhinestones x3',
    ],
  )
  const steps = applySteps()
  assert.equal(steps.length, 4)
  assert.equal(steps[0].title, 'Clean & dry')
  assert.equal(steps[3].title, 'Wear & remove')
  assert.doesNotMatch(JSON.stringify({ rows, steps }), /[\u4e00-\u9fff]/)
})

test('whats-included card lists the standard five kit items in English', () => {
  const draft = englishDraft()
  const content = whatsIncludedText(draft)
  assert.equal(content.title, "WHAT'S INCLUDED")
  assert.equal(content.subtitle, 'Momo Nails · PA-001')
  assert.deepEqual(content.meta, [
    { label: 'KIT', value: '5 items' },
    { label: 'NAILS', value: '10 pcs' },
  ])
  assert.deepEqual(content.rows, [
    { label: 'Press-on nails', value: '10 pcs' },
    { label: 'Adhesive tabs', value: '24 pcs' },
    { label: 'Mini nail file', value: '1 pc' },
    { label: 'Cuticle stick', value: '1 pc' },
    { label: 'Storage box', value: '1 pc' },
  ])
  assert.equal(content.footer, 'Everything you need for a salon-quality manicure at home.')
  assert.doesNotMatch(JSON.stringify(content), /[\u4e00-\u9fff]/)

  const plain = whatsIncludedText(createNailDraft('listing'))
  assert.equal(plain.subtitle, 'Your complete press-on nail kit')
})
