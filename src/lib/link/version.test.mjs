import assert from 'node:assert/strict'
import test from 'node:test'
import { computeSampleVersion, isSampleVersionStale, sampleVersionOf } from './version.ts'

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
    enImagePlan: [],
    translation: null,
    translationVersion: '',
    sampleVersion: '',
    confirmedSampleVersion: '',
    enSampleVersion: '',
    confirmedEnSampleVersion: '',
    sampleCheck: null,
    enSampleCheck: null,
    warnings: [],
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: '',
    previewedAt: '',
    enPreviewedAt: '',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

test('empty plans do not produce a sample version', () => {
  assert.equal(computeSampleVersion(draft({ imagePlan: [] }), 'zh'), '')
  assert.equal(
    sampleVersionOf({
      analysisVersion: 'v1',
      config: draft().generationConfig,
      language: 'zh',
      plans: [],
    }),
    '',
  )
})

test('the same config and plans produce the same version', () => {
  const first = computeSampleVersion(draft(), 'zh')
  const second = computeSampleVersion(draft(), 'zh')
  assert.equal(first, second)
  assert.match(first, /^v1-/)
})

test('style and size changes produce a new version', () => {
  const base = computeSampleVersion(draft(), 'zh')
  const style = computeSampleVersion(
    draft({ generationConfig: { ...draft().generationConfig, styleNote: '手绘' } }),
    'zh',
  )
  const size = computeSampleVersion(
    draft({ generationConfig: { ...draft().generationConfig, size: '1024x1024' } }),
    'zh',
  )
  assert.notEqual(base, style)
  assert.notEqual(base, size)
})

test('plan text changes produce a new version', () => {
  const base = computeSampleVersion(draft(), 'zh')
  const changed = computeSampleVersion(draft({ imagePlan: [plan({ textLines: ['第二行'] })] }), 'zh')
  assert.notEqual(base, changed)
})

test('english versions read the english plan', () => {
  const english = draft({ imagePlan: [], enImagePlan: [plan({ textLines: ['line one'] })] })
  assert.equal(computeSampleVersion(english, 'zh'), '')
  assert.match(computeSampleVersion(english, 'en'), /^v1-/)
})

test('stale detection only applies to an existing sample version', () => {
  const base = draft()
  assert.equal(isSampleVersionStale(base, 'zh'), false)

  const matching = draft({ sampleVersion: computeSampleVersion(base, 'zh') })
  assert.equal(isSampleVersionStale(matching, 'zh'), false)

  const changed = draft({
    sampleVersion: computeSampleVersion(base, 'zh'),
    generationConfig: { ...base.generationConfig, styleNote: '手绘' },
  })
  assert.equal(isSampleVersionStale(changed, 'zh'), true)
})

test('generation status and imageId do not change the sample version', () => {
  const idle = computeSampleVersion(draft({ imagePlan: [plan({ status: 'idle', imageId: null })] }), 'zh')
  const done = computeSampleVersion(draft({ imagePlan: [plan({ status: 'done', imageId: 'img-1' })] }), 'zh')
  assert.equal(idle, done)
})
