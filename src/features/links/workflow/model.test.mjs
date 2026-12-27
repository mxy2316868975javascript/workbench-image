import assert from 'node:assert/strict'
import test from 'node:test'
import { computeSampleVersion, roleReplaceVersionOf } from '../../../lib/link/version.ts'
import {
  applyDeliveryFactSelection,
  batchReadiness,
  canConfirmSampleFromNode,
  canContinueGeneration,
  canGenerateSingleImage,
  canRegenerateSelection,
  defaultSelectedNodeId,
  deliveryExportState,
  deliveryProgress,
  deriveLinkNodes,
  errorNodeId,
  generationProgress,
  hasSampleImage,
  hasValidSampleConfirmation,
  isConfirmed,
  isPreviewed,
  isRoleReplaceComplete,
  LINK_EDGES,
  LINK_NODE_IDS,
  missingSourceImageIndexes,
  needsCoverOcr,
  nextAutoLinkStep,
  nextLinkStep,
  previewDisabledFor,
  selectedFactIdsOf,
  selectedGenerationTargets,
  unfinishedDeliveryTargets,
} from './model.ts'

function draft(overrides = {}) {
  return {
    id: 'p1',
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    source: null,
    analysis: null,
    noteContent: null,
    noteVisionVersion: '',
    imagePlan: [],
    sampleVersion: '',
    confirmedSampleVersion: '',
    warnings: [],
    contentVersion: '',
    analysisVersion: '',
    confirmedVersion: '',
    previewedAt: '',
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
    ...overrides,
  }
}

function source() {
  return {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
    contentId: '1',
    title: '一代人有一代人的笑点',
    author: '豚个自在',
    authorId: '',
    publishedAt: '',
    stats: { likes: 10, collects: 2, comments: 167, shares: 1 },
    tags: [],
    caption: '',
    imageUrls: ['https://example.com/1.webp'],
    coverUrl: '',
    videoUrl: '',
  }
}

function noteContent() {
  return {
    source: { url: '', title: '', author: '', tags: [], imageCount: 1, noteType: '' },
    caption: { raw: '', cleaned: '', isEmpty: true },
    images: [
      {
        id: 'note-image-1',
        index: 0,
        dataUrl: '',
        role: 'slide',
        textBlocks: [],
        description: '',
        characters: [],
        style: '',
        props: [],
        confidence: 0.8,
      },
    ],
    segments: [],
    characters: [],
    style: { style: '', palette: '', props: [], atmosphere: '' },
    structure: {
      contentType: 'other',
      sections: [],
      keyPoints: [],
      quotes: [],
      cta: '',
      delivery: { recommended: 'verbatim', estimatedPages: 1 },
    },
    quality: { chars: 0, sentences: 0, ocrCoverage: 0.5, warnings: [], usable: true },
  }
}

function imagePlan(status = 'idle') {
  return [
    {
      index: 0,
      role: 'cover',
      sourceIndex: 0,
      sourceUrl: 'https://example.com/1.webp',
      illustration: '',
      textLines: [],
      imageId: status === 'done' || status === 'sample' ? 'img-1' : null,
      status,
    },
  ]
}

function analysis() {
  return {
    summary: '摘要',
    jokePairs: [],
    insights: [],
    source: 'rules',
    model: '',
    createdAt: '2026-12-09T00:00:00.000Z',
  }
}

function view(nodes, id) {
  return nodes.find((node) => node.id === id)
}

function coverBrief(overrides = {}) {
  return {
    titles: ['测试标题一', '测试标题二', '测试标题三'],
    coverLine: '封面文案',
    coverVisual: '一个主体',
    coverLines: [{ role: 'title', text: '测试标题一', fromSource: false }],
    caption: [],
    hook: '开头',
    cta: '结尾',
    tags: [],
    selectedTitle: 0,
    ...overrides,
  }
}

test('empty draft starts at link and keeps downstream idle', () => {
  const nodes = deriveLinkNodes({ draft: draft(), run: {} })
  assert.equal(view(nodes, 'link').status, 'success')
  assert.equal(view(nodes, 'login').status, 'ready')
  assert.equal(view(nodes, 'content').status, 'ready')
  assert.equal(view(nodes, 'clean').status, 'idle')
  assert.equal(view(nodes, 'analyze').status, 'idle')
})

test('source moves login/content to success and enables clean', () => {
  const nodes = deriveLinkNodes({ draft: draft({ source: source() }), run: {} })
  assert.equal(view(nodes, 'login').status, 'success')
  assert.equal(view(nodes, 'content').status, 'success')
  assert.equal(view(nodes, 'clean').status, 'success')
})

