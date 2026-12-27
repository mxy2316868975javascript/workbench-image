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
  assert.equal(brief.selectedTitle, 0)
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

test('旧封面缺少 includeIssue 时默认不显示期数且保留 badge 备份', () => {
  const coverBrief = {
    titles: ['标题'],
    coverLine: '标题',
    coverLines: [
      { role: 'title', text: '标题', fromSource: false },
      { role: 'badge', text: '第一集', fromSource: true },
    ],
    coverVisual: '画面',
    hook: '开头',
    caption: ['正文'],
    cta: '结尾',
    tags: ['冷知识'],
    selectedTitle: null,
  }
  const legacy = sanitizeLinkProject({
    id: 'p-issue',
    schemaVersion: 3,
    draft: { id: 'p-issue', coverBrief },
  })
  assert.ok(legacy)
  assert.equal(legacy.draft.coverBrief?.includeIssue, false)
  assert.deepEqual(
    legacy.draft.coverBrief?.coverLines.map((line) => `${line.role}:${line.text}`),
    ['title:标题', 'badge:第一集'],
  )

  const enabled = sanitizeLinkProject({
    id: 'p-issue',
    schemaVersion: 3,
    draft: { id: 'p-issue', coverBrief: { ...coverBrief, includeIssue: true } },
  })
  assert.ok(enabled)
  assert.equal(enabled.draft.coverBrief?.includeIssue, true)
  assert.deepEqual(
    enabled.draft.coverBrief?.coverLines.map((line) => `${line.role}:${line.text}`),
    ['title:标题', 'badge:第一集'],
  )
})

test('清洗并保留新计划字段、封面版式与每格来源', () => {
  const record = sanitizeLinkProject({
    id: 'p7',
    schemaVersion: 3,
    draft: {
      id: 'p7',
      planVersion: 2,
      coverLayout: 'two-panel',
      imagePlan: [
        {
          index: 0,
          role: 'cover',
          sourceIndex: 0,
          status: 'idle',
          structure: {
            layout: '封面上下双格',
            panelCount: 2,
            panels: [
              { position: '上格', content: '封面文字区', textLineIndexes: [0] },
              { position: '下格', content: '主视觉', textLineIndexes: [] },
            ],
            textPlacement: '上文字下画面',
          },
        },
        {
          index: 1,
          role: 'page',
          sourceIndex: 0,
          status: 'done',
          illustration: '卡片',
          textLines: ['上格事实', '下格事实'],
          structure: {
            layout: '上下双格',
            panelCount: 2,
            panels: [
              {
                position: '上格',
                content: '上格画面',
                textLineIndexes: [0],
                source: { imageIndexes: [0], segmentIds: ['seg-1'], factId: 'fact-1' },
              },
              {
                position: '下格',
                content: '下格画面',
                textLineIndexes: [1],
                source: { imageIndexes: [1], segmentIds: ['seg-2'], factId: 'fact-2' },
              },
            ],
            textPlacement: '先上后下',
          },
        },
      ],
    },
  })
  assert.ok(record)
  assert.equal(record.schemaVersion, 3)
  assert.equal(record.draft.planVersion, 2)
  assert.equal(record.draft.coverLayout, 'two-panel')
  assert.equal(record.draft.imagePlan[0]?.structure?.panelCount, 2)
  assert.deepEqual(record.draft.imagePlan[1]?.structure?.panels[0]?.source, {
    imageIndexes: [0],
    segmentIds: ['seg-1'],
    factId: 'fact-1',
  })
  assert.deepEqual(record.draft.imagePlan[1]?.structure?.panels[1]?.source, {
    imageIndexes: [1],
    segmentIds: ['seg-2'],
    factId: 'fact-2',
  })
})

