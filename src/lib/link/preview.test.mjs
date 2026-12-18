import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDateTime } from '../date-time.ts'
import { buildDelivery, buildJson, buildJsonFromDelivery, buildMarkdown, buildMarkdownFromDelivery } from './preview.ts'

function draft() {
  return {
    id: 'p1',
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    source: {
      platform: 'xhs',
      url: 'https://xhslink.com/o/1',
      resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
      contentId: '1',
      title: '一代人有一代人的笑点',
      author: '豚个自在',
      authorId: '',
      publishedAt: '2026-10-14T13:19:18.000Z',
      stats: { likes: 6943, collects: 3917, comments: 167, shares: 1793 },
      tags: ['谐音梗'],
      caption: '鸡不可湿',
      imageUrls: ['https://example.com/1.webp', 'https://example.com/2.webp'],
      coverUrl: '',
      videoUrl: '',
    },
    noteContent: {
      source: { url: '', title: '', author: '', tags: [], imageCount: 2, noteType: '' },
      caption: { raw: '鸡不可湿', cleaned: '鸡不可湿', isEmpty: false },
      images: [],
      segments: [
        {
          id: 's1',
          text: '第一段正文',
          originalText: '第一段正文',
          source: 'ocr',
          imageIds: [],
          kind: 'paragraph',
          selected: true,
        },
        {
          id: 's2',
          text: '未选中的段落',
          originalText: '未选中的段落',
          source: 'ocr',
          imageIds: [],
          kind: 'paragraph',
          selected: false,
        },
      ],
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
      quality: { chars: 10, sentences: 1, ocrCoverage: 1, warnings: [], usable: true },
    },
    analysis: {
      summary: '这篇笔记在讲谐音梗。',
      insights: ['配图是谜面'],
      source: 'llm',
      model: 'test',
      createdAt: '2026-12-09T00:00:00.000Z',
    },
    imagePlan: [
      {
        index: 0,
        role: 'cover',
        sourceIndex: 0,
        sourceUrl: 'https://example.com/1.webp',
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
        imageId: null,
        status: 'idle',
      },
    ],
    warnings: [],
    contentVersion: 'v1',
    analysisVersion: 'v1',
    confirmedVersion: 'v1',
    translation: null,
    translationVersion: '',
    previewedAt: '2026-12-09T10:00:00.000Z',
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  }
}