test('analysis waits for review; confirm enables preview', () => {
  const analyzed = deriveLinkNodes({
    draft: draft({
      source: source(),
      analysis: analysis(),
      coverBrief: coverBrief(),
      contentVersion: 'v1',
      analysisVersion: 'v1',
    }),
    run: {},
  })
  assert.equal(view(analyzed, 'analyze').status, 'success')
  assert.equal(view(analyzed, 'cover').status, 'waiting_human')
  assert.equal(view(analyzed, 'preview').status, 'idle')

  const base = {
    source: source(),
    analysis: analysis(),
    coverBrief: coverBrief(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
  }
  const confirmed = deriveLinkNodes({ draft: draft(base), run: {} })
  assert.equal(isConfirmed(draft(base)), true)
  assert.equal(isPreviewed(draft(base)), false)
  assert.equal(view(confirmed, 'cover').status, 'success')
  assert.equal(view(confirmed, 'preview').status, 'ready')

  const previewedDraft = { ...base, previewedAt: 'v1' }
  const previewed = deriveLinkNodes({ draft: draft(previewedDraft), run: {} })
  assert.equal(isPreviewed(draft(previewedDraft)), true)
  assert.equal(view(previewed, 'preview').status, 'ready')

  const stale = deriveLinkNodes({ draft: draft({ ...previewedDraft, contentVersion: 'v2' }), run: {} })
  assert.equal(view(stale, 'analyze').status, 'warning')
  assert.equal(view(stale, 'cover').status, 'warning')
  assert.equal(view(stale, 'preview').status, 'warning')
})

test('next step runs cover and stops at human gates', () => {
  const analyzed = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
  })
  assert.deepEqual(nextLinkStep(draft({ source: source() })), {
    kind: 'action',
    action: 'vision',
    node: 'vision',
  })
  assert.deepEqual(nextLinkStep(analyzed), { kind: 'action', action: 'cover', node: 'cover' })

  // 内容变了要先重新分析，不能带着旧分析继续。
  assert.deepEqual(nextLinkStep({ ...analyzed, contentVersion: 'v2' }), {
    kind: 'action',
    action: 'analyze',
    node: 'analyze',
  })

  // 封面生成后停在同一个人工确认节点。
  const covered = { ...analyzed, coverBrief: coverBrief(), coverVersion: 'c1' }
  assert.equal(nextLinkStep(covered).kind, 'wait')
  assert.equal(nextLinkStep(covered).node, 'cover')

  const confirmed = { ...covered, confirmedVersion: 'v1' }
  assert.equal(nextLinkStep(confirmed).kind, 'wait')
  assert.equal(nextLinkStep(confirmed).node, 'cover')

  const coverConfirmed = { ...confirmed, confirmedCoverVersion: 'c1' }
  assert.deepEqual(nextLinkStep(coverConfirmed), { kind: 'action', action: 'sample', node: 'sample' })

  const sampledPlans = [
    { ...imagePlan('sample')[0] },
    {
      ...imagePlan('idle')[0],
      index: 1,
      role: 'page',
      sourceIndex: 1,
      sourceUrl: 'https://example.com/2.webp',
    },
  ]
  const sampledBase = { ...coverConfirmed, imagePlan: sampledPlans }
  const sampledVersion = computeSampleVersion(sampledBase)
  const sampled = { ...sampledBase, sampleVersion: sampledVersion }
  assert.equal(nextLinkStep(sampled).node, 'sample')

  const sampleConfirmed = { ...sampled, confirmedSampleVersion: sampledVersion }
  assert.deepEqual(nextLinkStep(sampleConfirmed), { kind: 'action', action: 'batch', node: 'batch' })

  const batchDone = {
    ...sampleConfirmed,
    imagePlan: sampledPlans.map((plan) => ({ ...plan, status: 'done' })),
  }
  assert.equal(nextLinkStep(batchDone).node, 'preview')
  assert.deepEqual(nextLinkStep({ ...batchDone, previewedAt: 'v1' }), { kind: 'done' })
})

test('next step stops instead of retrying failed sample or batch images', () => {
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    confirmedVersion: 'v1',
    contentVersion: 'v1',
    analysisVersion: 'v1',
  })
  const sampleFailed = { ...base, imagePlan: [{ ...imagePlan('idle')[0], status: 'error' }] }
  assert.equal(nextLinkStep(sampleFailed).kind, 'wait')
  assert.equal(nextLinkStep(sampleFailed).node, 'sample')

  const batchFailedBase = {
    ...base,
    imagePlan: [
      { ...imagePlan('sample')[0], status: 'done' },
      { ...imagePlan('idle')[0], index: 1, role: 'page', sourceIndex: 1, status: 'error' },
    ],
  }
  const batchFailedVersion = computeSampleVersion(batchFailedBase)
  const batchFailed = {
    ...batchFailedBase,
    sampleVersion: batchFailedVersion,
    confirmedSampleVersion: batchFailedVersion,
  }
  assert.equal(nextLinkStep(batchFailed).kind, 'wait')
  assert.equal(nextLinkStep(batchFailed).node, 'batch')
})

test('blocked source surfaces as warning', () => {
  const nodes = deriveLinkNodes({
    draft: draft({ source: { ...source(), title: '安全限制', author: '' } }),
    run: {},
  })
  assert.equal(view(nodes, 'content').status, 'warning')
})

test('login waiting maps to the shared status', () => {
  const nodes = deriveLinkNodes({
    draft: draft({ source: source() }),
    run: {
      login: { status: 'waiting', substep: 'scan', done: null, total: null, error: null, startedAt: 1 },
    },
  })
  assert.equal(view(nodes, 'login').status, 'waiting_human')
})