test('清洗并保留金句卡单格整页、双格和 planVersion 4', () => {
  const record = sanitizeLinkProject({
    id: 'p8',
    schemaVersion: 3,
    draft: {
      id: 'p8',
      planVersion: 4,
      imagePlan: [
        {
          index: 1,
          role: 'page',
          sourceIndex: 0,
          illustration: '整页大场景',
          textLines: ['自给自足的光', '永远都不会暗'],
          structure: {
            layout: '金句整页',
            panelCount: 1,
            panels: [
              {
                position: '整页',
                content: '整页大场景',
                textLineIndexes: [0, 1],
                source: { imageIndexes: [0], segmentIds: ['seg-1'], factId: 'fact-1' },
              },
            ],
            textPlacement: '整页顶部大标题区，下方完整插画区',
          },
        },
        {
          index: 2,
          role: 'page',
          sourceIndex: 1,
          illustration: '上格；下格',
          textLines: ['情绪很贵', '要接触让你愉快的人'],
          structure: {
            layout: '金句上下双格',
            panelCount: 2,
            panels: [
              { position: '上格', content: '上格', textLineIndexes: [0] },
              { position: '下格', content: '下格', textLineIndexes: [1] },
            ],
            textPlacement: '先上后下',
          },
        },
      ],
    },
  })
  assert.ok(record)
  assert.equal(record.draft.planVersion, 4)
  assert.equal(record.draft.imagePlan[0]?.structure?.layout, '金句整页')
  assert.equal(record.draft.imagePlan[0]?.structure?.panels[0]?.position, '整页')
  assert.deepEqual(record.draft.imagePlan[0]?.structure?.panels[0]?.textLineIndexes, [0, 1])
  assert.equal(record.draft.imagePlan[1]?.structure?.layout, '金句上下双格')
  assert.equal(record.draft.imagePlan[1]?.structure?.panelCount, 2)
})

test('封面建议缺少 selectedTitle 时默认不选标题', () => {
  const record = sanitizeLinkProject({
    id: 'p9',
    schemaVersion: 3,
    draft: {
      id: 'p9',
      coverBrief: {
        titles: ['候选一', '候选二'],
        coverLine: '候选一',
        coverLines: [{ role: 'title', text: '候选一', fromSource: false }],
      },
    },
  })
  assert.ok(record)
  assert.equal(record.draft.coverBrief?.selectedTitle, null)
})

test('旧英文模块字段在读库清洗时被彻底丢弃', () => {
  const record = sanitizeLinkProject({
    id: 'p10',
    schemaVersion: 3,
    draft: {
      id: 'p10',
      planVersion: 4,
      imagePlan: [],
      enImagePlan: [{ index: 0, role: 'cover', textLines: ['line'] }],
      translation: { title: 'English title', paragraphs: [] },
      translationVersion: 'v1',
      enSampleVersion: 'e1',
      confirmedEnSampleVersion: 'e1',
      enSampleCheck: { matched: true, missing: [], extra: [], mismatched: [] },
      enPreviewedAt: '2026-12-09T10:00:00.000Z',
    },
  })
  assert.ok(record)
  for (const key of [
    'enImagePlan',
    'translation',
    'translationVersion',
    'enSampleVersion',
    'confirmedEnSampleVersion',
    'enSampleCheck',
    'enPreviewedAt',
  ]) {
    assert.equal(key in record.draft, false)
  }
})

