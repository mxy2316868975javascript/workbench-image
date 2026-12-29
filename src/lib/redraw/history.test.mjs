import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  HISTORY_ACTION_LABELS,
  buildHistorySummary,
  createHistoryIdentity,
  historyLinkKeyOf,
  historyTitleOf,
  isLegacyRedrawRecord,
  planRedrawHistoryDedupe,
  sanitizeHistoryRecord,
  sortHistorySummaries,
} = await import('./history.ts')

const draft = {
  draftId: 'redraw:h1',
  historyId: 'h1',
  url: 'https://xhslink.com/o/demo',
  source: {
    platform: 'xhs',
    url: 'https://www.xiaohongshu.com/explore/demo',
    resolvedUrl: '',
    contentId: 'demo',
    title: '心理学上有一个真相',
    author: '演示作者',
    authorId: '',
    publishedAt: '',
    stats: {},
    tags: [],
    caption: '',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
  },
  copy: [
    { index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' },
    { index: 1, top: '第二张上格', bottom: '第二张下格' },
  ],
  briefs: [],
  selected: [0, 1],
  characterMode: 'card',
  characterCardId: '',
  characterName: '',
  characterDescription: '',
  characterPrompt: '',
  characterLabel: '',
  characterTextGenerated: false,
  stylePrompt: '复古博物图鉴',
  credit: { originalAuthor: '', originalUrl: '', note: '' },
  manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
  publish: { platforms: {}, cover: {}, activePlatform: 'xhs', generatedAt: '', model: 'm', warnings: [] },
  warnings: [],
  updatedAt: '2026-12-27T00:00:00.000Z',
}

const counts = {
  generatedImages: 1,
  composedImages: 1,
  coverGenerated: true,
  characterRefCount: 2,
  lastAction: 'cover',
}

test('标题优先来源标题，回退首格文案与未命名', () => {
  assert.equal(historyTitleOf(draft), '心理学上有一个真相')
  assert.equal(historyTitleOf({ ...draft, source: null }), '心理学上有一个真相')
  assert.equal(historyTitleOf({ ...draft, source: null, copy: [] }), '未命名工作流')
})

test('摘要统计生成/合成/封面/发布数量并截断到文案总数', () => {
  const summary = buildHistorySummary({
    id: 'h1',
    imageDraftId: 'redraw:h1',
    createdAt: 1000,
    updatedAt: 2000,
    draft,
    counts: { ...counts, generatedImages: 5, composedImages: -1 },
    lastExport: { filename: 'a.zip', exportedAt: '2026-12-27T00:00:00.000Z' },
  })
  assert.equal(summary.totalImages, 2)
  assert.equal(summary.generatedImages, 2)
  assert.equal(summary.composedImages, 0)
  assert.equal(summary.coverGenerated, true)
  assert.equal(summary.hasPublish, true)
  assert.equal(summary.characterRefCount, 2)
  assert.equal(summary.lastAction, 'cover')
  assert.equal(summary.platform, 'xhs')
  assert.equal(summary.author, '演示作者')
  assert.equal(summary.lastExport?.filename, 'a.zip')
  assert.equal(summary.imageDraftId, 'redraw:h1')
})

test('createHistoryIdentity 生成唯一历史 id 与独立 draftId', () => {
  const a = createHistoryIdentity()
  const b = createHistoryIdentity()
  assert.notEqual(a.historyId, b.historyId)
  assert.equal(a.draftId, `redraw:${a.historyId}`)
  assert.equal(b.draftId, `redraw:${b.historyId}`)
})

test('sanitizeHistoryRecord 清洗字段并回填缺省摘要', () => {
  const record = sanitizeHistoryRecord({
    id: 'h1',
    schemaVersion: 99,
    imageDraftId: '',
    createdAt: 1000,
    updatedAt: 2000,
    draft: { ...draft, historyId: '', draftId: 'redraw:legacy' },
    summary: { platform: 'bad', lastAction: 'nope', coverGenerated: 'yes', generatedImages: 1 },
  })
  assert.ok(record)
  assert.equal(record.schemaVersion, 1)
  assert.equal(record.imageDraftId, 'redraw:legacy')
  assert.equal(record.draft.historyId, 'h1')
  assert.equal(record.draft.draftId, 'redraw:legacy')
  assert.equal(record.summary.imageDraftId, 'redraw:legacy')
  assert.equal(record.summary.platform, 'xhs')
  assert.equal(record.summary.lastAction, 'edited')
  assert.equal(record.summary.coverGenerated, false)
  assert.equal(record.summary.generatedImages, 1)
  assert.equal(record.summary.totalImages, 2)
  assert.equal(sanitizeHistoryRecord(null), null)
  assert.equal(sanitizeHistoryRecord({ id: '' }), null)
})

test('sanitizeHistoryRecord 保留导出信息并修正异常时间', () => {
  const record = sanitizeHistoryRecord({
    id: 'h1',
    imageDraftId: 'redraw:h1',
    updatedAt: 'bad',
    draft: { ...draft, updatedAt: 'not-a-date' },
    summary: {
      lastAction: 'exported',
      lastExport: { filename: 'x.zip', exportedAt: '2026-12-27T00:00:00.000Z' },
      know: 'ignore',
    },
  })
  assert.ok(record)
  assert.equal(record.createdAt, 0)
  assert.equal(record.updatedAt, 0)
  assert.equal(record.summary.lastAction, 'exported')
  assert.equal(record.summary.lastExport?.filename, 'x.zip')
})

test('列表按 updatedAt 倒序，动作标签完整', () => {
  const make = (id, updatedAt) => ({
    ...buildHistorySummary({ id, imageDraftId: `redraw:${id}`, createdAt: 1, updatedAt, draft, counts }),
  })
  const sorted = sortHistorySummaries([make('a', 10), make('c', 30), make('b', 20)])
  assert.deepEqual(
    sorted.map((item) => item.id),
    ['c', 'b', 'a'],
  )
  assert.deepEqual(Object.keys(HISTORY_ACTION_LABELS).sort(), [
    'cleared',
    'cover',
    'created',
    'edited',
    'exported',
    'generated',
    'parsed',
    'question',
  ])
  assert.equal(HISTORY_ACTION_LABELS.question, '一句话起稿')
})

test('提问起稿摘要：标题优先提问，inputType=question，不被旧任务判定命中', () => {
  const questionDraft = {
    ...draft,
    source: null,
    url: '',
    question: '为什么越睡越累？'.repeat(10),
  }
  assert.equal(historyTitleOf(questionDraft), `${'为什么越睡越累？'.repeat(5)}…`)
  const summary = buildHistorySummary({
    id: 'h3',
    imageDraftId: 'redraw:h3',
    createdAt: 1,
    updatedAt: 2,
    draft: questionDraft,
    counts: { ...counts, lastAction: 'question' },
  })
  assert.equal(summary.inputType, 'question')
  assert.equal(summary.title, `${'为什么越睡越累？'.repeat(5)}…`)
  assert.equal(isLegacyRedrawRecord({ draft: questionDraft, summary: { inputType: 'question' } }), false)
  const record = sanitizeHistoryRecord({
    id: 'h3',
    imageDraftId: 'redraw:h3',
    createdAt: 1,
    updatedAt: 2,
    draft: questionDraft,
    summary: { inputType: 'question', lastAction: 'question' },
  })
  assert.equal(record?.summary.inputType, 'question')
  assert.equal(record?.summary.lastAction, 'question')
  assert.equal(record?.draft.question, questionDraft.question)
})

test('旧任务判定：textSource 或旧 inputType=text 均命中，正常链接任务不命中', () => {
  const pureText = {
    ...draft,
    source: null,
    url: '',
    textSource: { title: '停止内耗的 13 句话', rawText: '原文内容' },
  }
  const linkText = {
    ...draft,
    textSource: { title: '另一个标题', rawText: '合并素材原文' },
  }
  assert.equal(isLegacyRedrawRecord({ draft: pureText, summary: { inputType: 'text' } }), true)
  assert.equal(isLegacyRedrawRecord({ draft: linkText, summary: { inputType: 'link' } }), true)
  assert.equal(isLegacyRedrawRecord({ draft, summary: { inputType: 'text' } }), true)
  assert.equal(isLegacyRedrawRecord({ draft, summary: { inputType: 'link' } }), false)
  assert.equal(isLegacyRedrawRecord({ draft, summary: {} }), false)
  assert.equal(isLegacyRedrawRecord(null), false)
})

test('旧任务清洗：inputType=text 不保留，textSource 被移除', () => {
  const textDraft = {
    ...draft,
    source: null,
    url: '',
    textSource: { title: '停止内耗的 13 句话', rawText: '原文内容' },
  }
  const summary = buildHistorySummary({
    id: 'h2',
    imageDraftId: 'redraw:h2',
    createdAt: 1,
    updatedAt: 2,
    draft: textDraft,
    counts: { ...counts, lastAction: 'parsed' },
  })
  assert.equal(summary.inputType, '')
  assert.equal(summary.title, '心理学上有一个真相')
  const record = sanitizeHistoryRecord({
    id: 'h2',
    imageDraftId: 'redraw:h2',
    createdAt: 1,
    updatedAt: 2,
    draft: textDraft,
    summary: { inputType: 'text', title: '旧标题' },
  })
  assert.equal(record?.summary.inputType, '')
  assert.equal(record?.summary.title, '旧标题')
  assert.equal('textSource' in (record?.draft ?? {}), false)
})

function makeHistoryRecord(id, updatedAt, sourcePatch = {}, imageDraftId = `redraw:${id}`) {
  const record = sanitizeHistoryRecord({
    id,
    imageDraftId,
    createdAt: 1,
    updatedAt,
    draft: {
      ...draft,
      draftId: imageDraftId,
      historyId: id,
      source: draft.source ? { ...draft.source, ...sourcePatch } : null,
      updatedAt: new Date(updatedAt).toISOString(),
    },
    summary: {},
  })
  assert.ok(record)
  return record
}

test('同链接匹配键：contentId 优先、URL 归一化兜底、平台隔离、无来源不参与', () => {
  const base = historyLinkKeyOf(draft)
  assert.equal(base, 'xhs:demo')
  assert.equal(
    historyLinkKeyOf({
      ...draft,
      source: { ...draft.source, url: 'https://xhslink.com/other', resolvedUrl: 'https://other' },
    }),
    'xhs:demo',
  )
  const noContent = {
    ...draft.source,
    contentId: '',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/abc?utm_source=x#hash',
    url: 'https://xhslink.com/a',
  }
  assert.equal(historyLinkKeyOf({ ...draft, source: noContent }), 'xhs:https://www.xiaohongshu.com/explore/abc')
  assert.equal(
    historyLinkKeyOf({
      ...draft,
      source: { ...noContent, contentId: '', resolvedUrl: '', url: 'https://xhslink.com/o/x?xsec_token=1' },
    }),
    'xhs:https://xhslink.com/o/x',
  )
  assert.equal(historyLinkKeyOf({ ...draft, source: { ...draft.source, platform: 'douyin' } }), 'douyin:demo')
  assert.equal(historyLinkKeyOf({ ...draft, source: null }), '')
  const summary = buildHistorySummary({
    id: 'h1',
    imageDraftId: 'redraw:h1',
    createdAt: 1,
    updatedAt: 2,
    draft,
    counts,
  })
  assert.equal(summary.linkKey, 'xhs:demo')
  const sanitized = sanitizeHistoryRecord({
    id: 'h1',
    imageDraftId: 'redraw:h1',
    createdAt: 1,
    updatedAt: 2,
    draft,
    summary: { linkKey: '' },
  })
  assert.equal(sanitized?.summary.linkKey, 'xhs:demo')
})

test('同链接去重计划：保留当前记录或最新记录，并只清理重复记录独享图片', () => {
  const older = makeHistoryRecord('older', 100, {}, 'redraw:older')
  const newer = makeHistoryRecord('newer', 200, {}, 'redraw:newer')
  const otherLink = makeHistoryRecord('other', 300, { contentId: 'other-id' }, 'redraw:other')
  const question = sanitizeHistoryRecord({
    id: 'question',
    imageDraftId: 'redraw:q',
    createdAt: 1,
    updatedAt: 400,
    draft: { ...draft, draftId: 'redraw:q', historyId: 'question', source: null, url: '', question: '为什么' },
    summary: {},
  })
  assert.ok(question)
  const latestPlan = planRedrawHistoryDedupe([older, newer, otherLink, question])
  assert.deepEqual(latestPlan.removeIds, ['older'])
  assert.deepEqual(latestPlan.removeDraftIds, ['redraw:older'])
  assert.ok(latestPlan.keepIds.includes('newer'))
  assert.ok(latestPlan.keepIds.includes('other'))
  assert.ok(latestPlan.keepIds.includes('question'))

  const currentPlan = planRedrawHistoryDedupe([older, newer], { preferId: 'older' })
  assert.deepEqual(currentPlan.removeIds, ['newer'])
  assert.deepEqual(currentPlan.removeDraftIds, ['redraw:newer'])

  const shared = makeHistoryRecord('shared', 150, {}, 'redraw:newer')
  const sharedPlan = planRedrawHistoryDedupe([older, newer, shared])
  assert.equal(sharedPlan.removeIds.includes('shared'), true)
  assert.equal(sharedPlan.removeDraftIds.includes('redraw:newer'), false)
})