test('vision waits for source images and completes after ocr', () => {
  const ready = deriveLinkNodes({ draft: draft({ source: source() }), run: {} })
  assert.equal(view(ready, 'vision').status, 'ready')

  const done = deriveLinkNodes({
    draft: draft({ source: source(), noteContent: noteContent(), noteVisionVersion: 'v1' }),
    run: {},
  })
  assert.equal(view(done, 'vision').status, 'success')
})

test('sample waits for confirmed analysis, then human confirmation', () => {
  const base = {
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: {
      titles: ['测试标题一'],
      coverLine: '封面文案',
      coverVisual: '一个主体',
      hook: '开头',
      cta: '结尾',
      tags: [],
      selectedTitle: 0,
    },
    coverVersion: 'c1-test',
    confirmedCoverVersion: 'c1-test',
    imagePlan: imagePlan('idle'),
  }
  const ready = deriveLinkNodes({ draft: draft(base), run: {} })
  assert.equal(view(ready, 'sample').status, 'ready')
  assert.equal(view(ready, 'batch').status, 'idle')

  const sampledPlans = imagePlan('sample')
  const sampledDraft = draft({ ...base, imagePlan: sampledPlans })
  const sampledVersion = computeSampleVersion(sampledDraft)
  assert.ok(sampledVersion)
  const sampled = deriveLinkNodes({
    draft: { ...sampledDraft, sampleVersion: sampledVersion },
    run: {},
  })
  assert.equal(view(sampled, 'sample').status, 'waiting_human')
  assert.equal(view(sampled, 'batch').status, 'idle')

  const confirmedPlans = [
    ...imagePlan('sample'),
    {
      ...imagePlan('idle')[0],
      index: 1,
      role: 'page',
      sourceIndex: 1,
      sourceUrl: 'https://example.com/2.webp',
      imageId: null,
    },
  ]
  const confirmedBase = draft({ ...base, imagePlan: confirmedPlans })
  const confirmedVersion = computeSampleVersion(confirmedBase)
  const confirmed = deriveLinkNodes({
    draft: {
      ...confirmedBase,
      sampleVersion: confirmedVersion,
      confirmedSampleVersion: confirmedVersion,
    },
    run: {},
  })
  assert.equal(view(confirmed, 'sample').status, 'success')
  assert.equal(view(confirmed, 'batch').status, 'ready')
})

test('batch completes when every plan is generated', () => {
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    imagePlan: imagePlan('done'),
  })
  const sampleVersion = computeSampleVersion(base)
  const done = deriveLinkNodes({
    draft: { ...base, sampleVersion, confirmedSampleVersion: sampleVersion },
    run: {},
  })
  assert.equal(view(done, 'batch').status, 'success')
})

test('workflow keeps 11 chinese-only nodes in one chain', () => {
  assert.equal(LINK_NODE_IDS.length, 11)
  assert.deepEqual(LINK_NODE_IDS.slice(5), ['replace', 'analyze', 'cover', 'sample', 'batch', 'preview'])
})

test('analyze flows through the merged confirmation node', () => {
  const pairs = LINK_EDGES.map((item) => `${item.source}->${item.target}`)
  assert.ok(pairs.includes('analyze->cover'))
  assert.ok(pairs.includes('cover->sample'))
  assert.ok(!pairs.includes('analyze->sample'))
})

test('workflow has one chinese chain with no english forks', () => {
  const pairs = LINK_EDGES.map((item) => `${item.source}->${item.target}`)
  assert.deepEqual(pairs, [
    'link->login',
    'login->content',
    'content->clean',
    'clean->vision',
    'vision->replace',
    'replace->analyze',
    'analyze->cover',
    'cover->sample',
    'sample->batch',
    'batch->preview',
  ])
  assert.equal(LINK_EDGES.filter((item) => item.source === 'cover').length, 1)
  assert.equal(LINK_EDGES.filter((item) => item.target === 'batch').length, 1)
})

test('role replace disabled keeps the original chain untouched', () => {
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    roleReplace: { enabled: false, characterId: null, referenceImageIds: [], prompt: '' },
  })
  const nodes = deriveLinkNodes({ draft: base, run: {} })
  assert.equal(view(nodes, 'replace').status, 'skipped')
  assert.equal(view(nodes, 'analyze').status, 'ready')
  assert.equal(view(nodes, 'preview').status, 'idle')
})

