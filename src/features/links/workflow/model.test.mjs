import assert from 'node:assert/strict'
import test from 'node:test'
import { deriveLinkNodes, isConfirmed, isPreviewed } from './model.ts'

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
      contentVersion: 'v1',
      analysisVersion: 'v1',
    }),
    run: {},
  })
  assert.equal(view(analyzed, 'analyze').status, 'success')
  assert.equal(view(analyzed, 'review').status, 'waiting_human')
  assert.equal(view(analyzed, 'preview').status, 'idle')

  const base = {
    source: source(),
    analysis: analysis(),
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
  }
  const confirmed = deriveLinkNodes({ draft: draft(base), run: {} })
  assert.equal(isConfirmed(draft(base)), true)
  assert.equal(isPreviewed(draft(base)), false)
  assert.equal(view(confirmed, 'review').status, 'success')
  assert.equal(view(confirmed, 'preview').status, 'ready')

  const previewedDraft = { ...base, previewedAt: 'v1' }
  const previewed = deriveLinkNodes({ draft: draft(previewedDraft), run: {} })
  assert.equal(isPreviewed(draft(previewedDraft)), true)
  assert.equal(view(previewed, 'preview').status, 'success')

  const stale = deriveLinkNodes({ draft: draft({ ...previewedDraft, contentVersion: 'v2' }), run: {} })
  assert.equal(view(stale, 'analyze').status, 'warning')
  assert.equal(view(stale, 'review').status, 'warning')
  assert.equal(view(stale, 'preview').status, 'warning')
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

  const confirmed = deriveLinkNodes({
    draft: draft({
      ...base,
      sampleVersion: 's1',
      confirmedSampleVersion: 's1',
      imagePlan: imagePlan('sample'),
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
