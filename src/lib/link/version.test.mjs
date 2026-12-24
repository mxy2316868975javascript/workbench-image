import assert from 'node:assert/strict'
import test from 'node:test'
import { computeSampleVersion, coverVersionOf, isSampleVersionStale, sampleVersionOf } from './version.ts'

function plan(overrides = {}) {
  return {
    index: 0,
    sourceUrl: 'https://example.com/0.webp',
    illustration: '画面描述',
    textLines: ['第一行'],
    imageId: null,
    status: 'idle',
    ...overrides,
  }
}

function draft(overrides = {}) {
  return {
    id: 'p1',
    projectName: '',
    generationConfig: { styleNote: '', useReference: false, size: '1024x1536' },
    platform: 'xhs',
    url: 'https://example.com',
    source: null,
    analysis: null,
    noteContent: null,
    noteVisionVersion: '',
    imagePlan: [plan()],
    sampleVersion: '',
    confirmedSampleVersion: '',
    sampleCheck: null,
    warnings: [],
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: '',
    previewedAt: '',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

test('cover version changes when the issue visibility toggle changes', () => {
  const brief = {
    titles: ['标题'],
    coverLine: '标题',
    coverLines: [{ role: 'title', text: '标题', fromSource: false }],
    coverVisual: '画面',
    hook: '开头',
    caption: ['正文'],
    cta: '结尾',
    tags: ['冷知识'],
    selectedTitle: null,
  }
  assert.notEqual(coverVersionOf(brief), coverVersionOf({ ...brief, includeIssue: true }))
  assert.equal(coverVersionOf(brief), coverVersionOf({ ...brief, includeIssue: false }))
})

test('empty plans do not produce a sample version', () => {
  assert.equal(computeSampleVersion(draft({ imagePlan: [] })), '')
  assert.equal(
    sampleVersionOf({
      analysisVersion: 'v1',
      config: draft().generationConfig,
      plans: [],
    }),
    '',
  )
})

test('the same config and plans produce the same version', () => {
  const first = computeSampleVersion(draft())
  const second = computeSampleVersion(draft())
  assert.equal(first, second)
  assert.match(first, /^v1-/)
})

test('style and size changes produce a new version', () => {
  const base = computeSampleVersion(draft())
  const style = computeSampleVersion(draft({ generationConfig: { ...draft().generationConfig, styleNote: '手绘' } }))
  const size = computeSampleVersion(draft({ generationConfig: { ...draft().generationConfig, size: '1024x1024' } }))
  assert.notEqual(base, style)
  assert.notEqual(base, size)
})

test('plan text changes produce a new version', () => {
  const base = computeSampleVersion(draft())
  const changed = computeSampleVersion(draft({ imagePlan: [plan({ textLines: ['第二行'] })] }))
  assert.notEqual(base, changed)
})

test('stale detection only applies to an existing sample version', () => {
  const base = draft()
  assert.equal(isSampleVersionStale(base), false)

  const matching = draft({ sampleVersion: computeSampleVersion(base) })
  assert.equal(isSampleVersionStale(matching), false)

  const changed = draft({
    sampleVersion: computeSampleVersion(base),
    generationConfig: { ...base.generationConfig, styleNote: '手绘' },
  })
  assert.equal(isSampleVersionStale(changed), true)
})

test('generation status and imageId do not change the sample version', () => {
  const idle = computeSampleVersion(draft({ imagePlan: [plan({ status: 'idle', imageId: null })] }))
  const done = computeSampleVersion(draft({ imagePlan: [plan({ status: 'done', imageId: 'img-1' })] }))
  assert.equal(idle, done)
})

test('cover layout and panel source changes change the sample version', () => {
  const base = computeSampleVersion(draft())
  const twoPanelCover = computeSampleVersion(draft({ coverLayout: 'two-panel' }))
  assert.notEqual(base, twoPanelCover)

  const structure = {
    layout: '上下双格',
    panelCount: 2,
    panels: [
      {
        position: '上格',
        content: '上格',
        textLineIndexes: [0],
        source: { imageIndexes: [0], segmentIds: [], factId: 'fact-1' },
      },
      {
        position: '下格',
        content: '下格',
        textLineIndexes: [],
        source: { imageIndexes: [1], segmentIds: [], factId: 'fact-2' },
      },
    ],
    textPlacement: '先上后下',
  }
  const card = plan({ index: 1, illustration: '卡片', textLines: ['事实'], structure })
  const cardVersion = computeSampleVersion(draft({ imagePlan: [card] }))
  const changedSource = computeSampleVersion(
    draft({
      imagePlan: [
        {
          ...card,
          structure: {
            ...structure,
            panels: [
              structure.panels[0],
              { ...structure.panels[1], source: { imageIndexes: [2], segmentIds: [], factId: 'fact-2' } },
            ],
          },
        },
      ],
    }),
  )
  assert.notEqual(cardVersion, changedSource)
})
test('contentLayout changes the sample version when not following parsed layout', () => {
  const base = computeSampleVersion(draft({ contentLayout: 'follow' }))
  const fallback = computeSampleVersion(draft())
  assert.equal(base, fallback)
  const single = computeSampleVersion(draft({ contentLayout: 'single' }))
  const double = computeSampleVersion(draft({ contentLayout: 'double' }))
  assert.notEqual(single, base)
  assert.notEqual(double, base)
  assert.notEqual(single, double)
})

test('coverHook toggle changes the sample version', () => {
  const base = draft({ generationConfig: { ...draft().generationConfig, coverHook: false } })
  const hooked = draft({ generationConfig: { ...draft().generationConfig, coverHook: true } })
  assert.equal(computeSampleVersion(base), computeSampleVersion(base))
  assert.notEqual(computeSampleVersion(base), computeSampleVersion(hooked))
})