test('role replace enabled runs vision -> replace -> preview and skips card generation', () => {
  const config = { enabled: true, characterId: 'char-1', referenceImageIds: ['ref-1'], prompt: '' }
  const sourceData = source()
  const plans = [
    {
      index: 0,
      role: 'cover',
      sourceIndex: 0,
      sourceUrl: sourceData.imageUrls[0],
      illustration: '',
      textLines: [],
      imageId: 'img-1',
      status: 'done',
    },
    {
      index: 1,
      role: 'page',
      sourceIndex: 1,
      sourceUrl: 'https://example.com/2.webp',
      illustration: '',
      textLines: [],
      imageId: 'img-2',
      status: 'done',
    },
  ]
  const withSource = draft({
    source: { ...sourceData, imageUrls: ['https://example.com/1.webp', 'https://example.com/2.webp'] },
    noteContent: noteContent(),
    roleReplace: config,
  })
  assert.deepEqual(nextLinkStep(withSource), { kind: 'action', action: 'replace', node: 'replace' })
  const nodes = deriveLinkNodes({ draft: withSource, run: {} })
  assert.equal(view(nodes, 'replace').status, 'ready')
  assert.equal(view(nodes, 'analyze').status, 'skipped')
  assert.equal(view(nodes, 'cover').status, 'skipped')
  assert.equal(view(nodes, 'sample').status, 'skipped')
  assert.equal(view(nodes, 'batch').status, 'skipped')
  assert.equal(view(nodes, 'preview').status, 'idle')

  const version = roleReplaceVersionOf({
    contentVersion: withSource.contentVersion,
    config,
    imageUrls: withSource.source.imageUrls,
  })
  const done = draft({ ...withSource, imagePlan: plans, roleReplaceVersion: version })
  assert.equal(isRoleReplaceComplete(done), true)
  assert.equal(nextLinkStep(done).kind, 'wait')
  assert.equal(nextLinkStep(done).node, 'preview')
  assert.equal(previewDisabledFor(done), false)
  assert.equal(view(deriveLinkNodes({ draft: done, run: {} }), 'preview').status, 'ready')
})

test('role replace waits for character reference before running', () => {
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    roleReplace: { enabled: true, characterId: null, referenceImageIds: [], prompt: '' },
  })
  const step = nextLinkStep(base)
  assert.equal(step.kind, 'wait')
  assert.equal(step.node, 'replace')
  assert.equal(previewDisabledFor(base), true)
})

test('sample image only follows the cover plan role', () => {
  const pages = [
    {
      index: 0,
      role: 'cover',
      sourceIndex: null,
      sourceUrl: '',
      illustration: '',
      textLines: [],
      imageId: null,
      status: 'idle',
    },
    {
      index: 1,
      role: 'page',
      sourceIndex: 0,
      sourceUrl: 'https://example.com/1.webp',
      illustration: '',
      textLines: [],
      imageId: 'p1',
      status: 'done',
    },
  ]
  const pageOnly = draft({ imagePlan: pages })
  assert.equal(hasSampleImage(pageOnly), false)
  assert.deepEqual(generationProgress(pageOnly), { done: 1, total: 1 })
  const coverSample = draft({ imagePlan: [{ ...pages[0], status: 'sample' }, pages[1]] })
  assert.equal(hasSampleImage(coverSample), true)
  assert.deepEqual(generationProgress(coverSample), { done: 1, total: 1 })
})

test('stale unconfirmed analysis points cover back to re-analysis', () => {
  const nodes = deriveLinkNodes({
    draft: draft({
      source: source(),
      analysis: analysis(),
      contentVersion: 'v2',
      analysisVersion: 'v1',
    }),
    run: {},
  })
  assert.equal(view(nodes, 'cover').status, 'ready')
  assert.match(view(nodes, 'cover').summary, /重新分析/)
})

test('batch only completes after the sample is confirmed', () => {
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    imagePlan: imagePlan('sample'),
  })
  const sampleVersion = computeSampleVersion(base)
  const unconfirmed = deriveLinkNodes({ draft: { ...base, sampleVersion }, run: {} })
  assert.equal(view(unconfirmed, 'batch').status, 'idle')

  const confirmed = deriveLinkNodes({
    draft: { ...base, sampleVersion, confirmedSampleVersion: sampleVersion },
    run: {},
  })
  assert.equal(view(confirmed, 'batch').status, 'success')
})

test('a failed fetch marks the first substep as error when no substep is reported', () => {
  const nodes = deriveLinkNodes({
    draft: draft({ url: 'https://xhslink.com/o/1' }),
    run: {
      link: { status: 'error', substep: null, done: null, total: null, error: '抓取失败', startedAt: 1 },
    },
  })
  const link = view(nodes, 'link')
  assert.equal(link.status, 'error')
  assert.equal(link.substeps[0].status, 'error')
  assert.equal(link.substeps[1].status, 'pending')
})

test('single image generation needs confirmed copy and cover', () => {
  const ready = {
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: {
      titles: ['标题'],
      coverLine: '封面',
      coverLines: [{ role: 'title', text: '封面', fromSource: false }],
      coverVisual: '主体',
      hook: '',
      caption: [],
      cta: '',
      tags: [],
      selectedTitle: 0,
    },
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
  }
  assert.equal(canGenerateSingleImage(draft(ready)), true)
  assert.equal(canGenerateSingleImage(draft({ ...ready, confirmedVersion: 'v0' })), false)
  assert.equal(canGenerateSingleImage(draft({ ...ready, noteContent: null })), false)
  assert.equal(canGenerateSingleImage(draft({ ...ready, confirmedCoverVersion: '' })), false)
})

test('cover outside imageUrls needs its own OCR once per content version', () => {
  const douyin = draft({
    source: { ...source(), coverUrl: 'https://p3.douyinpic.com/cover.webp' },
    contentVersion: 'v1',
  })
  assert.equal(needsCoverOcr(douyin), true)
  assert.equal(
    needsCoverOcr({
      ...douyin,
      coverSource: { lines: ['第一行'], illustration: '', ocrVersion: 'v1' },
    }),
    false,
  )
  // 小红书封面就是第一张图，不需要单独识别。
  assert.equal(
    needsCoverOcr(
      draft({
        source: { ...source(), coverUrl: 'https://example.com/1.webp' },
        contentVersion: 'v1',
      }),
    ),
    false,
  )
})

