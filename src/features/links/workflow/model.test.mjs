import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canGenerateSingleImage,
  deriveLinkNodes,
  generationProgress,
  hasEnSampleImage,
  hasSampleImage,
  hasStaleTranslation,
  isConfirmed,
  isEnSampleConfirmed,
  isPreviewed,
  LINK_EDGES,
  LINK_NODE_IDS,
  needsCoverOcr,
  nextLinkStep,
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
    enImagePlan: [],
    translation: null,
    translationVersion: '',
    sampleVersion: '',
    confirmedSampleVersion: '',
    enSampleVersion: '',
    confirmedEnSampleVersion: '',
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
  assert.equal(view(previewed, 'preview').status, 'success')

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
  const sampled = { ...coverConfirmed, imagePlan: sampledPlans, sampleVersion: 's1' }
  assert.equal(nextLinkStep(sampled).node, 'sample')

  const sampleConfirmed = { ...sampled, confirmedSampleVersion: 's1' }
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

  const batchFailed = {
    ...base,
    imagePlan: [
      { ...imagePlan('sample')[0], status: 'done' },
      { ...imagePlan('idle')[0], index: 1, role: 'page', sourceIndex: 1, status: 'error' },
    ],
    sampleVersion: 's1',
    confirmedSampleVersion: 's1',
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

  const sampled = deriveLinkNodes({
    draft: draft({ ...base, sampleVersion: 's1', imagePlan: imagePlan('sample') }),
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
  const confirmed = deriveLinkNodes({
    draft: draft({
      ...base,
      sampleVersion: 's1',
      confirmedSampleVersion: 's1',
      imagePlan: confirmedPlans,
    }),
    run: {},
  })
  assert.equal(view(confirmed, 'sample').status, 'success')
  assert.equal(view(confirmed, 'batch').status, 'ready')
})

test('batch completes when every plan is generated', () => {
  const done = deriveLinkNodes({
    draft: draft({
      source: source(),
      noteContent: noteContent(),
      sampleVersion: 's1',
      confirmedSampleVersion: 's1',
      imagePlan: imagePlan('done'),
    }),
    run: {},
  })
  assert.equal(view(done, 'batch').status, 'success')
})

test('workflow keeps 14 nodes with two independent chains', () => {
  assert.equal(LINK_NODE_IDS.length, 14)
  assert.deepEqual(LINK_NODE_IDS.slice(7), [
    'sample',
    'translate',
    'batch',
    'en-sample',
    'en-batch',
    'preview',
    'en-preview',
  ])
})

test('analyze flows through the merged confirmation node', () => {
  const pairs = LINK_EDGES.map((item) => `${item.source}->${item.target}`)
  assert.ok(pairs.includes('analyze->cover'))
  assert.ok(pairs.includes('cover->sample'))
  assert.ok(pairs.includes('cover->translate'))
  assert.ok(!pairs.includes('analyze->sample'))
})

test('confirmation forks into two independent chains', () => {
  const pairs = LINK_EDGES.map((item) => `${item.source}->${item.target}`)
  assert.ok(pairs.includes('cover->sample'))
  assert.ok(pairs.includes('sample->batch'))
  assert.ok(pairs.includes('batch->preview'))
  assert.ok(pairs.includes('cover->translate'))
  assert.ok(pairs.includes('translate->en-sample'))
  assert.ok(pairs.includes('en-sample->en-batch'))
  assert.ok(pairs.includes('en-batch->en-preview'))
  assert.equal(LINK_EDGES.filter((item) => item.source === 'cover').length, 2)
  assert.equal(LINK_EDGES.filter((item) => item.target === 'batch').length, 1)
  assert.equal(LINK_EDGES.filter((item) => item.target === 'en-batch').length, 1)
})

function translation() {
  return {
    title: 'A generation, a punchline',
    paragraphs: [],
    tags: ['pun'],
    summary: '',
    insights: [],
    imageLines: { 0: [] },
  }
}

test('translate becomes ready after confirmation and warns when content changes', () => {
  const base = {
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
  }
  const ready = deriveLinkNodes({ draft: draft(base), run: {} })
  assert.equal(view(ready, 'translate').status, 'ready')

  const translatedDraft = draft({ ...base, translation: translation(), translationVersion: 'v1' })
  const translated = deriveLinkNodes({ draft: translatedDraft, run: {} })
  assert.equal(view(translated, 'translate').status, 'success')
  assert.equal(hasStaleTranslation(translatedDraft), false)

  const staleDraft = draft({ ...base, translation: translation(), translationVersion: 'v1', contentVersion: 'v2' })
  const stale = deriveLinkNodes({ draft: staleDraft, run: {} })
  assert.equal(view(stale, 'translate').status, 'warning')
  assert.equal(hasStaleTranslation(staleDraft), true)
})

test('english sample keeps its own version chain', () => {
  const enPlan = [
    {
      index: 0,
      role: 'cover',
      sourceIndex: 0,
      sourceUrl: '',
      illustration: '',
      textLines: ['line'],
      imageId: 'en-1',
      status: 'sample',
    },
  ]
  const confirmed = draft({ enImagePlan: enPlan, enSampleVersion: 'e1', confirmedEnSampleVersion: 'e1' })
  assert.equal(hasEnSampleImage(confirmed), true)
  assert.equal(isEnSampleConfirmed(confirmed), true)
  assert.equal(isEnSampleConfirmed({ ...confirmed, enSampleVersion: 'e2' }), false)
})

test('english batch completes only when every english plan is generated', () => {
  const done = deriveLinkNodes({
    draft: draft({
      source: source(),
      noteContent: noteContent(),
      imagePlan: imagePlan('idle'),
      enImagePlan: imagePlan('done'),
      enSampleVersion: 'e1',
      confirmedEnSampleVersion: 'e1',
    }),
    run: {},
  })
  assert.equal(view(done, 'batch').status, 'idle')
  assert.equal(view(done, 'en-batch').status, 'success')
})

test('english sample waits for translation, then human confirmation', () => {
  const base = {
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    translation: null,
    translationVersion: '',
    enImagePlan: [],
  }
  const waiting = deriveLinkNodes({ draft: draft(base), run: {} })
  assert.equal(view(waiting, 'en-sample').status, 'idle')

  const translated = {
    ...base,
    translation: translation(),
    translationVersion: 'v1',
    enImagePlan: imagePlan('idle'),
  }
  const ready = deriveLinkNodes({ draft: draft(translated), run: {} })
  assert.equal(view(ready, 'en-sample').status, 'ready')
  assert.equal(view(ready, 'en-batch').status, 'idle')
  assert.equal(view(ready, 'en-preview').status, 'ready')

  const sampledPlans = [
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
  const sampled = { ...translated, enImagePlan: sampledPlans, enSampleVersion: 'e1' }
  const sampledNodes = deriveLinkNodes({ draft: draft(sampled), run: {} })
  assert.equal(view(sampledNodes, 'en-sample').status, 'waiting_human')

  const confirmed = { ...sampled, confirmedEnSampleVersion: 'e1' }
  const confirmedNodes = deriveLinkNodes({ draft: draft(confirmed), run: {} })
  assert.equal(view(confirmedNodes, 'en-sample').status, 'success')
  assert.equal(view(confirmedNodes, 'en-batch').status, 'ready')
})

test('english preview completes with its own previewedAt', () => {
  const translated = draft({
    source: source(),
    noteContent: noteContent(),
    translation: translation(),
    translationVersion: 'v1',
    contentVersion: 'v1',
    enPreviewedAt: '2026-12-12T00:00:00.000Z',
  })
  const nodes = deriveLinkNodes({ draft: translated, run: {} })
  assert.equal(view(nodes, 'en-preview').status, 'success')
  assert.equal(view(nodes, 'preview').status, 'idle')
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
  assert.deepEqual(generationProgress(pageOnly), { done: 1, total: 2 })
  const coverSample = draft({ imagePlan: [{ ...pages[0], status: 'sample' }, pages[1]] })
  assert.equal(hasSampleImage(coverSample), true)
  assert.deepEqual(generationProgress(coverSample), { done: 2, total: 2 })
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
  const base = {
    source: source(),
    noteContent: noteContent(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    imagePlan: imagePlan('sample'),
    sampleVersion: 's1',
  }
  const unconfirmed = deriveLinkNodes({ draft: draft(base), run: {} })
  assert.equal(view(unconfirmed, 'batch').status, 'idle')

  const confirmed = deriveLinkNodes({ draft: draft({ ...base, confirmedSampleVersion: 's1' }), run: {} })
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

test('old translations without imageIllustrations are stale when plans have illustrations', () => {
  const nodes = deriveLinkNodes({
    draft: draft({
      source: source(),
      noteContent: noteContent(),
      contentVersion: 'v1',
      translationVersion: 'v1',
      translation: translation(),
      enImagePlan: [{ ...imagePlan('idle')[0], illustration: '中文画面' }],
    }),
    run: {},
  })
  assert.equal(view(nodes, 'translate').status, 'warning')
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
