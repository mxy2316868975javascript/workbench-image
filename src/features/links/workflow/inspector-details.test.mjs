import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDateTime } from '../../../lib/date-time.ts'
import {
  buildAnalyzeDetails,
  buildBatchDetails,
  buildCleanDetails,
  buildContentDetails,
  buildCoverDetails,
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

test('delivery details use clean title and normalized tags', () => {
  const dirty = draft({
    source: source({
      title: '第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物',
      caption: '正文第一段 #科普',
      tags: ['#冷知识', '冷知识科普'],
    }),
    noteContent: null,
  })
  const sections = buildDeliveryDetails(dirty, 'zh')
  const summary = sections.find((item) => item.id === 'preview-summary')
  const title = summary.entries[0].fields.find((field) => field.label === '标题')
  assert.equal(title.value, '第4集 | 500个生活冷知识第四集。')
  assert.ok(!title.value.includes('#'))
  assert.ok(summary.entries[0].fields.some((field) => field.label === '标签' && field.value === '4 个'))
  assert.ok(summary.entries[0].fields.some((field) => field.label === '话题标签' && field.value === '4/10'))

  const clean = buildCleanDetails(dirty)
  const tags = clean.find((item) => item.id === 'clean-tags')
  assert.deepEqual(tags.entries[0].lines, ['#冷知识', '#冷知识科普', '#科普', '#图解万物'])
  const linkSections = buildLinkDetails(dirty, 1)
  const recognized = linkSections.find((item) => item.id === 'link-recognized')
  const fetched = recognized.entries[0].fields.find((field) => field.label === '已抓取')
  assert.ok(!fetched.value.includes('#'))

  const withCover = buildCoverDetails({
    ...dirty,
    coverBrief: {
      titles: ['第4集 | 500个生活冷知识第四集。#冷知识'],
      coverLine: '标题 #科普',
      coverLines: [{ role: 'title', text: '标题 #科普', fromSource: false }],
      coverVisual: '画面',
      hook: '开头 #冷知识',
      caption: ['正文 #科普'],
      cta: '关注 #图解万物',
      tags: ['#冷知识', '冷知识科普'],
      selectedTitle: 0,
    },
  })
  const titles = withCover.find((item) => item.id === 'cover-titles')
  assert.deepEqual(titles.entries[0].lines, ['第4集 | 500个生活冷知识第四集。'])
  const copy = withCover.find((item) => item.id === 'cover-copy')
  assert.ok(!JSON.stringify(copy).includes('##'))
  assert.ok(copy.entries.some((item) => item.lines?.includes('主｜标题')))
  assert.ok(copy.entries.some((item) => item.lines?.includes('#冷知识')))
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

test('formats ISO version timestamps while preserving hash versions and invalid time fallback', () => {
  const iso = '2026-12-18T00:44:59.967Z'
  const fields = (sections) =>
    sections.flatMap((section) =>
      section.entries.flatMap((entry) => entry.fields.map((field) => [field.label, field.value])),
    )
  const d = draft({
    contentVersion: iso,
    analysisVersion: iso,
    confirmedVersion: iso,
    noteVisionVersion: iso,
    translationVersion: iso,
    previewedAt: iso,
    coverVersion: 'c1-x430js',
    confirmedCoverVersion: 'c1-x430js',
    sampleVersion: 'v1-2pml5i',
    confirmedSampleVersion: 'v1-2pml5i',
    analysis: {
      summary: '摘要',
      insights: ['观察一'],
      source: 'llm',
      model: 'test-model',
      createdAt: iso,
    },
  })
  const analyze = fields(buildAnalyzeDetails(d))
  assert.ok(analyze.some(([label, value]) => label === '时间' && value === formatDateTime(iso)))
  assert.ok(analyze.some(([label, value]) => label === '分析版本' && value === formatDateTime(iso)))
  assert.ok(analyze.some(([label, value]) => label === '内容版本' && value === formatDateTime(iso)))
  assert.ok(!analyze.some(([, value]) => value === iso))

  const delivery = fields(buildDeliveryDetails(d, 'zh'))
  assert.ok(delivery.some(([label, value]) => label === '预览时间' && value === formatDateTime(iso)))
  assert.ok(delivery.some(([label, value]) => label === '内容版本' && value === formatDateTime(iso)))
  assert.ok(delivery.some(([label, value]) => label === '确认版本' && value === formatDateTime(iso)))

  const cover = fields(buildCoverDetails(d))
  assert.ok(cover.some(([label, value]) => label === '建议版本' && value === 'c1-x430js'))
  assert.ok(cover.some(([label, value]) => label === '确认版本' && value === 'c1-x430js'))
  const plan = fields(buildPlanDetails(d, 'zh'))
  assert.ok(plan.some(([label, value]) => label === '样图版本' && value === 'v1-2pml5i'))

  const invalid = fields(buildDeliveryDetails(draft({ previewedAt: 'v1' }), 'zh'))
  assert.ok(invalid.some(([label, value]) => label === '预览时间' && value === '—'))
  assert.ok(!invalid.some(([, value]) => typeof value === 'string' && value.includes('Invalid Date')))
})
