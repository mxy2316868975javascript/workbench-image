import assert from 'node:assert/strict'
import test from 'node:test'
import { deriveLinkNodes, isConfirmed, isPreviewed } from './model.ts'

function comment(id, content, likeCount = 0, extra = {}) {
  return {
    id,
    parentId: null,
    author: `用户${id}`,
    userId: `u-${id}`,
    content,
    likeCount,
    ipLocation: '广东',
    createdAt: '2026-10-15',
    isSub: false,
    replyCount: 0,
    flags: { emojiOnly: false, empty: false, mentionOnly: false, ad: false },
    ...extra,
  }
}

function draft(overrides = {}) {
  return {
    id: 'p1',
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    source: null,
    comments: [],
    stats: null,
    analysis: null,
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
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  }
}

function stats() {
  return {
    visibleTotal: 2,
    platformTotal: 167,
    missing: 165,
    topLevel: 1,
    replies: 1,
    topIps: [],
    dateBuckets: [],
    topComments: [],
    emojiOnly: 0,
    empty: 0,
    mentionOnly: 0,
    adCount: 0,
  }
}

function analysis() {
  return {
    summary: '摘要',
    jokePairs: [],
    categories: [],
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
  assert.equal(view(nodes, 'comments').status, 'idle')
  assert.equal(view(nodes, 'analyze').status, 'idle')
})

test('source moves login/content to success and enables comments', () => {
  const nodes = deriveLinkNodes({ draft: draft({ source: source() }), run: {} })
  assert.equal(view(nodes, 'login').status, 'success')
  assert.equal(view(nodes, 'content').status, 'success')
  assert.equal(view(nodes, 'comments').status, 'ready')
})

test('comments with a gap are a warning; analysis waits for review', () => {
  const nodes = deriveLinkNodes({
    draft: draft({ source: source(), comments: [comment('1', '我母鸡是什么意思？')], stats: stats() }),
    run: {},
  })
  assert.equal(view(nodes, 'comments').status, 'warning')
  assert.equal(view(nodes, 'clean').status, 'success')
  assert.equal(view(nodes, 'analyze').status, 'ready')

  const analyzed = deriveLinkNodes({
    draft: draft({
      source: source(),
      comments: [comment('1', '我母鸡是什么意思？')],
      stats: stats(),
      analysis: analysis(),
      contentVersion: 'v1',
      analysisVersion: 'v1',
    }),
    run: {},
  })
  assert.equal(view(analyzed, 'analyze').status, 'success')
  assert.equal(view(analyzed, 'review').status, 'waiting_human')
  assert.equal(view(analyzed, 'preview').status, 'idle')
})

test('confirm enables preview; previewedAt marks it done; stale analysis warns', () => {
  const base = {
    source: source(),
    comments: [comment('1', '我母鸡是什么意思？')],
    stats: stats(),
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

test('zero comments and blocked source surface as warnings', () => {
  const zeroStats = { ...stats(), visibleTotal: 0, platformTotal: 0, missing: 0, topLevel: 0, replies: 0 }
  const nodes = deriveLinkNodes({
    draft: draft({
      source: { ...source(), title: '安全限制', author: '' },
      comments: [],
      stats: zeroStats,
      analysis: analysis(),
      contentVersion: 'v1',
      analysisVersion: 'v1',
    }),
    run: {},
  })
  assert.equal(view(nodes, 'content').status, 'warning')
  assert.equal(view(nodes, 'comments').status, 'warning')
  assert.equal(view(nodes, 'clean').status, 'warning')
  assert.equal(view(nodes, 'analyze').status, 'warning')
  assert.equal(view(nodes, 'review').status, 'warning')
})

test('login waiting and comments progress map to the shared statuses', () => {
  const nodes = deriveLinkNodes({
    draft: draft({ source: source() }),
    run: {
      login: { status: 'waiting', substep: 'scan', done: null, total: null, error: null, startedAt: 1 },
      comments: { status: 'running', substep: 'load', done: 5, total: 16, error: null, startedAt: 1 },
    },
  })
  assert.equal(view(nodes, 'login').status, 'waiting_human')
  assert.equal(view(nodes, 'comments').status, 'running')
  assert.deepEqual(view(nodes, 'comments').progress, { done: 5, total: 16 })
  assert.equal(view(nodes, 'comments').substeps[0].status, 'running')
})
