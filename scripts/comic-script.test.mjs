import assert from 'node:assert/strict'
import test from 'node:test'
import { createPageDraft, pagesFromStoryboard, sanitizeComicDraft } from '../src/lib/comic.ts'
import {
  alignStoryboard,
  canApplyScript,
  canGenerateScriptStep,
  confirmScriptStep,
  emptyStoryboardPage,
  isScriptStepComplete,
  patchComicScript,
  storyboardApplyDiff,
  upstreamChanges,
} from '../src/lib/comicScriptState.ts'

const board = (pageId) => ({
  pageId,
  panels: [
    { headline: 'A', action: '动作A', expression: '表情A', scene: 'garden', shot: '中景', composition: '偏左', props: '书' },
    { headline: 'B', action: '动作B', expression: '表情B', scene: 'window', shot: '近景', composition: '居中', props: '窗' },
  ],
})
const script = () => ({
  storyboardReviewedHash: null,
  source: 'article',
  brief: { claim: 'idea', audience: 'readers', emotion: 'hope', action: 'try', keywords: [] },
  beats: [{ id: 'b', summary: 'turn', emotion: 'joy', purpose: 'hook' }],
  pagePlan: [{ id: 'p', beatIds: ['b'], title: 'topic', goal: 'end' }],
  storyboard: [board('p')],
})

test('applying a new ID never borrows the image or reference setting at that position', () => {
  const old = createPageDraft('old')
  old.panels[0].selectedImage = 'old-image'
  old.panels[0].useReference = false
  const next = pagesFromStoryboard([board('new'), board('old')], [old])
  assert.equal(next[0].panels[0].selectedImage, null)
  assert.equal(next[0].panels[0].useReference, true)
  assert.equal(next[1].panels[0].selectedImage, 'old-image')
  assert.equal(next[1].panels[0].useReference, false)
})

test('v1 preserves valid review reasons and ignores untrusted or impossible reasons', () => {
  const stale = { brief: 'storyboard', beats: 'brief', pagePlan: 12, storyboard: 'source', other: 'source' }
  assert.deepEqual(sanitizeComicDraft({ version: 1, script: { ...script(), stale } }).script.stale, {
    beats: 'brief',
    storyboard: 'source',
  })
  assert.equal(sanitizeComicDraft({ version: 1, script: script() }).script.stale, undefined)
})

test('changing upstream keeps text, invalidates only populated dependents and blocks premature review', () => {
  const initial = script()
  assert.equal(patchComicScript(initial, { beats: structuredClone(initial.beats) }), initial)
  const changed = patchComicScript(initial, { brief: { ...initial.brief, claim: 'new idea' } })
  assert.equal(changed.storyboard, initial.storyboard)
  assert.deepEqual(changed.stale, { beats: 'brief', pagePlan: 'brief', storyboard: 'brief' })
  assert.equal(canApplyScript(changed), false)
  assert.equal(canGenerateScriptStep(changed, 'beats'), true)
  assert.equal(canGenerateScriptStep(changed, 'pagePlan'), false)
  assert.equal(confirmScriptStep(changed, 'storyboard'), changed)
  const reviewed = confirmScriptStep(changed, 'beats')
  const generated = patchComicScript(reviewed, { pagePlan: initial.pagePlan }, 'generated')
  assert.deepEqual(generated.stale, { storyboard: 'brief' })
  assert.equal(canApplyScript(confirmScriptStep(generated, 'storyboard')), true)
  assert.equal(initial.stale, undefined)
  const empty = patchComicScript({ ...initial, beats: [], storyboard: [] }, { source: 'new' })
  assert.deepEqual(empty.stale, { brief: 'source', pagePlan: 'source' })
})