test('封面标题带集数前缀时读库清洗仍保留标题行', () => {
  const record = sanitizeLinkProject({
    id: 'p11',
    schemaVersion: 3,
    draft: {
      id: 'p11',
      planVersion: 4,
      coverBrief: {
        titles: ['备选标题'],
        coverLine: '第4集 | 500个生活冷知识第四集。',
        coverLines: [
          { role: 'title', text: '第4集 | 500个生活冷知识第四集。', fromSource: false },
          { role: 'subtitle', text: '500 Life Trivia · Volume IV', fromSource: true },
        ],
        coverVisual: '画面',
        hook: '开头',
        caption: ['正文'],
        cta: '结尾',
        tags: ['冷知识'],
        selectedTitle: null,
      },
      imagePlan: [
        {
          index: 0,
          role: 'cover',
          sourceIndex: null,
          sourceUrl: '',
          illustration: '封面画面',
          textLines: ['第4集 | 500个生活冷知识第四集。', '500 Life Trivia · Volume IV'],
          structure: {
            layout: '封面金句整页',
            panelCount: 1,
            panels: [{ position: '整页', content: '封面画面', textLineIndexes: [0, 1] }],
            textPlacement: '整页顶部大标题区',
          },
          deliverySelected: true,
          imageId: null,
          status: 'sample',
        },
      ],
    },
  })
  assert.ok(record)
  assert.equal(record.draft.coverBrief?.coverLines[0]?.role, 'title')
  assert.equal(record.draft.coverBrief?.coverLines[0]?.text, '第4集 | 500个生活冷知识第四集。')
  assert.deepEqual(record.draft.imagePlan[0]?.textLines, ['第4集 | 500个生活冷知识第四集。'])
  assert.deepEqual(record.draft.imagePlan[0]?.structure?.panels[0]?.textLineIndexes, [0])
})

test('旧封面把平台原标题放首行时读库迁移为原封面标题并重置封面样图', () => {
  const record = sanitizeLinkProject({
    id: 'p12',
    schemaVersion: 3,
    draft: {
      id: 'p12',
      planVersion: 4,
      source: {
        platform: 'douyin',
        url: 'https://v.douyin.com/demo/',
        title: '第4集 | 500个生活冷知识第四集。',
        author: '图解万物',
        imageUrls: [],
      },
      coverSource: {
        lines: ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV'],
        illustration: '画面',
      },
      coverBrief: {
        titles: ['备选标题'],
        coverLine: '第4集 | 500个生活冷知识第四集。',
        coverLines: [
          { role: 'title', text: '第4集 | 500个生活冷知识第四集。', fromSource: false },
          { role: 'subtitle', text: '500 Life Trivia · Volume IV', fromSource: true },
          { role: 'badge', text: '本期50条', fromSource: false },
        ],
        coverVisual: '画面',
        hook: '开头',
        caption: ['正文'],
        cta: '结尾',
        tags: ['冷知识'],
        selectedTitle: null,
      },
      coverVersion: 'c-old',
      confirmedCoverVersion: 'c-old',
      imagePlan: [
        {
          index: 0,
          role: 'cover',
          sourceIndex: 0,
          sourceUrl: '',
          illustration: '画面',
          textLines: ['第4集 | 500个生活冷知识第四集。', '500 Life Trivia · Volume IV', '本期50条'],
          structure: {
            layout: '封面金句整页',
            panelCount: 1,
            panels: [{ position: '整页', content: '画面', textLineIndexes: [0, 1, 2] }],
            textPlacement: '整页顶部大标题区',
          },
          deliverySelected: true,
          imageId: 'old-sample',
          status: 'sample',
        },
      ],
      sampleVersion: 'v-old',
      confirmedSampleVersion: 'v-old',
      sampleCheck: { matched: true, missing: [], extra: [], mismatched: [] },
      previewedAt: '2026-12-09T10:00:00.000Z',
    },
  })
  assert.ok(record)
  assert.deepEqual(
    record.draft.coverBrief?.coverLines.map((line) => line.text),
    ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV'],
  )
  assert.ok(!record.draft.coverBrief?.coverLines.some((line) => line.role === 'subtitle'))
  assert.ok(!record.draft.coverBrief?.coverLines.some((line) => /本期/.test(line.text)))
  assert.equal(record.draft.confirmedCoverVersion, '')
  assert.notEqual(record.draft.coverVersion, 'c-old')
  assert.deepEqual(record.draft.imagePlan[0]?.textLines, ['500个生活冷知识(第四集)'])
  assert.deepEqual(record.draft.imagePlan[0]?.structure?.panels[0]?.textLineIndexes, [0])
  assert.equal(record.draft.imagePlan[0]?.status, 'idle')
  assert.equal(record.draft.imagePlan[0]?.imageId, null)
  assert.ok(record.draft.warnings.includes('已移除封面「本期 N 条」文案，请重新确认封面并生成样图'))
  assert.equal(record.draft.sampleVersion, '')
  assert.equal(record.draft.confirmedSampleVersion, '')
  assert.equal(record.draft.previewedAt, '')
})

