import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildBatchDetails,
  buildContentDetails,
  buildDeliveryDetails,
  buildLinkDetails,
  buildPlanDetails,
  buildTranslationDetails,
  buildVisionDetails,
} from './inspector-details.ts'

function plan(overrides = {}) {
  const index = overrides.index ?? 0
  return {
    index,
    role: index === 0 ? 'cover' : 'page',
    sourceIndex: index,
    sourceUrl: 'https://img/0.webp',
    illustration: '画面描述',
    textLines: ['第一行'],
    imageId: 'img-0',
    status: 'done',
    ...overrides,
  }
}

function source(overrides = {}) {
  return {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/abc123?xsec_token=x',
    contentId: 'abc123',
    title: '标题',
    author: '作者',
    authorId: 'author-1',
    publishedAt: '2026-10-14T13:19:18.000Z',
    stats: { likes: 12000, collects: 0, comments: 3, shares: null },
    tags: ['标签'],
    caption: '正文第一段\n正文第二段',
    imageUrls: ['https://img/0.webp', 'https://img/1.webp', 'https://img/2.webp'],
    coverUrl: 'https://img/0.webp',
    videoUrl: '',
    ...overrides,
  }
}

function noteContent(overrides = {}) {
  return {
    source: { url: '', title: '', author: '', tags: [], imageCount: 3, noteType: 'image' },
    caption: { raw: '正文', cleaned: '正文', isEmpty: false },
    images: [
      {
        id: 'note-image-1',
        index: 0,
        dataUrl: '',
        role: 'slide',
        textBlocks: [{ type: 'paragraph', text: '第一张文字' }],
        description: '第一张画面',
        characters: [],
        style: '手绘',
        props: ['杯子'],
        confidence: 0.8,
      },
      {
        id: 'note-image-2',
        index: 1,
        dataUrl: '',
        role: 'photo',
        textBlocks: [],
        description: '',
        characters: [],
        style: '',
        props: [],
        confidence: 0.2,
      },
    ],
    segments: [
      {
        id: 'seg-1',
        text: '第一段正文',
        originalText: '第一段正文',
        source: 'ocr',
        imageIds: ['note-image-1'],
        kind: 'paragraph',
        selected: true,
      },
      {
        id: 'seg-2',
        text: '未选中的段落',
        originalText: '未选中的段落',
        source: 'ocr',
        imageIds: [],
        kind: 'quote',
        selected: false,
      },
    ],
    characters: [
      {
        id: 'character-1',
        name: '小明',
        role: 'protagonist',
        description: '主角描述',
        referenceImageIds: ['note-image-1'],
        style: '手绘',
      },
    ],
    style: { style: '手绘', palette: '', props: [], atmosphere: '' },
    structure: {
      contentType: 'courseware',
      sections: [{ id: 'section-1', title: '第一节', segmentIds: ['seg-1'], imageIds: ['note-image-1'] }],
      keyPoints: ['要点一'],
      quotes: ['金句一'],
      cta: '关注我',
      delivery: { recommended: 'verbatim', estimatedPages: 2 },
    },
    quality: { chars: 10, sentences: 2, ocrCoverage: 0.5, warnings: ['第 2 张置信度低'], usable: true },
    ...overrides,
  }
}

function draft(overrides = {}) {
  return {
    id: 'p1',
    projectName: '项目名',
    generationConfig: { styleNote: '', useReference: false, size: '1024x1536' },
    platform: 'xhs',
    url: 'https://xhslink.com/o/1?from=copy',
    source: source(),
    analysis: {
      summary: '摘要',
      insights: ['观察一', '观察二'],
      source: 'llm',
      model: 'test-model',
      createdAt: '2026-12-09T00:00:00.000Z',
    },
    noteContent: noteContent(),
    noteVisionVersion: 'v1',
    imagePlan: [
      plan({ index: 0, status: 'done' }),
      plan({ index: 1, status: 'sample', imageId: 'img-1' }),
      plan({ index: 2, status: 'idle', imageId: null }),
    ],
    enImagePlan: [plan({ index: 0, status: 'done', illustration: 'English illustration', textLines: ['line one'] })],
    translation: {
      title: 'English title',
      paragraphs: [{ id: 'seg-1', text: 'First paragraph' }],
      tags: ['tag'],
      summary: 'English summary',
      insights: ['insight'],
      imageLines: { 0: ['line one'] },
      imageIllustrations: { 0: 'English illustration' },
    },
    translationVersion: 'v1',
    sampleVersion: 's1',
    confirmedSampleVersion: 's1',
    enSampleVersion: 'e1',
    confirmedEnSampleVersion: '',
    sampleCheck: {
      matched: false,
      missing: ['缺一行'],
      extra: ['多一行'],
      mismatched: [{ expected: '甲', actual: '乙' }],
    },
    enSampleCheck: null,
    warnings: ['第 2 张配图下载失败'],
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    previewedAt: '2026-12-09T10:00:00.000Z',
    enPreviewedAt: '',
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  }
}

