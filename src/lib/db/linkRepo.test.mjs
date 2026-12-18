import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeLinkProject } from './linkRepo.ts'

test('旧草稿加载时忽略已删除字段，保留当前需要的结构', () => {
  const record = sanitizeLinkProject({
    id: 'p1',
    draft: {
      id: 'p1',
      coverSource: { lines: [], illustration: '', ocrVersion: '1', ocrSourceUrl: 'https://example.com/cover.jpg' },
      noteContent: {
        caption: { raw: '旧说明', cleaned: '旧说明', isEmpty: false },
        images: [],
        segments: [
          {
            id: 's1',
            text: '段落',
            originalText: '段落',
            source: 'ocr',
            imageIds: ['old-image'],
            kind: 'paragraph',
            selected: true,
          },
        ],
        characters: [],
        source: {
          url: 'https://example.com/note',
          title: '旧标题',
          author: '',
          tags: [],
          imageCount: 0,
          noteType: 'image',
        },
        style: { style: '旧画风', palette: '', props: [], atmosphere: '' },
        structure: {
          contentType: 'other',
          sections: [{ id: 'section-1', title: '章节', segmentIds: ['s1'], imageIds: ['old-image'] }],
          keyPoints: [],
          quotes: [],
          cta: '',
          delivery: { recommended: 'verbatim', estimatedPages: 1 },
        },
        quality: { chars: 2, sentences: 1, ocrCoverage: 0, warnings: [], usable: true },
      },
    },
  })

  assert.ok(record)
  assert.equal(record.draft.coverSource?.ocrSourceUrl, undefined)
  const content = record.draft.noteContent
  assert.ok(content)
  assert.equal('source' in content, false)
  assert.equal('style' in content, false)
  assert.equal('raw' in content.caption, false)
  assert.equal('isEmpty' in content.caption, false)
  assert.equal(content.caption.cleaned, '旧说明')
  assert.equal('originalText' in content.segments[0], false)
  assert.equal('imageIds' in content.segments[0], false)
  assert.equal(content.segments[0].text, '段落')
  assert.deepEqual(content.structure.sections[0].imageIds, ['old-image'])
})

test('清洗并保留封面判定、计划角色和接口来源', () => {
  const record = sanitizeLinkProject({
    id: 'p2',
    schemaVersion: 2,
    draft: {
      id: 'p2',
      coverDetection: {
        mode: 'extra-cover',
        source: 'manual',
        reason: '首图是内容页',
        confidence: 2,
        contentVersion: 'v1',
      },
      imagePlan: [
        { index: 0, role: 'cover', sourceIndex: null, sourceUrl: '', status: 'generating' },
        { index: 1, role: 'page', sourceIndex: 0, sourceUrl: 'https://img/0.jpg', status: 'done' },
      ],
    },
  })
  assert.ok(record)
  assert.equal(record.schemaVersion, 2)
  assert.deepEqual(record.draft.coverDetection, {
    mode: 'extra-cover',
    source: 'manual',
    reason: '首图是内容页',
    confidence: 1,
    contentVersion: 'v1',
  })
  assert.deepEqual(
    record.draft.imagePlan.map((plan) => [plan.index, plan.role, plan.sourceIndex, plan.status]),
    [
      [0, 'cover', null, 'idle'],
      [1, 'page', 0, 'done'],
    ],
  )
})

test('旧计划缺少角色字段时按首张封面补齐角色与原图下标', () => {
  const record = sanitizeLinkProject({
    id: 'p3',
    draft: {
      id: 'p3',
      imagePlan: [
        { index: 0, status: 'sample' },
        { index: 1, status: 'idle' },
      ],
    },
  })
  assert.ok(record)
  assert.equal(record.draft.generationConfig.size, '1080x1440')
  assert.deepEqual(
    record.draft.imagePlan.map((plan) => [plan.index, plan.role, plan.sourceIndex]),
    [
      [0, 'cover', 0],
      [1, 'page', 1],
    ],
  )
})

test('旧默认 1024x1536 尺寸迁移到小红书 3:4，并清空旧样图状态', () => {
  const migrated = sanitizeLinkProject({
    id: 'p4',
    draft: {
      id: 'p4',
      generationConfig: { size: '1024x1536' },
      sampleVersion: 'old-v1',
      confirmedSampleVersion: 'old-v1',
      imagePlan: [{ index: 0, role: 'cover', sourceIndex: 0, status: 'sample', imageId: 'old-img' }],
    },
  })
  assert.equal(migrated?.draft.generationConfig.size, '1080x1440')
  assert.equal(migrated?.draft.sampleVersion, '')
  assert.equal(migrated?.draft.confirmedSampleVersion, '')
  assert.equal(migrated?.draft.imagePlan[0].status, 'idle')
  assert.equal(migrated?.draft.imagePlan[0].imageId, null)
  assert.ok(migrated?.draft.warnings.some((item) => item.includes('小红书 3:4')))
  const custom = sanitizeLinkProject({
    id: 'p5',
    draft: { id: 'p5', generationConfig: { size: '1536x1024' } },
  })
  assert.equal(custom?.draft.generationConfig.size, '1536x1024')
})

test('旧草稿的标题与正文话题会清洗并合并进标签', () => {
  const record = sanitizeLinkProject({
    id: 'p6',
    schemaVersion: 2,
    draft: {
      id: 'p6',
      source: {
        platform: 'xhs',
        url: 'https://xhslink.com/o/1',
        resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
        contentId: '1',
        title: '第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物',
        author: '作者',
        authorId: '',
        publishedAt: '',
        stats: { likes: null, collects: null, comments: null, shares: null },
        tags: ['#冷知识', '冷知识科普'],
        caption: '正文第一段 #科普\n第二段',
        imageUrls: ['https://img/1.webp'],
        coverUrl: '',
        videoUrl: '',
      },
      coverBrief: {
        titles: ['第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物'],
        coverLine: '标题 #科普',
        coverLines: [
          { role: 'title', text: '标题 #科普', fromSource: false },
          { role: 'badge', text: '#冷知识', fromSource: false },
        ],
        coverVisual: '画面',
        hook: '开头 #冷知识',
        caption: ['正文 #科普', '第二段'],
        cta: '关注 #图解万物',
        tags: ['#冷知识', '冷知识科普'],
        selectedTitle: 0,
      },
    },
  })
  assert.ok(record)
  assert.equal(record.draft.source?.title, '第4集 | 500个生活冷知识第四集。')
  assert.equal(record.draft.source?.caption, '正文第一段\n第二段')
  assert.deepEqual(record.draft.source?.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
  const brief = record.draft.coverBrief
  assert.ok(brief)
  assert.deepEqual(brief.titles, ['第4集 | 500个生活冷知识第四集。'])
  assert.equal(brief.coverLine, '标题')
  assert.deepEqual(
    brief.coverLines.map((line) => line.text),
    ['标题'],
  )
  assert.equal(brief.hook, '开头')
  assert.deepEqual(brief.caption, ['正文', '第二段'])
  assert.equal(brief.cta, '关注')
  assert.deepEqual(brief.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
})