test('auto step auto-confirms cover, sample and opens preview in order', () => {
  const analyzed = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    imagePlan: imagePlan('idle'),
  })
  assert.deepEqual(nextAutoLinkStep(analyzed), {
    kind: 'action',
    action: 'confirm-analysis',
    node: 'cover',
  })
  const analysisConfirmed = { ...analyzed, confirmedVersion: 'v1' }
  assert.deepEqual(nextAutoLinkStep(analysisConfirmed), {
    kind: 'action',
    action: 'confirm-cover',
    node: 'cover',
  })
  const coverConfirmed = { ...analysisConfirmed, confirmedCoverVersion: 'c1' }
  assert.deepEqual(nextAutoLinkStep(coverConfirmed), {
    kind: 'action',
    action: 'sample',
    node: 'sample',
  })

  const sampledPlans = [
    ...imagePlan('sample'),
    {
      ...imagePlan('idle')[0],
      index: 1,
      role: 'page',
      sourceIndex: 1,
      sourceUrl: 'https://example.com/2.webp',
    },
  ]
  const sampledBase = { ...coverConfirmed, imagePlan: sampledPlans }
  const sampled = {
    ...sampledBase,
    sampleVersion: computeSampleVersion(sampledBase),
    sampleCheck: { matched: true, missing: [], extra: [], mismatched: [] },
  }
  assert.ok(sampled.sampleVersion)
  assert.deepEqual(nextAutoLinkStep(sampled), {
    kind: 'wait',
    node: 'sample',
    message: '样图已生成，请在样图节点确认后继续',
  })
  assert.deepEqual(nextAutoLinkStep({ ...sampled, sampleCheck: null }), {
    kind: 'wait',
    node: 'sample',
    message: '样图已生成，请检查并确认样图',
  })
  const sampleConfirmed = { ...sampled, confirmedSampleVersion: sampled.sampleVersion }
  assert.deepEqual(nextAutoLinkStep(sampleConfirmed), {
    kind: 'action',
    action: 'batch',
    node: 'batch',
  })
  const batchDone = {
    ...sampleConfirmed,
    imagePlan: sampledPlans.map((plan) => ({ ...plan, status: 'done' })),
  }
  assert.deepEqual(nextAutoLinkStep(batchDone), {
    kind: 'action',
    action: 'preview',
    node: 'preview',
  })
  assert.deepEqual(nextAutoLinkStep({ ...batchDone, previewedAt: 'v1' }), { kind: 'done' })
})

test('auto step stops on failures and stale samples or failed OCR check', () => {
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    confirmedVersion: 'v1',
  })
  const failedSample = { ...base, imagePlan: [{ ...imagePlan('idle')[0], status: 'error' }] }
  assert.equal(nextAutoLinkStep(failedSample).kind, 'wait')
  assert.equal(nextAutoLinkStep(failedSample).node, 'sample')

  const sampledBase = { ...base, imagePlan: imagePlan('sample') }
  const sampled = {
    ...sampledBase,
    sampleVersion: computeSampleVersion(sampledBase),
    sampleCheck: { matched: true, missing: [], extra: [], mismatched: [] },
  }
  const mismatch = { ...sampled, sampleCheck: { matched: false, missing: [], extra: [], mismatched: [] } }
  assert.equal(nextAutoLinkStep(mismatch).kind, 'wait')
  assert.match(nextAutoLinkStep(mismatch).message, /校对未通过/)
  assert.equal(nextAutoLinkStep({ ...sampled, sampleVersion: 'outdated' }).action, 'sample')
})

test('only selected content pages count for batch completion and progress', () => {
  const page = (index, overrides = {}) => ({
    index,
    role: 'page',
    sourceIndex: index,
    sourceUrl: `https://example.com/${index}.webp`,
    illustration: '',
    textLines: [],
    imageId: null,
    status: 'idle',
    ...overrides,
  })
  const selectedBase = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    imagePlan: [
      { ...imagePlan('sample')[0], deliverySelected: true },
      page(1, { status: 'done', deliverySelected: true }),
      page(2, { status: 'idle', deliverySelected: false }),
      page(3, { status: 'error', deliverySelected: false }),
    ],
    sampleVersion: 's1',
  })
  const expectedVersion = computeSampleVersion(selectedBase)
  const ready = { ...selectedBase, sampleVersion: expectedVersion, confirmedSampleVersion: expectedVersion }
  assert.deepEqual(generationProgress(ready), { done: 1, total: 1 })
  assert.equal(nextLinkStep(ready).kind, 'wait')
  assert.equal(nextLinkStep(ready).node, 'preview')
  assert.deepEqual(nextAutoLinkStep(ready), { kind: 'action', action: 'preview', node: 'preview' })
  const previewed = { ...ready, previewedAt: 'v1' }
  assert.deepEqual(nextAutoLinkStep(previewed), { kind: 'done' })
})

