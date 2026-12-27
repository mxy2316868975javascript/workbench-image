import assert from 'node:assert/strict'
import test from 'node:test'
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
    previewedAt: '2026-12-09T10:00:00.000Z',
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  }
}

test('role replace delivery falls back to source copy when cover brief was cleared', () => {
  const base = draft()
  const { coverBrief: _removed, ...rest } = base
  const delivery = buildDelivery({
    ...rest,
    roleReplace: { enabled: true, characterId: 'char-1', referenceImageIds: ['ref-1'], prompt: '' },
  })
  assert.equal(delivery.title, '一代人有一代人的笑点')
  assert.deepEqual(delivery.tags, ['谐音梗'])
  assert.match(delivery.publish.bodyWithTags, /第一段正文/)
})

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
  const delivery = buildDelivery(draft(), {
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
  const delivery = buildDelivery(draft(), { generatedIndexes: new Set([1]) })
  assert.equal(delivery.images[0].generated, null)
  assert.equal(delivery.images[1].generated, 'generated-2.png')

  const parsed = JSON.parse(buildJson(draft(), { generatedIndexes: new Set([1]) }))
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
  const delivery = buildDelivery(withCover)
  assert.equal(delivery.title, '50个反常识冷知识')
  // 默认不显示期数：交付行过滤 badge，但 stored coverLines 仍保留。
  assert.deepEqual(delivery.coverLines, ['50个反常识冷知识', '500个生活冷知识'])

  const markdown = buildMarkdown(withCover)
  assert.ok(markdown.includes('## 封面文案'))
  assert.ok(markdown.includes('500个生活冷知识'))
  assert.ok(!markdown.includes('第一集'))
  assert.ok(withCover.coverBrief.coverLines.some((line) => line.role === 'badge'))

  const withIssue = {
    ...withCover,
    coverBrief: { ...withCover.coverBrief, includeIssue: true },
  }
  assert.deepEqual(buildDelivery(withIssue).coverLines, ['50个反常识冷知识', '500个生活冷知识', '第一集'])
  assert.ok(buildMarkdown(withIssue).includes('第一集'))
})

test('基于已计算 delivery 的 Markdown/JSON 与旧入口输出一致', () => {
  const source = draft()
  const delivery = buildDelivery(source)
  assert.equal(buildMarkdownFromDelivery(delivery), buildMarkdown(source))
  assert.equal(buildJsonFromDelivery(delivery), buildJson(source))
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

test('delivery exposes card panels, source indexes and card labels', () => {
  const base = draft()
  const withCards = {
    ...base,
    imagePlan: [
      base.imagePlan[0],
      {
        index: 1,
        role: 'page',
        sourceIndex: 0,
        sourceUrl: 'https://example.com/1.webp',
        illustration: '上格画面；下格画面',
        textLines: ['第一条事实', '第二条事实'],
        structure: {
          layout: '上下双格',
          panelCount: 2,
          panels: [
            {
              position: '上格',
              content: '上格画面',
              textLineIndexes: [0],
              source: { imageIndexes: [0], segmentIds: ['s1'], factId: 'fact-1' },
            },
            {
              position: '下格',
              content: '下格画面',
              textLineIndexes: [1],
              source: { imageIndexes: [1], segmentIds: ['s2'], factId: 'fact-2' },
            },
          ],
          textPlacement: '先上后下',
        },
        imageId: 'img-card-1',
        status: 'done',
      },
    ],
  }
  const delivery = buildDelivery(withCards)
  assert.equal(delivery.images.length, 2)
  assert.equal(delivery.images[1].label, '卡片 1（上下双格）')
  assert.equal(delivery.images[1].layout, '上下双格')
  assert.deepEqual(delivery.images[1].sourceIndexes, [0, 1])
  assert.deepEqual(delivery.images[1].panels, [
    {
      position: '上格',
      textLines: ['第一条事实'],
      illustration: '上格画面',
      sourceImageIndexes: [0],
      sourceSegmentIds: ['s1'],
    },
    {
      position: '下格',
      textLines: ['第二条事实'],
      illustration: '下格画面',
      sourceImageIndexes: [1],
      sourceSegmentIds: ['s2'],
    },
  ])
  const parsed = JSON.parse(buildJsonFromDelivery(delivery))
  assert.equal(parsed.images[1].label, '卡片 1（上下双格）')
  assert.equal(parsed.images[1].panels.length, 2)
})

test('delivery exposes a single-page quote card with one panel and layout', () => {
  const base = draft()
  const withSingle = {
    ...base,
    imagePlan: [
      base.imagePlan[0],
      {
        index: 1,
        role: 'page',
        sourceIndex: 2,
        sourceUrl: 'https://example.com/3.webp',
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
              source: { imageIndexes: [2], segmentIds: ['s3'], factId: 'fact-3' },
            },
          ],
          textPlacement: '整页顶部大标题区，下方完整插画区',
        },
        imageId: 'img-card-1',
        status: 'done',
      },
    ],
  }
  const delivery = buildDelivery(withSingle)
  assert.equal(delivery.images[1].label, '卡片 1（整页单格）')
  assert.equal(delivery.images[1].layout, '金句整页')
  assert.equal(delivery.images[1].panels?.length, 1)
  assert.deepEqual(delivery.images[1].panels?.[0]?.textLines, ['自给自足的光', '永远都不会暗'])
})

