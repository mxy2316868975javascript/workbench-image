import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildLinkPublish,
  extractHashtags,
  formatXhsTagsLine,
  mergeXhsTags,
  normalizeXhsTags,
  normalizeXhsTitle,
  pickCoreTags,
  splitTitleAndTags,
  XHS_CONTENT_CARD_MAX,
  XHS_DEFAULT_CONTENT_CARDS,
  XHS_PUBLISH_SPEC,
  xhsContentCardMax,
  xhsImageFileName,
} from './publish-spec.ts'

test('normalizes XHS titles by unicode character count', () => {
  const exact = normalizeXhsTitle('一二三四五六七八九十一二三四五六七八九十')
  assert.equal(exact.truncated, false)
  assert.equal(exact.title.length, 20)
  const long = normalizeXhsTitle('这是一个超过二十个字的标题用来测试发布版截断逻辑')
  assert.equal(long.truncated, true)
  assert.equal(Array.from(long.title).length, XHS_PUBLISH_SPEC.titleMax)
})

test('normalizes XHS tags: strips #, removes spaces, dedupes and limits to 10', () => {
  assert.deepEqual(normalizeXhsTags(['#宝宝辅食', ' 宝宝辅食 ', '辅食 添加', 'AI Tools', 'ai tools']), [
    '宝宝辅食',
    '辅食添加',
    'AITools',
  ])
  const many = Array.from({ length: 12 }, (_, index) => `标签${index}`)
  assert.equal(normalizeXhsTags(many).length, 10)
  assert.equal(formatXhsTagsLine(['#ai', '工具']), '#ai #工具')
})

test('builds publish payload with title, body, tags and counts', () => {
  const publish = buildLinkPublish({
    title: '儿保打99分的6-8月辅食添加表',
    hook: '6月龄第一口辅食怎么加？',
    paragraphs: ['先说结论：按月龄分阶段。', '第二段补充细节。'],
    cta: '你家宝宝几个月了？',
    tags: ['宝宝辅食', '#辅食添加'],
    imageCount: 5,
  })
  assert.equal(publish.title, '儿保打99分的6-8月辅食添加表')
  assert.equal(publish.tagsLine, '#宝宝辅食 #辅食添加')
  assert.equal(
    publish.body,
    '6月龄第一口辅食怎么加？\n\n先说结论：按月龄分阶段。\n\n第二段补充细节。\n\n你家宝宝几个月了？',
  )
  assert.equal(publish.bodyWithTags, `${publish.body}\n\n#宝宝辅食 #辅食添加`)
  assert.deepEqual(publish.counts, {
    title: 16,
    body: Array.from(publish.body).length,
    bodyWithTags: Array.from(publish.bodyWithTags).length,
    tags: 2,
    images: 5,
  })
  assert.deepEqual(publish.warnings, [])
  assert.deepEqual(publish.errors, [])
})

test('truncates long title, body and tags with explicit warnings', () => {
  const longParagraph = '这是一个很长的段落。'.repeat(120)
  const publish = buildLinkPublish({
    title: '一二三四五六七八九十一二三四五六七八九十超出',
    paragraphs: [longParagraph, '最后一段应该被截断。'],
    cta: '评论区见',
    tags: Array.from({ length: 12 }, (_, index) => `标签${index}`),
    imageCount: 2,
  })
  assert.equal(Array.from(publish.title).length, 20)
  assert.ok(Array.from(publish.bodyWithTags).length <= 1000)
  assert.equal(publish.counts.tags, 10)
  assert.ok(publish.warnings.some((item) => item.includes('标题超过')))
  assert.ok(publish.warnings.some((item) => item.includes('正文超过')))
  assert.ok(publish.warnings.some((item) => item.includes('标签超过')))
})

test('reports image limit errors and image filenames in order', () => {
  const publish = buildLinkPublish({ title: '标题', paragraphs: ['正文'], imageCount: 19 })
  assert.equal(publish.errors.length, 1)
  assert.ok(publish.counts.images === 19)
  assert.equal(xhsImageFileName(0, 'cover', 'png'), '01-cover.png')
  assert.equal(xhsImageFileName(1, 'page', 'jpg'), '02-page-01.jpg')
  assert.equal(xhsImageFileName(2, 'page', 'webp'), '03-page-02.webp')
  assert.equal(xhsImageFileName(3, 'outro', 'png'), '04-outro.png')
})