test('batch waits when a selected card is failed and ignores failures in unselected cards', () => {
  const page = (index, overrides = {}) => ({
    index,
    role: 'page',
    sourceIndex: index,
    sourceUrl: `https://example.com/${index}.webp`,
    illustration: '',
    textLines: [],
    imageId: null,
    status: 'idle',
    ...overrides,
  })
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    imagePlan: [
      { ...imagePlan('sample')[0], deliverySelected: true },
      page(1, { status: 'done', deliverySelected: true }),
      page(2, { status: 'error', deliverySelected: true }),
      page(3, { status: 'error', deliverySelected: false }),
    ],
    sampleVersion: 's1',
  })
  const version = computeSampleVersion(base)
  const ready = { ...base, sampleVersion: version, confirmedSampleVersion: version }
  const step = nextLinkStep(ready)
  assert.equal(step.kind, 'wait')
  assert.equal(step.node, 'batch')
  const withoutSelectedError = {
    ...ready,
    imagePlan: ready.imagePlan.map((plan) => (plan.index === 2 ? { ...plan, status: 'done' } : plan)),
  }
  assert.deepEqual(nextAutoLinkStep(withoutSelectedError), { kind: 'action', action: 'preview', node: 'preview' })
})

test('exposes separate continue and regenerate targets for top and batch entries', () => {
  const page = (index, overrides = {}) => ({
    index,
    role: 'page',
    sourceIndex: index,
    sourceUrl: `https://example.com/${index}.webp`,
    illustration: '',
    textLines: [],
    imageId: overrides.status === 'done' || overrides.status === 'error' ? `img-${index}` : null,
    status: 'idle',
    deliverySelected: true,
    ...overrides,
  })
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    imagePlan: [
      { ...imagePlan('sample')[0], deliverySelected: true },
      page(1, { status: 'done' }),
      page(2, { status: 'idle' }),
      page(3, { status: 'error' }),
      page(4, { status: 'error', deliverySelected: false }),
    ],
  })
  const version = computeSampleVersion(base)
  const ready = { ...base, sampleVersion: version, confirmedSampleVersion: version }

  const targets = selectedGenerationTargets(ready)
  assert.deepEqual(
    targets.continuePages.map((plan) => plan.index),
    [2, 3],
  )
  assert.deepEqual(
    targets.regeneratePages.map((plan) => plan.index),
    [1, 3],
  )
  assert.equal(targets.regenerateCover, true)
  assert.equal(canContinueGeneration(ready), true)
  assert.equal(canRegenerateSelection(ready), true)

  const allSelectedDone = {
    ...ready,
    imagePlan: ready.imagePlan.map((plan) =>
      plan.index === 2 || plan.index === 3
        ? { ...plan, status: 'done', imageId: plan.index === 2 ? 'img-2' : 'img-3' }
        : plan,
    ),
  }
  assert.equal(canContinueGeneration({ ...allSelectedDone, previewedAt: '' }), true)
  assert.equal(canContinueGeneration({ ...allSelectedDone, previewedAt: 'v1' }), false)
  assert.equal(canRegenerateSelection({ ...allSelectedDone, previewedAt: 'v1' }), true)

  const noDraft = { ...ready, noteContent: null }
  assert.equal(canRegenerateSelection(noDraft), false)
})

function resumableDraft(planOverrides = []) {
  const page = (index, overrides = {}) => ({
    index,
    role: 'page',
    sourceIndex: index,
    sourceUrl: `https://example.com/${index}.webp`,
    illustration: '',
    textLines: [],
    imageId: overrides.status === 'done' || overrides.status === 'sample' ? `img-${index}` : null,
    status: 'idle',
    deliverySelected: true,
    ...overrides,
  })
  const basePlans = [
    { ...imagePlan('sample')[0], deliverySelected: true },
    page(1, { status: 'done' }),
    page(2, { status: 'idle' }),
    page(3, { status: 'error', error: '接口超时' }),
    page(4, { status: 'idle', stopped: true }),
    page(5, { status: 'error', deliverySelected: false }),
    ...planOverrides,
  ]
  const base = draft({
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    coverBrief: coverBrief(),
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
    imagePlan: basePlans,
  })
  const sampleVersion = computeSampleVersion(base)
  return { ...base, sampleVersion, confirmedSampleVersion: sampleVersion }
}

test('unfinishedDeliveryTargets and batchReadiness resume only incomplete selected cards', () => {
  const ready = resumableDraft()
  assert.equal(hasValidSampleConfirmation(ready), true)
  const targets = unfinishedDeliveryTargets(ready)
  assert.equal(targets.cover, false)
  assert.deepEqual(
    targets.pages.map((plan) => plan.index),
    [2, 3, 4],
  )
  assert.equal(targets.total, 3)
  const readiness = batchReadiness(ready)
  assert.equal(readiness.ready, true)
  assert.deepEqual(
    readiness.targets.map((plan) => plan.index),
    [2, 3, 4],
  )
  assert.equal(canContinueGeneration(ready), true)

  const noTargets = resumableDraft().imagePlan.map((plan) =>
    plan.role === 'page' && plan.deliverySelected !== false && plan.status !== 'done'
      ? { ...plan, status: 'done', imageId: `img-${plan.index}` }
      : plan,
  )
  const allDone = { ...ready, imagePlan: noTargets }
  assert.equal(batchReadiness(allDone).ready, false)
  assert.match(batchReadiness(allDone).reason, /没有待继续生成/)
})