test('封面提示词版本升级时只重置封面样图并保留内容卡', () => {
  const record = sanitizeLinkProject({
    id: 'p13',
    schemaVersion: 3,
    draft: {
      id: 'p13',
      planVersion: 4,
      source: {
        platform: 'douyin',
        url: 'https://v.douyin.com/demo/',
        title: '第4集 | 500个生活冷知识第四集。',
        author: '图解万物',
        imageUrls: [],
      },
      coverBrief: {
        titles: ['备选标题'],
        coverLine: '500个生活冷知识(第四集)',
        coverLines: [
          { role: 'title', text: '500个生活冷知识(第四集)', fromSource: false },
          { role: 'subtitle', text: '500 Life Trivia · Volume IV', fromSource: true },
          { role: 'badge', text: '本期50条', fromSource: false },
        ],
        coverVisual: '画面',
        hook: '开头',
        caption: ['正文'],
        cta: '结尾',
        tags: ['冷知识'],
        selectedTitle: null,
      },
      coverVersion: 'c1',
      confirmedCoverVersion: 'c1',
      imagePlan: [
        {
          index: 0,
          role: 'cover',
          sourceIndex: 0,
          sourceUrl: '',
          illustration: '封面画面',
          textLines: ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV', '本期50条'],
          structure: {
            layout: '封面金句整页',
            panelCount: 1,
            panels: [{ position: '整页', content: '封面画面', textLineIndexes: [0, 1, 2] }],
            textPlacement: '整页顶部大标题区',
          },
          deliverySelected: true,
          imageId: 'old-cover',
          status: 'sample',
        },
        {
          index: 1,
          role: 'page',
          sourceIndex: 1,
          sourceUrl: '',
          illustration: '内容画面',
          textLines: ['内容标题'],
          deliverySelected: true,
          imageId: 'page-image-1',
          status: 'done',
        },
      ],
      sampleVersion: 'v-old',
      confirmedSampleVersion: 'v-old',
      sampleCheck: { matched: true, missing: [], extra: [], mismatched: [] },
      previewedAt: '2026-12-09T10:00:00.000Z',
    },
  })
  assert.ok(record)
  assert.equal(record.draft.coverPromptRevision, 'cover-title-v5')
  assert.equal(record.draft.imagePlan[0]?.status, 'idle')
  assert.equal(record.draft.imagePlan[0]?.imageId, null)
  assert.deepEqual(record.draft.imagePlan[0]?.textLines, ['500个生活冷知识(第四集)'])
  assert.deepEqual(record.draft.imagePlan[0]?.structure?.panels[0]?.textLineIndexes, [0])
  assert.ok(!record.draft.coverBrief?.coverLines.some((line) => /本期/.test(line.text)))
  assert.equal(record.draft.imagePlan[1]?.status, 'done')
  assert.equal(record.draft.imagePlan[1]?.imageId, 'page-image-1')
  assert.equal(record.draft.sampleVersion, '')
  assert.equal(record.draft.confirmedSampleVersion, '')
  assert.equal(record.draft.sampleCheck, null)
  assert.equal(record.draft.previewedAt, '')
  assert.ok(record.draft.warnings.includes('封面提示词已更新，请重新生成样图'))
  assert.ok(record.draft.warnings.includes('已移除封面「本期 N 条」文案，请重新确认封面并生成样图'))
  assert.notEqual(record.draft.coverVersion, 'c1')
  assert.equal(record.draft.confirmedCoverVersion, '')
})