test('content details include technical fields, full caption and warnings', () => {
  const sections = buildContentDetails(draft())
  const tech = sections.find((item) => item.id === 'content-tech')
  assert.ok(tech)
  assert.ok(tech.entries[0].fields.some((field) => field.label === '内容 ID' && field.value === 'abc123'))
  assert.ok(sections.some((item) => item.id === 'content-caption'))
  assert.ok(sections.some((item) => item.id === 'content-images'))
  assert.ok(sections.some((item) => item.id === 'content-warnings'))
  assert.deepEqual(buildContentDetails(draft({ source: null })), [])
})

test('vision details expose quality, per-image metadata and segments', () => {
  const sections = buildVisionDetails(draft())
  const summary = sections.find((item) => item.id === 'vision-summary')
  assert.ok(summary)
  assert.ok(summary.entries[0].fields.some((field) => field.label === 'OCR 覆盖' && field.value === '50%'))
  const images = sections.find((item) => item.id === 'vision-images')
  assert.equal(images.entries.length, 2)
  assert.ok(images.entries[0].fields.some((field) => field.label === '置信度' && field.value === '80%'))
  const segments = sections.find((item) => item.id === 'vision-segments')
  assert.equal(segments.entries.length, 2)
  assert.ok(sections.some((item) => item.id === 'vision-warnings'))
  assert.deepEqual(buildVisionDetails(draft({ noteContent: null })), [])
})

test('translation details pair selected segments and per-image lines', () => {
  const sections = buildTranslationDetails(draft())
  const paragraphs = sections.find((item) => item.id === 'translate-paragraphs')
  assert.equal(paragraphs.entries.length, 1)
  assert.ok(paragraphs.entries[0].fields.some((field) => field.label === '英文' && field.value === 'First paragraph'))
  const images = sections.find((item) => item.id === 'translate-images')
  assert.ok(
    images.entries[0].fields.some((field) => field.label === '英文画面' && field.value === 'English illustration'),
  )

  const stale = buildTranslationDetails(draft({ contentVersion: 'v2' }))
  const summary = stale.find((item) => item.id === 'translate-summary')
  assert.ok(summary.entries[0].fields.some((field) => field.label === '状态' && field.value === '已过期'))
  assert.deepEqual(buildTranslationDetails(draft({ translation: null })), [])
})

test('batch details list every plan and missing indexes', () => {
  const sections = buildBatchDetails(draft(), 'zh')
  const status = sections.find((item) => item.id === 'batch-status')
  assert.equal(status.entries.length, 3)
  assert.ok(status.entries[1].fields.some((field) => field.label === '状态' && field.value === '样图'))
  const missing = sections.find((item) => item.id === 'batch-missing')
  assert.ok(missing.entries[0].fields.some((field) => field.label === '序号' && field.value === '内容页 3'))
  assert.equal(buildBatchDetails(draft({ imagePlan: [] }), 'zh').length, 0)
})

test('plan details switch between chinese and english plans', () => {
  const zh = buildPlanDetails(draft(), 'zh')
  const planSection = zh.find((item) => item.id === 'sample-plan')
  assert.ok(planSection.entries[0].lines.includes('文字 1：第一行'))
  const en = buildPlanDetails(draft(), 'en')
  const enPlan = en.find((item) => item.id === 'sample-plan')
  assert.ok(enPlan.entries[0].lines.includes('画面：English illustration'))
})

test('delivery details mark generated and missing images', () => {
  const sections = buildDeliveryDetails(draft(), 'zh')
  const summary = sections.find((item) => item.id === 'preview-summary')
  assert.ok(summary.entries[0].fields.some((field) => field.label === '生成图' && field.value === '2 张'))
  assert.ok(summary.entries[0].fields.some((field) => field.label === '缺图' && field.value === '1 张'))
  const images = sections.find((item) => item.id === 'preview-images')
  assert.equal(images.entries.length, 3)
  assert.ok(images.entries[2].fields.some((field) => field.label === '生成图' && field.value === '未生成'))
})

test('link details show normalized url and project history', () => {
  const sections = buildLinkDetails(draft(), 6)
  const recognized = sections.find((item) => item.id === 'link-recognized')
  assert.ok(
    recognized.entries[0].fields.some((field) => field.label === '标准化' && field.value === 'https://xhslink.com/o/1'),
  )
  const project = sections.find((item) => item.id === 'link-project')
  assert.ok(project.entries[0].fields.some((field) => field.label === '历史记录' && field.value === '6 条'))
})