test('batch gate requires cover confirmation and a valid sample version', () => {
  const ready = resumableDraft()
  const coverChanged = { ...ready, confirmedCoverVersion: 'c0' }
  assert.equal(hasValidSampleConfirmation(coverChanged), false)
  assert.equal(batchReadiness(coverChanged).ready, false)
  assert.match(batchReadiness(coverChanged).reason, /封面/)

  const sampleOutdated = { ...ready, confirmedSampleVersion: 'old' }
  assert.equal(hasValidSampleConfirmation(sampleOutdated), false)
  assert.match(batchReadiness(sampleOutdated).reason, /样图/)

  const checkFailed = { ...sampleOutdated, sampleCheck: { matched: false, missing: [], extra: [], mismatched: [] } }
  assert.match(batchReadiness(checkFailed).reason, /校对未通过/)
})

test('delivery progress and export gate count cover plus selected pages only', () => {
  const ready = resumableDraft()
  const progress = deliveryProgress(ready)
  assert.deepEqual(progress, { done: 2, total: 5, missing: 3, failed: 1, generating: 0, complete: false })
  const state = deliveryExportState(ready)
  assert.equal(state.ready, false)
  assert.match(state.reason, /生成失败/)

  const allSelectedDone = {
    ...ready,
    imagePlan: ready.imagePlan.map((plan) =>
      plan.role === 'page' && plan.deliverySelected !== false && plan.status !== 'done'
        ? { ...plan, status: 'done', imageId: `img-${plan.index}` }
        : plan,
    ),
  }
  assert.equal(deliveryExportState(allSelectedDone).ready, true)
  assert.equal(deliveryProgress(allSelectedDone).total, 5)
})

test('outro does not change progress but counts toward the 18-image export cap', () => {
  const ready = resumableDraft()
  const cover = { ...ready.imagePlan[0], status: 'done', imageId: 'cover-img' }
  const pages = Array.from({ length: 17 }, (_, index) => ({
    ...ready.imagePlan[1],
    index: index + 1,
    role: 'page',
    sourceIndex: index,
    status: 'done',
    imageId: `page-${index}`,
    deliverySelected: true,
  }))
  const withOutro = { ...ready, imagePlan: [cover, ...pages], deliveryConfig: { appendOutro: true } }
  const withoutOutro = { ...withOutro, deliveryConfig: { appendOutro: false } }
  assert.equal(deliveryProgress(withOutro).total, 18)
  assert.equal(deliveryExportState(withoutOutro).ready, true)
  const blocked = deliveryExportState(withOutro)
  assert.equal(blocked.ready, false)
  assert.match(blocked.reason ?? '', /18|取消/)
})

test('node status surfaces sample and batch failures and honors stopped plans', () => {
  const ready = resumableDraft()
  const failedSample = {
    ...ready,
    imagePlan: ready.imagePlan.map((plan) =>
      plan.role === 'cover' ? { ...plan, status: 'error', error: '封面生成失败' } : plan,
    ),
  }
  const sampleNodes = deriveLinkNodes({ draft: failedSample, run: {} })
  assert.equal(view(sampleNodes, 'sample').status, 'error')
  assert.equal(view(sampleNodes, 'sample').error, '封面生成失败')
  assert.equal(defaultSelectedNodeId(sampleNodes), 'sample')

  const batchNodes = deriveLinkNodes({ draft: ready, run: {} })
  assert.equal(view(batchNodes, 'batch').status, 'error')
  assert.match(view(batchNodes, 'batch').error ?? '', /接口超时/)
  assert.equal(defaultSelectedNodeId(batchNodes), 'batch')
  assert.equal(view(batchNodes, 'preview').status, 'ready')
  assert.match(view(batchNodes, 'preview').summary, /生成失败|未完成/)

  const stoppedRun = deriveLinkNodes({
    draft: ready,
    run: {
      batch: { status: 'aborted', substep: 'generate', done: 1, total: 3, detail: null, error: null, startedAt: 1 },
    },
  })
  assert.equal(view(stoppedRun, 'batch').status, 'ready')
})

test('canRegenerateSelection requires valid sample confirmation and completed/failed pages', () => {
  const ready = resumableDraft()
  assert.equal(canRegenerateSelection(ready), true)
  assert.equal(canRegenerateSelection({ ...ready, confirmedSampleVersion: '' }), false)
  assert.equal(
    canRegenerateSelection({
      ...ready,
      imagePlan: ready.imagePlan.map((plan) =>
        plan.role === 'page' && plan.deliverySelected !== false ? { ...plan, status: 'idle', imageId: null } : plan,
      ),
    }),
    false,
  )
})

test('defaultSelectedNodeId prefers error over warning, waiting and ready', () => {
  const nodes = [
    { id: 'a', status: 'ready' },
    { id: 'b', status: 'waiting_human' },
    { id: 'c', status: 'warning' },
    { id: 'd', status: 'ready' },
  ]
  assert.equal(defaultSelectedNodeId(nodes), 'c')
  assert.equal(
    defaultSelectedNodeId([
      { id: 'a', status: 'ready' },
      { id: 'b', status: 'idle' },
    ]),
    'a',
  )
})