test('旧封面包含副标题或附加行时清洗后清空封面确认状态', () => {
  const record = sanitizeLinkProject({
    id: 'p45',
    schemaVersion: 3,
    draft: {
      id: 'p45',
      planVersion: 4,
      coverPromptRevision: 'cover-title-v5',
      coverBrief: {
        titles: ['新标题'],
        coverLine: '新标题',
        coverLines: [
          { role: 'title', text: '新标题', fromSource: false },
          { role: 'subtitle', text: '旧副标题', fromSource: true },
        ],
        coverVisual: '画面',
        hook: '开头',
        caption: ['正文'],
        cta: '',
        tags: ['冷知识'],
        selectedTitle: null,
      },
      coverVersion: 'c-old',
      confirmedCoverVersion: 'c-old',
      imagePlan: [
        {
          index: 0,
          role: 'cover',
          sourceIndex: 0,
          sourceUrl: '',
          illustration: '封面画面',
          textLines: ['新标题', '旧副标题'],
          imageId: 'old-cover',
          status: 'sample',
        },
      ],
    },
  })
  assert.ok(record)
  assert.notEqual(record.draft.coverVersion, 'c-old')
  assert.equal(record.draft.confirmedCoverVersion, '')
  assert.deepEqual(record.draft.imagePlan[0]?.textLines, ['新标题'])
  assert.ok(record.draft.warnings.some((warning) => warning.includes('已移除封面副标题或附加文字行')))
  assert.ok(!record.draft.warnings.includes('封面提示词已更新，请重新生成样图'))
})
test('清洗保留内容卡版式并在非法值时回退跟随解析', () => {
  const base = { id: 'p9', schemaVersion: 3, draft: { id: 'p9', planVersion: 4 } }
  const doubleRecord = sanitizeLinkProject({ ...base, draft: { ...base.draft, contentLayout: 'double' } })
  assert.equal(doubleRecord?.draft.contentLayout, 'double')

  const singleRecord = sanitizeLinkProject({ ...base, draft: { ...base.draft, contentLayout: 'single' } })
  assert.equal(singleRecord?.draft.contentLayout, 'single')

  const invalidRecord = sanitizeLinkProject({ ...base, draft: { ...base.draft, contentLayout: 'bogus' } })
  assert.equal(invalidRecord?.draft.contentLayout, 'follow')

  const defaultRecord = sanitizeLinkProject(base)
  assert.equal(defaultRecord?.draft.contentLayout, 'follow')
})

test('读库保留失败原因与已停止标记，并把生成中恢复为可继续的待生成', () => {
  const record = sanitizeLinkProject({
    id: 'p14',
    schemaVersion: 3,
    draft: {
      id: 'p14',
      planVersion: 4,
      imagePlan: [
        {
          index: 1,
          role: 'page',
          sourceIndex: 0,
          illustration: '画面',
          textLines: ['标题'],
          imageId: null,
          status: 'error',
          error: '接口超时',
        },
        {
          index: 2,
          role: 'page',
          sourceIndex: 1,
          illustration: '画面',
          textLines: ['标题'],
          imageId: null,
          status: 'idle',
          stopped: true,
        },
        {
          index: 3,
          role: 'page',
          sourceIndex: 2,
          illustration: '画面',
          textLines: ['标题'],
          imageId: 'half',
          status: 'generating',
          error: '旧的失败',
        },
      ],
    },
  })
  assert.ok(record)
  assert.equal(record.draft.imagePlan[0]?.status, 'error')
  assert.equal(record.draft.imagePlan[0]?.error, '接口超时')
  assert.equal(record.draft.imagePlan[1]?.stopped, true)
  assert.equal(record.draft.imagePlan[2]?.status, 'idle')
  assert.equal(record.draft.imagePlan[2]?.error, undefined)
})