test('splits hashtags out of titles and moves them to publish body only once', () => {
  const rawTitle = '第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物'
  const split = splitTitleAndTags(rawTitle)
  assert.equal(split.title, '第4集 | 500个生活冷知识第四集。')
  assert.deepEqual(split.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
  assert.equal(normalizeXhsTitle(rawTitle).title, '第4集 | 500个生活冷知识第四集。')

  const publish = buildLinkPublish({
    title: rawTitle,
    hook: '开头也有 #冷知识',
    paragraphs: ['正文第一段 #图解万物', '正文第二段'],
    cta: '关注我 #科普',
    tags: ['冷知识科普', '#冷知识'],
    imageCount: 2,
  })
  assert.equal(publish.title, '第4集 | 500个生活冷知识第四集。')
  assert.ok(!publish.title.includes('#'))
  assert.deepEqual(publish.tags, ['冷知识科普', '冷知识', '科普', '图解万物'])
  assert.equal(publish.tagsLine, '#冷知识科普 #冷知识 #科普 #图解万物')
  assert.ok(!publish.body.includes('#'))
  assert.equal(publish.bodyWithTags.match(/#冷知识科普 #冷知识 #科普 #图解万物/g)?.length, 1)
  assert.match(publish.bodyWithTags, /开头也有\n\n正文第一段\n\n正文第二段\n\n关注我\n\n#冷知识科普/)
})

test('supports full-width hashtags, adjacent hashtags and xhs topic markup', () => {
  assert.deepEqual(extractHashtags('＃冷知识 #科普#图解万物 #话题[话题]# #带标点。'), [
    '冷知识',
    '科普',
    '图解万物',
    '话题',
    '带标点',
  ])
  const merged = mergeXhsTags(['科普'], ['冷知识'], ['冷知识', ' #图解万物 '])
  assert.deepEqual(merged.tags, ['科普', '冷知识', '图解万物'])
})

test('defaults to selecting the first 3 content cards within the 17-card delivery cap', () => {
  assert.equal(XHS_DEFAULT_CONTENT_CARDS, 3)
  assert.equal(XHS_CONTENT_CARD_MAX, 17)
  assert.equal(xhsContentCardMax(false), 17)
  assert.equal(xhsContentCardMax(true), 16)
})

test('formats generated markdown publish body with bold title and bullets', () => {
  const publish = buildLinkPublish({
    title: '标题',
    hook: '一句话核心',
    paragraphs: ['要点一', '要点二'],
    cta: '看合集',
    tags: ['冷知识', '科普'],
    imageCount: 1,
    markdown: true,
  })
  assert.equal(publish.body, '**一句话核心**\n\n- 要点一\n- 要点二\n\n看合集')
  assert.equal(publish.bodyWithTags, `${publish.body}\n\n#冷知识 #科普`)
  assert.equal(publish.counts.bodyWithTags, Array.from(publish.bodyWithTags).length)
  assert.ok(!publish.warnings.some((item) => item.includes('超过 100 字目标')))
})

test('warns when generated markdown publish body exceeds 100 chars', () => {
  const publish = buildLinkPublish({
    title: '标题',
    hook: '标'.repeat(50),
    paragraphs: ['字'.repeat(60)],
    tags: ['冷知识'],
    imageCount: 1,
    markdown: true,
  })
  assert.ok(publish.counts.bodyWithTags > 100)
  assert.ok(publish.warnings.some((item) => item.includes('超过 100 字目标')))
})

test('pickCoreTags scores title, source tags and body hits then keeps 4', () => {
  const picked = pickCoreTags(['场景词', '长尾词', '原标签', '冷知识', '泛词', '多余词'], {
    title: '冷知识科普',
    caption: '冷知识 冷知识 冷知识 #长尾词',
    extraText: '长尾词 场景词',
    tags: ['原标签'],
  })
  assert.deepEqual(picked, ['冷知识', '长尾词', '原标签', '场景词'])
  assert.deepEqual(pickCoreTags(['一', '二', '三', '四', '五']), ['一', '二', '三', '四'])
})
