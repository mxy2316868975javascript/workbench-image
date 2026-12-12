import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDelivery, buildEnglishMarkdown, buildJson, buildMarkdown } from './preview.ts'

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
        sourceUrl: 'https://example.com/1.webp',
        illustration: '',
        textLines: [],
        imageId: 'img-1',
        status: 'done',
      },
      {
        index: 1,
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
  assert.equal(delivery.images[0].generated, 'generated-1.png')
  assert.equal(delivery.images[1].generated, null)
})

test('markdown includes title, paragraphs, tags, images and summary', () => {
  const markdown = buildMarkdown(draft())
  assert.ok(markdown.includes('# 一代人有一代人的笑点'))
  assert.ok(markdown.includes('第一段正文'))
  assert.ok(!markdown.includes('未选中的段落'))
  assert.ok(markdown.includes('标签：谐音梗'))
  assert.ok(markdown.includes('## 摘要'))
  assert.ok(markdown.includes('## 观察'))
  assert.ok(markdown.includes('source-1.png'))
})

test('json delivery has stable shape without joke fields', () => {
  const parsed = JSON.parse(buildJson(draft()))
  assert.equal(parsed.title, '一代人有一代人的笑点')
  assert.deepEqual(parsed.paragraphs, ['第一段正文'])
  assert.equal(parsed.images.length, 2)
  assert.equal('jokePairs' in parsed, false)
})

test('english delivery and markdown appear when translation exists', () => {
  const base = draft()
  assert.equal(buildDelivery(base).english, null)
  assert.equal(buildEnglishMarkdown(base), '')

  const translated = {
    ...base,
    translation: {
      title: 'A generation, a punchline',
      paragraphs: [{ id: 's1', text: 'First paragraph' }],
      tags: ['pun'],
      summary: 'A note about homophone jokes.',
      insights: ['The images are the riddle'],
      imageLines: { 0: ['line'] },
    },
  }
  const delivery = buildDelivery(translated)
  assert.equal(delivery.english?.title, 'A generation, a punchline')
  assert.deepEqual(delivery.english?.paragraphs, ['First paragraph'])
  assert.deepEqual(delivery.english?.tags, ['pun'])

  const markdown = buildEnglishMarkdown(translated)
  assert.ok(markdown.includes('# A generation, a punchline'))
  assert.ok(markdown.includes('Tags: pun'))
  assert.ok(markdown.includes('## Content'))
  assert.ok(markdown.includes('## Summary'))
  assert.ok(markdown.includes('## Insights'))
  assert.ok(markdown.includes('The images are the riddle'))
})