test('blank required fields, dangling associations, incomplete or mismatched boards cannot be approved', () => {
  const s = script()
  assert.equal(isScriptStepComplete({ ...s, brief: { ...s.brief, audience: ' ' } }, 'brief'), false)
  assert.equal(isScriptStepComplete({ ...s, beats: [{ ...s.beats[0], summary: '' }] }, 'beats'), false)
  assert.equal(
    isScriptStepComplete({ ...s, pagePlan: [{ ...s.pagePlan[0], beatIds: ['missing'] }] }, 'pagePlan'),
    false,
  )
  assert.equal(canApplyScript({ ...s, storyboard: [board('wrong')] }), false)
  const partial = {
    ...s,
    storyboard: [{ ...board('p'), panels: [board('p').panels[0], { scene: '', headline: 'B' }] }],
    stale: { storyboard: 'source' },
  }
  assert.equal(confirmScriptStep(partial, 'storyboard'), partial)
  assert.equal(canApplyScript({ ...partial, stale: undefined }), false)
})

test('diff counts matching ID text changes and warns even for a removed image-only or reference-only page', () => {
  const [keep, drop, ref] = ['p', 'old', 'ref'].map(createPageDraft)
  keep.panels[0] = { ...keep.panels[0], title: 'edited', scene: 'garden', selectedImage: 'keep' }
  drop.panels[1].selectedImage = 'drop'
  ref.panels[1].useReference = false
  const diff = storyboardApplyDiff([board('new'), board('p')], [keep, drop, ref])
  assert.equal(diff.addedPages, 1)
  assert.equal(diff.movedPages, 1)
  assert.equal(diff.filledTitles, 1)
  assert.equal(diff.filledScenes, 1)
  assert.equal(diff.replacedTitles, 1)
  assert.equal(diff.replacedScenes, 0)
  assert.equal(diff.keptImages, 1)
  assert.deepEqual(
    diff.removedPages.map(({ id, edited, images }) => [id, edited, images]),
    [
      ['old', true, 1],
      ['ref', true, 0],
    ],
  )
  assert.equal(keep.panels[0].title, 'edited')
})

test('partial manual rows retain IDs, text, review state, and incomplete status after a v1 reload', () => {
  const s = script()
  s.brief.emotion = ''
  s.beats[0].summary = ''
  s.pagePlan[0].goal = ''
  s.storyboard[0].panels[1].headline = ''
  s.stale = { storyboard: 'brief' }
  const restored = sanitizeComicDraft(JSON.parse(JSON.stringify({ version: 1, script: s }))).script
  assert.deepEqual(restored, s)
  for (const step of ['brief', 'beats', 'pagePlan', 'storyboard'])
    assert.equal(isScriptStepComplete(restored, step), false)
})

test('manual alignment follows new plan order without moving old text to a different ID', () => {
  const old = [board('p1'), board('p2')]
  const plan = [{ id: 'p2' }, { id: 'p3' }]
  const next = alignStoryboard(plan, old)
  assert.equal(next[0], old[1])
  assert.deepEqual(next[1], emptyStoryboardPage('p3'))
  assert.equal(old.length, 2)
  assert.equal(isScriptStepComplete({ ...script(), pagePlan: plan, storyboard: next }, 'storyboard'), false)
})

test('a manual storyboard can be started and completed without generating or fabricating upstream content', () => {
  const s = { source: '', brief: null, beats: [], pagePlan: [], storyboard: [] }
  const blank = patchComicScript(s, { storyboard: [emptyStoryboardPage('manual')] })
  assert.equal(canApplyScript(blank), false)
  assert.equal(canGenerateScriptStep(blank, 'storyboard'), false)
  const ready = patchComicScript(blank, { storyboard: [board('manual')] })
  assert.equal(canApplyScript(ready), true)
  assert.equal(ready.brief, null)
})

test('generation can detect changes to its upstream inputs but not unrelated downstream edits', () => {
  const s = script()
  assert.deepEqual(upstreamChanges(s, { ...s, source: 'changed', storyboard: [] }, 'beats'), ['source'])
  assert.deepEqual(upstreamChanges(s, { ...s, pagePlan: [], storyboard: [] }, 'beats'), [])
  assert.deepEqual(upstreamChanges(s, structuredClone(s), 'storyboard'), [])
})
