import assert from 'node:assert/strict'
import test from 'node:test'
import { analysisSnapshot, applyNailAnalysis, applyNailAnalysisIfCurrent, parseNailAnalysis } from './analyze.ts'
import { createNailDraft } from './plan.ts'

const SAMPLE = {
  shape: 'coffin',
  length: 'long',
  palette: 'Milky white #F3E7D3, champagne gold #D9B678',
  style: 'Glossy French with champagne gold line art',
  decorations: '2mm champagne rhinestones x3 at cuticle arc',
  notes: 'A clean milky French set with gold lines.',
  designPrompt: 'Milky white coffin nails with thin champagne gold French tips and rhinestone accents.',
  title: 'Milky White Gold French Press-On Nails',
  description: 'Glossy milky white press-on nails with champagne gold French tips.',
  tags: ['#FrenchNails', 'press on nails', 'french nails'],
}

test('parseNailAnalysis returns English analysis fields and cleans tags', () => {
  const analysis = parseNailAnalysis(JSON.stringify(SAMPLE))
  assert.equal(analysis.shape, 'coffin')
  assert.equal(analysis.length, 'long')
  assert.equal(analysis.title, SAMPLE.title)
  assert.equal(analysis.description, SAMPLE.description)
  assert.equal(analysis.designPrompt, SAMPLE.designPrompt)
  assert.deepEqual(analysis.tags, ['FrenchNails', 'press on nails', 'french nails'])
})

test('parseNailAnalysis falls back invalid enums and empty strings', () => {
  const analysis = parseNailAnalysis(JSON.stringify({ shape: 'bad', length: 'bad' }))
  assert.equal(analysis.shape, 'almond')
  assert.equal(analysis.length, 'medium')
  assert.equal(analysis.palette, '')
  assert.equal(analysis.description, '')
  assert.deepEqual(analysis.tags, [])
})

test('applyNailAnalysis fills spec English fields and keeps existing notes', () => {
  const draft = createNailDraft('listing')
  draft.spec.notes = 'Keep colors accurate.'
  const analysis = parseNailAnalysis(JSON.stringify(SAMPLE))
  const spec = applyNailAnalysis(draft.spec, analysis)
  assert.equal(spec.shape, 'coffin')
  assert.equal(spec.length, 'long')
  assert.equal(spec.palette, SAMPLE.palette)
  assert.equal(spec.style, SAMPLE.style)
  assert.equal(spec.decorations, SAMPLE.decorations)
  assert.equal(spec.notes, 'Keep colors accurate.')
})

test('applyNailAnalysisIfCurrent rejects stale design/mode/spec edits and applies current ones', () => {
  const draft = createNailDraft('listing')
  draft.designImageIds = ['d1']
  draft.plans[0].status = 'done'
  const snapshot = analysisSnapshot(draft)
  const analysis = parseNailAnalysis(JSON.stringify(SAMPLE))

  const next = applyNailAnalysisIfCurrent(draft, snapshot, analysis)
  assert.ok(next)
  assert.equal(next.spec.shape, 'coffin')
  assert.equal(next.copy.title, SAMPLE.title)

  assert.equal(applyNailAnalysisIfCurrent({ ...draft, designImageIds: ['d2'] }, snapshot, analysis), null)
  assert.equal(applyNailAnalysisIfCurrent({ ...draft, designImageIds: ['d1', 'd2'] }, snapshot, analysis), null)
  assert.equal(applyNailAnalysisIfCurrent({ ...draft, mode: 'preview' }, snapshot, analysis), null)
  assert.equal(
    applyNailAnalysisIfCurrent({ ...draft, spec: { ...draft.spec, style: 'changed' } }, snapshot, analysis),
    null,
  )

  const editedCopy = { ...draft, copy: { ...draft.copy, title: 'Custom title' } }
  const applied = applyNailAnalysisIfCurrent(editedCopy, snapshot, analysis)
  assert.equal(applied?.copy.title, 'Custom title')
})