test('delivery includes title, selected segments, tags and images', () => {
  const delivery = buildDelivery(draft())
  assert.equal(delivery.title, '一代人有一代人的笑点')
  assert.deepEqual(delivery.tags, ['谐音梗'])
  assert.deepEqual(delivery.paragraphs, ['第一段正文'])
  assert.equal(delivery.images.length, 2)
  assert.equal(delivery.images[0].sourceUrl, 'https://example.com/1.webp')
  assert.equal(delivery.images[0].generated, 'generated-1.png')
  assert.equal(delivery.images[0].role, 'cover')
  assert.equal(delivery.images[0].label, '封面')
  assert.equal(delivery.images[1].role, 'page')
  assert.equal(delivery.images[1].generated, null)
  assert.equal(delivery.platform, '小红书')
  assert.equal(delivery.platformCode, 'xhs')
  assert.equal(delivery.publish.platform, 'xiaohongshu')
  assert.equal(delivery.publish.title, '一代人有一代人的笑点')
  assert.equal(delivery.publish.counts.title, 10)
  assert.equal(delivery.publish.counts.images, 2)
  assert.equal(delivery.publish.counts.tags, 1)
  assert.match(delivery.publish.bodyWithTags, /第一段正文/)
  assert.match(delivery.publish.tagsLine, /^#谐音梗$/)
})

test('uses explicit exported filenames in delivery and publish warnings', () => {
  const delivery = buildDelivery(draft(), 'zh', {
    generatedIndexes: new Set([0]),
    generatedFiles: { 0: '01-cover.jpg' },
  })
  assert.equal(delivery.images[0].generated, '01-cover.jpg')
  assert.ok(delivery.publish.warnings.some((item) => item.includes('1 张图片未生成')))
})

test('extra cover publishes correct image count and order', () => {
  const extra = draft()
  extra.imagePlan = [
    {
      index: 0,
      role: 'cover',
      sourceIndex: null,
      sourceUrl: '',
      illustration: '',
      textLines: [],
      imageId: 'img-c',
      status: 'sample',
    },
    {
      index: 1,
      role: 'page',
      sourceIndex: 0,
      sourceUrl: 'https://example.com/1.webp',
      illustration: '',
      textLines: [],
      imageId: 'img-1',
      status: 'done',
    },
  ]
  const delivery = buildDelivery(extra)
  assert.equal(delivery.publish.counts.images, 2)
  assert.equal(delivery.images[0].role, 'cover')
  assert.equal(delivery.images[1].role, 'page')
})

test('warns when project still uses old non-XHS output size', () => {
  const base = draft()
  base.generationConfig = {
    styleNote: '',
    useReference: false,
    coverUseReference: true,
    size: '1024x1536',
    signature: '',
  }
  const delivery = buildDelivery(base)
  assert.ok(delivery.publish.warnings.some((item) => item.includes('不是小红书 3:4')))
})

test('extra cover has no source image and appears in delivery, markdown and JSON', () => {
  const base = draft()
  const extra = {
    ...base,
    imagePlan: [
      {
        index: 0,
        role: 'cover',
        sourceIndex: null,
        sourceUrl: '',
        illustration: '新封面',
        textLines: ['标题'],
        imageId: 'img-cover',
        status: 'sample',
      },
      {
        index: 1,
        role: 'page',
        sourceIndex: 0,
        sourceUrl: 'https://example.com/1.webp',
        illustration: '',
        textLines: [],
        imageId: 'img-page-1',
        status: 'done',
      },
      {
        index: 2,
        role: 'page',
        sourceIndex: 1,
        sourceUrl: 'https://example.com/2.webp',
        illustration: '',
        textLines: [],
        imageId: null,
        status: 'idle',
      },
    ],
  }
  const delivery = buildDelivery(extra)
  assert.equal(delivery.images.length, 3)
  assert.equal(delivery.images[0].role, 'cover')
  assert.equal(delivery.images[0].sourceUrl, '')
  assert.equal(delivery.images[0].label, '封面')
  assert.equal(delivery.images[0].generated, 'generated-1.png')
  assert.equal(delivery.images[1].label, '第 1 张')
  assert.equal(delivery.images[1].sourceUrl, 'https://example.com/1.webp')
  assert.equal(delivery.images[1].generated, 'generated-2.png')
  assert.equal(delivery.images[2].generated, null)
  const markdown = buildMarkdownFromDelivery(delivery)
  assert.match(markdown, /- 封面：generated-1\.png/)
  assert.match(markdown, /- 第 1 张：generated-2\.png/)
  assert.match(markdown, /- 第 2 张：未生成/)
  const parsed = JSON.parse(buildJsonFromDelivery(delivery))
  assert.equal(parsed.images.length, 3)
  assert.equal(parsed.images[0].role, 'cover')
  assert.equal(parsed.images[0].sourceIndex, null)
  assert.equal(parsed.images[1].sourceIndex, 0)
})

test('generatedIndexes overrides plan status for export parity', () => {
  const delivery = buildDelivery(draft(), 'zh', { generatedIndexes: new Set([1]) })
  assert.equal(delivery.images[0].generated, null)
  assert.equal(delivery.images[1].generated, 'generated-2.png')

  const parsed = JSON.parse(buildJson(draft(), 'zh', { generatedIndexes: new Set([1]) }))
  assert.equal(parsed.images[0].generated, null)
  assert.equal(parsed.images[1].generated, 'generated-2.png')
})

test('markdown includes title, paragraphs, tags, images and summary', () => {
  const markdown = buildMarkdown(draft())
  assert.ok(markdown.includes('# 一代人有一代人的笑点'))
  assert.ok(markdown.includes('第一段正文'))
  assert.ok(!markdown.includes('未选中的段落'))
  assert.ok(markdown.includes('标签：谐音梗'))
  assert.ok(markdown.includes('## 摘要'))
  assert.ok(markdown.includes('## 观察'))
  assert.ok(markdown.includes('generated-1.png'))
  assert.ok(!markdown.includes('source-1.png'))
})

test('moves source title tags into tags and publish body without duplication', () => {
  const d = draft()
  d.source = {
    ...d.source,
    title: '第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物',
    caption: '正文第一段 #科普。\n正文第二段',
    tags: ['#冷知识', '冷知识科普'],
  }
  d.noteContent = null
  d.coverBrief = null
  const delivery = buildDelivery(d)
  assert.equal(delivery.title, '第4集 | 500个生活冷知识第四集。')
  assert.equal(delivery.publish.title, '第4集 | 500个生活冷知识第四集。')
  assert.ok(!delivery.title.includes('#'))
  assert.ok(!delivery.paragraphs.some((line) => line.includes('#')))
  assert.deepEqual(delivery.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
  assert.equal(delivery.images.length, 2)
  const bodyOccurrences = delivery.publish.bodyWithTags.match(/#冷知识 #冷知识科普 #科普 #图解万物/g) ?? []
  assert.equal(bodyOccurrences.length, 1)
  const markdown = buildMarkdownFromDelivery(delivery)
  assert.equal(markdown.split('\n')[0], '# 第4集 | 500个生活冷知识第四集。')
  assert.ok(!markdown.split('\n')[0].includes('#冷知识'))
  const json = JSON.parse(buildJsonFromDelivery(delivery))
  assert.equal(json.title, '第4集 | 500个生活冷知识第四集。')
  assert.deepEqual(json.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
  assert.equal(json.publish.bodyWithTags, delivery.publish.bodyWithTags)
})

test('json delivery has stable shape without joke fields', () => {
  const parsed = JSON.parse(buildJson(draft()))
  assert.equal(parsed.title, '一代人有一代人的笑点')
  assert.deepEqual(parsed.paragraphs, ['第一段正文'])
  assert.equal(parsed.images.length, 2)
  assert.equal('jokePairs' in parsed, false)
})

test('english delivery and markdown use the translation', () => {
  const base = draft()
  const translated = {
    ...base,
    translation: {
      title: 'A generation, a punchline',
      paragraphs: [{ id: 's1', text: 'First paragraph' }],
      tags: ['pun'],
      summary: 'A note about homophone jokes.',
      insights: ['The images are the riddle'],
      imageLines: { 0: ['line'] },
      imageIllustrations: { 0: 'English illustration' },
    },
    enImagePlan: [
      {
        index: 0,
        sourceUrl: 'https://example.com/1.webp',
        illustration: '',
        textLines: ['line'],
        imageId: 'img-en-1',
        status: 'done',
      },
    ],
  }
  const delivery = buildDelivery(translated, 'en')
  assert.equal(delivery.title, 'A generation, a punchline')
  assert.deepEqual(delivery.paragraphs, ['First paragraph'])
  assert.deepEqual(delivery.tags, ['pun'])
  assert.equal(delivery.summary, 'A note about homophone jokes.')
  assert.equal(delivery.images[0]?.generated, 'generated-en-1.png')

  const markdown = buildMarkdown(translated, 'en')
  assert.ok(markdown.includes('# A generation, a punchline'))
  assert.ok(!markdown.includes('- Author: 豚个自在'))
  assert.ok(markdown.includes('- URL: https://xhslink.com/o/1'))
  assert.ok(markdown.includes(`- Published: ${formatDateTime('2026-10-14T13:19:18.000Z')}`))
  assert.ok(markdown.includes('Tags: pun'))
  assert.ok(markdown.includes('## Content'))
  assert.ok(markdown.includes('## Summary'))
  assert.ok(markdown.includes('## Insights'))
  assert.ok(markdown.includes('The images are the riddle'))
  assert.ok(markdown.includes('generated-en-1.png'))
})

test('delivery keeps cover lines and renders them in markdown', () => {
  const base = draft()
  const withCover = {
    ...base,
    coverBrief: {
      titles: ['50个反常识冷知识', '备选二', '备选三'],
      coverLine: '50个反常识冷知识',
      coverLines: [
        { role: 'title', text: '50个反常识冷知识', fromSource: false },
        { role: 'series', text: '500个生活冷知识', fromSource: true },
        { role: 'badge', text: '第一集', fromSource: true },
      ],
      coverVisual: '章鱼、键盘、熊猫、橘子',
      hook: '',
      caption: [],
      cta: '',
      tags: ['冷知识'],
      selectedTitle: 0,
    },
  }
  const delivery = buildDelivery(withCover, 'zh')
  assert.equal(delivery.title, '50个反常识冷知识')
  assert.deepEqual(delivery.coverLines, ['50个反常识冷知识', '500个生活冷知识', '第一集'])

  const markdown = buildMarkdown(withCover, 'zh')
  assert.ok(markdown.includes('## 封面文案'))
  assert.ok(markdown.includes('500个生活冷知识'))
  assert.ok(markdown.includes('第一集'))
})

test('基于已计算 delivery 的 Markdown/JSON 与旧入口输出一致', () => {
  const source = draft()
  const delivery = buildDelivery(source, 'zh')
  assert.equal(buildMarkdownFromDelivery(delivery, 'zh'), buildMarkdown(source, 'zh'))
  assert.equal(buildJsonFromDelivery(delivery), buildJson(source, 'zh'))
})

test('delivery title uses the selected cover candidate', () => {
  const base = draft()
  const withCover = {
    ...base,
    coverBrief: {
      titles: ['候选标题一', '候选标题二'],
      coverLine: '候选标题一',
      coverLines: [
        { role: 'title', text: '候选标题二', fromSource: false },
        { role: 'series', text: '500个生活冷知识', fromSource: true },
      ],
      coverVisual: '主体',
      hook: '',
      caption: ['正文第一段'],
      cta: '',
      tags: ['冷知识'],
      selectedTitle: 1,
    },
  }
  const delivery = buildDelivery(withCover)
  assert.equal(delivery.title, '候选标题二')
  assert.equal(delivery.title, delivery.coverLines[0])
})

test('delivery falls back to the original title when no cover title is selected', () => {
  const base = draft()
  const delivery = buildDelivery({
    ...base,
    coverBrief: {
      titles: ['候选标题一', '候选标题二'],
      coverLine: '候选标题一',
      coverLines: [{ role: 'title', text: '一代人有一代人的笑点', fromSource: false }],
      coverVisual: '主体',
      hook: '',
      caption: ['正文第一段'],
      cta: '',
      tags: ['冷知识'],
      selectedTitle: null,
    },
  })
  assert.equal(delivery.title, '一代人有一代人的笑点')
})