test('delivery only includes cards selected for delivery', () => {
  const base = draft()
  const card = (index, deliverySelected) => ({
    index,
    role: 'page',
    sourceIndex: 0,
    sourceUrl: 'https://example.com/1.webp',
    illustration: `卡片 ${index}`,
    textLines: [`事实 ${index}`],
    structure: {
      layout: '上下双格',
      panelCount: 2,
      panels: [
        { position: '上格', content: '上格', textLineIndexes: [0] },
        { position: '下格', content: '下格', textLineIndexes: [] },
      ],
      textPlacement: '先上后下',
    },
    deliverySelected,
    imageId: null,
    status: 'done',
  })
  const delivery = buildDelivery({
    ...base,
    imagePlan: [base.imagePlan[0], card(1, true), card(2, false), card(3, true)],
  })
  assert.deepEqual(
    delivery.images.map((image) => image.index),
    [0, 1, 3],
  )
  assert.equal(delivery.publish.counts.images, 3)
})

test('generated cover brief publishes markdown body with bold title and bullets', () => {
  const base = draft()
  const withCover = {
    ...base,
    coverBrief: {
      titles: ['候选标题'],
      coverLine: '候选标题',
      coverLines: [{ role: 'title', text: '候选标题', fromSource: false }],
      coverVisual: '画面',
      hook: '一句话核心',
      caption: ['要点一', '要点二'],
      cta: '看合集',
      tags: ['冷知识', '科普'],
      selectedTitle: 0,
    },
  }
  const delivery = buildDelivery(withCover)
  assert.equal(delivery.publish.body, '**一句话核心**\n\n- 要点一\n- 要点二\n\n看合集')
  assert.equal(delivery.publish.bodyWithTags, '**一句话核心**\n\n- 要点一\n- 要点二\n\n看合集\n\n#冷知识 #科普')
  assert.deepEqual(delivery.tags, ['冷知识', '科普'])
  assert.ok(delivery.publish.counts.bodyWithTags <= 100)
})

test('generated markdown publish body ignores hashtags from source title and source tags', () => {
  const base = draft()
  base.source = { ...base.source, title: '原标题 #冷知识 #科普', tags: ['谐音梗'] }
  const withCover = {
    ...base,
    coverBrief: {
      titles: ['候选标题'],
      coverLine: '候选标题',
      coverLines: [{ role: 'title', text: '候选标题', fromSource: false }],
      coverVisual: '画面',
      hook: '一句话核心',
      caption: ['要点一'],
      cta: '',
      tags: ['动物科普'],
      selectedTitle: 0,
    },
  }
  const delivery = buildDelivery(withCover)
  assert.deepEqual(delivery.tags, ['动物科普'])
  assert.equal(delivery.publish.bodyWithTags, '**一句话核心**\n\n- 要点一\n\n#动物科普')
})

test('outro image is appended last only when delivery config enables it', () => {
  const base = draft()
  const donePlans = base.imagePlan.map((plan) => ({ ...plan, status: 'done', imageId: 'img' }))
  const without = buildDelivery({ ...base, imagePlan: donePlans })
  assert.equal(
    without.images.some((image) => image.role === 'outro'),
    false,
  )
  assert.equal(without.publish.counts.images, 2)

  const withOutro = buildDelivery(
    { ...base, imagePlan: donePlans, deliveryConfig: { appendOutro: true } },
    { outroFile: '03-outro.png' },
  )
  const last = withOutro.images.at(-1)
  assert.equal(withOutro.images.length, 3)
  assert.equal(last.role, 'outro')
  assert.equal(last.index, null)
  assert.equal(last.fixed, true)
  assert.equal(last.label, '收尾图')
  assert.equal(last.generated, '03-outro.png')
  assert.equal(withOutro.publish.counts.images, 3)
  assert.equal(withOutro.publish.errors.length, 0)
  assert.equal(
    withOutro.publish.warnings.some((item) => item.includes('未生成')),
    false,
  )

  const defaultName = buildDelivery({ ...base, imagePlan: donePlans, deliveryConfig: { appendOutro: true } })
  assert.equal(defaultName.images.at(-1).generated, 'outro.png')
})

test('outro counts toward the 18-image publish limit', () => {
  const base = draft()
  const cover = { ...base.imagePlan[0], status: 'done' }
  const pages = Array.from({ length: 17 }, (_, index) => ({
    ...base.imagePlan[1],
    index: index + 1,
    role: 'page',
    sourceIndex: index,
    status: 'done',
    imageId: `img-${index}`,
  }))
  const withOutro = buildDelivery({
    ...base,
    imagePlan: [cover, ...pages],
    deliveryConfig: { appendOutro: true },
  })
  assert.equal(withOutro.publish.counts.images, 19)
  assert.ok(withOutro.publish.errors.some((error) => error.includes('18')))
})

test('delivery keeps only the four core cover tags', () => {
  const base = draft()
  const withCover = {
    ...base,
    coverBrief: {
      titles: ['候选标题'],
      coverLine: '候选标题',
      coverLines: [{ role: 'title', text: '候选标题', fromSource: false }],
      coverVisual: '画面',
      hook: '核心',
      caption: ['要点'],
      cta: '',
      tags: ['甲', '乙', '丙', '丁', '戊', '己'],
      selectedTitle: 0,
    },
  }
  const delivery = buildDelivery(withCover)
  assert.deepEqual(delivery.tags, ['甲', '乙', '丙', '丁'])
  assert.equal(delivery.publish.tagsLine, '#甲 #乙 #丙 #丁')
})

test('fallback delivery scores source tags and keeps the four core ones', () => {
  const base = draft()
  base.noteContent = null
  base.source = {
    ...base.source,
    title: '标题 #标题词 #冷知识',
    caption: '正文 场景词 冷知识 冷知识',
    tags: ['原标签', '泛词', '多余词'],
  }
  const delivery = buildDelivery(base)
  assert.deepEqual(delivery.tags, ['冷知识', '标题词', '原标签', '泛词'])
  assert.equal(delivery.publish.tagsLine, '#冷知识 #标题词 #原标签 #泛词')
})