test('sample node quick confirm requires a current unconfirmed sample', () => {
  const ready = resumableDraft()
  assert.equal(canConfirmSampleFromNode(ready), false)
  assert.equal(canConfirmSampleFromNode({ ...ready, confirmedSampleVersion: '' }), true)
  assert.equal(canConfirmSampleFromNode({ ...ready, confirmedSampleVersion: '', sampleVersion: 'stale' }), false)
  assert.equal(canConfirmSampleFromNode({ ...ready, confirmedSampleVersion: '', confirmedCoverVersion: '' }), false)
  const noSample = {
    ...ready,
    confirmedSampleVersion: '',
    imagePlan: ready.imagePlan.map((plan, index) => (index === 0 ? { ...plan, status: 'error' } : plan)),
  }
  assert.equal(canConfirmSampleFromNode(noSample), false)
})

test('single image generation rejects empty versions without confirmed analysis', () => {
  const ready = {
    source: source(),
    noteContent: noteContent(),
    analysis: null,
    contentVersion: 'v1',
    analysisVersion: '',
    confirmedVersion: '',
    coverBrief: {
      titles: ['标题'],
      coverLine: '封面',
      coverLines: [{ role: 'title', text: '封面', fromSource: false }],
      coverVisual: '',
      hook: '',
      caption: [],
      cta: '',
      tags: [],
      selectedTitle: null,
    },
    coverVersion: 'c1',
    confirmedCoverVersion: 'c1',
  }
  assert.equal(canGenerateSingleImage(draft(ready)), false)
})

test('delivery export blocks deliverable images beyond the 18-image cap', () => {
  const ready = resumableDraft()
  const cover = { ...ready.imagePlan[0], status: 'done', imageId: 'cover' }
  const pages = Array.from({ length: 18 }, (_, index) => ({
    ...ready.imagePlan[1],
    index: index + 1,
    role: 'page',
    sourceIndex: index,
    status: 'done',
    imageId: `page-${index}`,
    deliverySelected: true,
  }))
  const state = deliveryExportState({
    ...ready,
    imagePlan: [cover, ...pages],
    deliveryConfig: { appendOutro: false },
  })
  assert.equal(state.ready, false)
  assert.match(state.reason ?? '', /18|取消/)
})

test('missing source images reports empty slots only', () => {
  const draftWithUrls = draft({ source: { ...source(), imageUrls: ['a', 'b', 'c'] } })
  assert.deepEqual(missingSourceImageIndexes(draftWithUrls, ['data:a', '', 'data:c']), [1])
  assert.deepEqual(missingSourceImageIndexes(draftWithUrls, ['data:a', 'data:b', 'data:c']), [])
  assert.deepEqual(missingSourceImageIndexes(draft(), []), [])
})

test('error node id locates the node whose status is error', () => {
  const nodes = [
    { id: 'link', status: 'success' },
    { id: 'content', status: 'error' },
    { id: 'clean', status: 'ready' },
  ]
  assert.equal(errorNodeId(nodes), 'content')
  assert.equal(errorNodeId([{ id: 'link', status: 'ready' }]), null)
})

test('delivery fact selection restores checked pages after replanning', () => {
  const card = (index, factId, deliverySelected) => ({
    index,
    role: 'page',
    sourceIndex: index,
    sourceUrl: '',
    illustration: '',
    textLines: [],
    deliverySelected,
    structure: {
      layout: 'single',
      panelCount: 1,
      textPlacement: 'top',
      panels: [
        {
          position: '整页',
          content: '画面',
          textLineIndexes: [0],
          source: { imageIndexes: [index], factId },
        },
      ],
    },
  })
  const current = [card(1, 'fact-1', true), card(2, 'fact-2', false), card(3, 'fact-3', true)]
  const selectedIds = selectedFactIdsOf(current)
  assert.deepEqual([...selectedIds], ['fact-1', 'fact-3'])
  const rebuilt = applyDeliveryFactSelection(
    [card(1, 'fact-1', false), card(2, 'fact-2', true), card(3, 'fact-3', false)],
    selectedIds,
  )
  assert.deepEqual(
    rebuilt.map((plan) => plan.deliverySelected),
    [true, false, true],
  )
  assert.deepEqual(applyDeliveryFactSelection([card(1, 'fact-x', true)], selectedIds)[0].deliverySelected, true)
})

test('delivery fact selection caps restored cards to the configured limit', () => {
  const card = (index, factId) => ({
    index,
    role: 'page',
    sourceIndex: index,
    sourceUrl: '',
    illustration: '',
    textLines: [],
    deliverySelected: false,
    structure: {
      layout: 'single',
      panelCount: 1,
      textPlacement: 'top',
      panels: [
        {
          position: '整页',
          content: '画面',
          textLineIndexes: [0],
          source: { imageIndexes: [index], factId },
        },
      ],
    },
  })
  const plans = Array.from({ length: 18 }, (_, index) => card(index + 1, `fact-${index + 1}`))
  const selectedIds = new Set(plans.map((plan) => `fact-${plan.index}`))
  const capped = applyDeliveryFactSelection(plans, selectedIds, 16)
  assert.equal(capped.filter((plan) => plan.deliverySelected).length, 16)
  assert.equal(capped[15]?.deliverySelected, true)
  assert.equal(capped[16]?.deliverySelected, false)
})