test('读库时自动把超过 17 张的已选内容卡片裁回上限', () => {
  const imagePlan = Array.from({ length: 19 }, (_, index) => ({
    index: index + 1,
    role: 'page',
    sourceIndex: index,
    illustration: '画面',
    textLines: ['标题'],
    imageId: null,
    status: 'idle',
    deliverySelected: true,
  }))
  const record = sanitizeLinkProject({
    id: 'p15',
    schemaVersion: 3,
    draft: { id: 'p15', planVersion: 4, imagePlan },
  })
  assert.ok(record)
  const selected = record.draft.imagePlan.filter((plan) => plan.deliverySelected !== false)
  assert.equal(selected.length, 17)
  assert.ok(record.draft.warnings.some((warning) => warning.includes('17')))
})

test('旧草稿补默认角色替换配置并清洗非法字段', () => {
  const legacy = sanitizeLinkProject({ id: 'p-r1', draft: { id: 'p-r1' } })
  assert.ok(legacy)
  assert.deepEqual(legacy.draft.roleReplace, {
    enabled: false,
    characterId: null,
    referenceImageIds: [],
    prompt: '',
  })
  assert.equal(legacy.draft.roleReplaceVersion, '')

  const cleaned = sanitizeLinkProject({
    id: 'p-r2',
    draft: {
      id: 'p-r2',
      roleReplace: {
        enabled: true,
        characterId: '  char-1  ',
        referenceImageIds: ['a', 'a', 'b', 'c', 'd'],
        prompt: 'x'.repeat(5_000),
      },
      roleReplaceVersion: 'rr1-x',
    },
  })
  assert.ok(cleaned)
  assert.equal(cleaned.draft.roleReplace.enabled, true)
  assert.equal(cleaned.draft.roleReplace.characterId, 'char-1')
  assert.deepEqual(cleaned.draft.roleReplace.referenceImageIds, ['a', 'b', 'c'])
  assert.equal(cleaned.draft.roleReplace.prompt.length, 4_000)
  assert.equal(cleaned.draft.roleReplaceVersion, 'rr1-x')
})

test('旧草稿补默认交付配置，开启收尾图时内容卡片上限收紧到 16 张', () => {
  const legacy = sanitizeLinkProject({ id: 'p-o1', draft: { id: 'p-o1' } })
  assert.ok(legacy)
  assert.deepEqual(legacy.draft.deliveryConfig, { appendOutro: false })

  const imagePlan = Array.from({ length: 17 }, (_, index) => ({
    index: index + 1,
    role: 'page',
    sourceIndex: index,
    illustration: '画面',
    textLines: ['标题'],
    imageId: null,
    status: 'idle',
    deliverySelected: true,
  }))
  const withOutro = sanitizeLinkProject({
    id: 'p-o2',
    draft: {
      id: 'p-o2',
      planVersion: 4,
      imagePlan,
      deliveryConfig: { appendOutro: true },
    },
  })
  assert.ok(withOutro)
  assert.equal(withOutro.draft.deliveryConfig.appendOutro, true)
  const selected = withOutro.draft.imagePlan.filter((plan) => plan.deliverySelected !== false)
  assert.equal(selected.length, 16)
  assert.ok(withOutro.draft.warnings.some((warning) => warning.includes('16')))
})

test('旧草稿生成配置补 coverHook 默认值并清洗非法开关', () => {
  const legacy = sanitizeLinkProject({ id: 'p-h1', draft: { id: 'p-h1' } })
  assert.ok(legacy)
  assert.equal(legacy.draft.generationConfig.coverHook, false)

  const hooked = sanitizeLinkProject({
    id: 'p-h2',
    draft: { id: 'p-h2', generationConfig: { coverHook: true } },
  })
  assert.equal(hooked?.draft.generationConfig.coverHook, true)

  const invalid = sanitizeLinkProject({
    id: 'p-h3',
    draft: { id: 'p-h3', generationConfig: { coverHook: 'true' } },
  })
  assert.equal(invalid?.draft.generationConfig.coverHook, false)
})
