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
  buildSampleCheckDetails,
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
    sampleVersion: 's1',
    confirmedSampleVersion: 's1',
    sampleCheck: {
      matched: false,
      missing: ['缺一行'],
      extra: ['多一行'],
      mismatched: [{ expected: '甲', actual: '乙' }],
    },
    warnings: ['第 2 张配图下载失败'],
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    previewedAt: '2026-12-09T10:00:00.000Z',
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

test('batch details list every plan and missing indexes', () => {
  const sections = buildBatchDetails(draft())
  const status = sections.find((item) => item.id === 'batch-status')
  assert.equal(status.entries.length, 3)
  assert.ok(status.entries[1].fields.some((field) => field.label === '状态' && field.value === '样图'))
  const missing = sections.find((item) => item.id === 'batch-missing')
  assert.ok(missing.entries[0].fields.some((field) => field.label === '序号' && field.value === '内容页 3'))
  assert.equal(buildBatchDetails(draft({ imagePlan: [] })).length, 0)
})

test('plan details display the chinese plan', () => {
  const zh = buildPlanDetails(draft())
  const planSection = zh.find((item) => item.id === 'sample-plan')
  assert.ok(planSection.entries[0].lines.includes('文字 1：第一行'))
})

test('delivery details mark generated and missing images', () => {
  const sections = buildDeliveryDetails(draft())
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
  const sections = buildDeliveryDetails(dirty)
  const summary = sections.find((item) => item.id === 'preview-summary')
  const title = summary.entries[0].fields.find((field) => field.label === '标题')
  assert.equal(title.value, '第4集 | 500个生活冷知识第四集。')
  assert.ok(!title.value.includes('#'))
  assert.ok(summary.entries[0].fields.some((field) => field.label === '标签' && field.value === '4 个'))
  assert.ok(summary.entries[0].fields.some((field) => field.label === '话题标签' && field.value === '4/4'))

  const clean = buildCleanDetails(dirty)
  const tags = clean.find((item) => item.id === 'clean-tags')
  assert.deepEqual(tags.entries[0].lines, ['#冷知识', '#冷知识科普', '#科普', '#图解万物'])
  const linkSections = buildLinkDetails(dirty, 1)
  const recognized = linkSections.find((item) => item.id === 'link-recognized')
  const fetched = recognized.entries[0].fields.find((field) => field.label === '已抓取')
  assert.ok(!fetched.value.includes('#'))

  const coverBrief = {
    titles: ['第4集 | 500个生活冷知识第四集。#冷知识'],
    coverLine: '标题 #科普',
    coverLines: [
      { role: 'title', text: '标题 #科普', fromSource: false },
      { role: 'badge', text: '第一集', fromSource: true },
    ],
    coverVisual: '画面',
    hook: '开头 #冷知识',
    caption: ['正文 #科普'],
    cta: '关注 #图解万物',
    tags: ['#冷知识', '冷知识科普'],
    selectedTitle: 0,
  }
  const withCover = buildCoverDetails({ ...dirty, coverBrief })
  const titles = withCover.find((item) => item.id === 'cover-titles')
  assert.deepEqual(titles.entries[0].lines, ['第4集 | 500个生活冷知识第四集。'])
  const copy = withCover.find((item) => item.id === 'cover-copy')
  assert.ok(!JSON.stringify(copy).includes('##'))
  assert.ok(copy.entries.some((item) => item.lines?.includes('主｜标题')))
  assert.ok(!copy.entries.some((item) => item.lines?.includes('期｜第一集')))
  assert.ok(copy.entries.some((item) => item.lines?.includes('#冷知识')))

  const withIssue = buildCoverDetails({ ...dirty, coverBrief: { ...coverBrief, includeIssue: true } })
  const issueCopy = withIssue.find((item) => item.id === 'cover-copy')
  assert.ok(issueCopy.entries.some((item) => item.lines?.includes('期｜第一集')))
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

  const delivery = fields(buildDeliveryDetails(d))
  assert.ok(delivery.some(([label, value]) => label === '预览时间' && value === formatDateTime(iso)))
  assert.ok(delivery.some(([label, value]) => label === '内容版本' && value === formatDateTime(iso)))
  assert.ok(delivery.some(([label, value]) => label === '确认版本' && value === formatDateTime(iso)))

  const cover = fields(buildCoverDetails(d))
  assert.ok(cover.some(([label, value]) => label === '建议版本' && value === 'c1-x430js'))
  assert.ok(cover.some(([label, value]) => label === '确认版本' && value === 'c1-x430js'))
  const plan = fields(buildPlanDetails(d))
  assert.ok(plan.some(([label, value]) => label === '样图版本' && value === 'v1-2pml5i'))

  const invalid = fields(buildDeliveryDetails(draft({ previewedAt: 'v1' })))
  assert.ok(invalid.some(([label, value]) => label === '预览时间' && value === '—'))
  assert.ok(!invalid.some(([, value]) => typeof value === 'string' && value.includes('Invalid Date')))
})

test('batch missing list only includes selected delivery cards', () => {
  const base = draft({
    imagePlan: [
      plan({ index: 0, status: 'sample', deliverySelected: true }),
      plan({ index: 1, status: 'idle', deliverySelected: true }),
      plan({ index: 2, status: 'idle', deliverySelected: false }),
    ],
  })
  const missing = buildBatchDetails(base).find((item) => item.id === 'batch-missing')
  assert.ok(missing)
  assert.equal(missing.entries[0].fields.find((field) => field.label === '序号').value, '内容页 2')
})

test('detail metadata marks semantic tones and monospace fields without changing labels or values', () => {
  const content = buildContentDetails(draft())
  assert.equal(content.find((item) => item.id === 'content-warnings')?.tone, 'warn')
  const tech = content.find((item) => item.id === 'content-tech')
  const contentId = tech.entries[0].fields.find((field) => field.label === '内容 ID')
  assert.equal(contentId.value, 'abc123')
  assert.equal(contentId.mono, true)

  const links = buildLinkDetails(draft(), 1)
  const normalized = links
    .flatMap((item) => item.entries)
    .flatMap((item) => item.fields)
    .find((field) => field.label === '标准化')
  assert.equal(normalized.value, 'https://xhslink.com/o/1')
  assert.equal(normalized.mono, true)

  const check = buildSampleCheckDetails(draft())
  assert.equal(check[0].tone, 'warn')
  const failed = check[0].entries[0].fields
  assert.equal(failed.find((field) => field.label === '结果').value, '需检查')
  assert.equal(failed.find((field) => field.label === '结果').tone, 'warn')

  const matched = buildSampleCheckDetails({
    ...draft(),
    sampleCheck: { matched: true, missing: [], extra: [], mismatched: [] },
  })
  assert.equal(matched[0].tone, 'success')
  assert.equal(matched[0].entries[0].fields.find((field) => field.label === '结果').tone, 'success')

  const delivery = buildDeliveryDetails(draft())
  const summary = delivery.find((item) => item.id === 'preview-summary')
  assert.equal(summary.tone, 'warn')
  const fields = summary.entries[0].fields
  assert.equal(fields.find((field) => field.label === '发布校验').tone, 'warn')
  assert.equal(fields.find((field) => field.label === '缺图').value, '1 张')
  assert.equal(fields.find((field) => field.label === '缺图').tone, 'warn')
  const version = delivery.find((item) => item.id === 'preview-version')
  const previewedAt = version.entries[0].fields.find((field) => field.label === '预览时间')
  assert.equal(previewedAt.value, formatDateTime(draft().previewedAt))
  assert.equal(previewedAt.mono, true)
})
