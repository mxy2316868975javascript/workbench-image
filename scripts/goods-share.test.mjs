import assert from 'node:assert/strict'
import test from 'node:test'
import {
  coverRect,
  extractJsonObject,
  fitFontSize,
  normalizeCopyA,
  normalizeCopyB,
  normalizeTags,
  wrapLines,
} from './goods-share-lib.mjs'

test('extractJsonObject 支持代码块与前后说明文字', () => {
  const raw = extractJsonObject('说明文字\n```json\n{"title":"你好","nested":{"a":"}"}}\n```\n结束')
  assert.equal(raw.title, '你好')
  assert.equal(raw.nested.a, '}')
})

test('normalizeCopyA 截断标题到 20 字并清洗标签', () => {
  const copy = normalizeCopyA({
    title: '  #这是一条超过二十个字的标题这是一条超过二十个字的标题 ',
    paragraphs: ['第一段', '第二段'],
    tags: ['#精华', '护肤分享', '精华', '  #大牌 ', ''],
  })
  assert.equal(Array.from(copy.title).length, 20)
  assert.deepEqual(copy.tags, ['精华', '护肤分享', '大牌'])
})

test('normalizeCopyA 缺字段时抛错', () => {
  assert.throws(() => normalizeCopyA({ title: '标题', paragraphs: [], tags: ['x'] }), /缺少正文/)
})

test('normalizeCopyA 开启 brand 时要求两瓶品牌名', () => {
  const copy = normalizeCopyA(
    {
      title: '标题',
      paragraphs: ['正文'],
      tags: ['精华'],
      brandLeft: '雾汀',
      brandRight: '屿澄',
    },
    { brands: true },
  )
  assert.equal(copy.brandLeft, '雾汀')
  assert.equal(copy.brandRight, '屿澄')
  assert.throws(
    () => normalizeCopyA({ title: '标题', paragraphs: ['正文'], tags: ['精华'] }, { brands: true }),
    /缺少左瓶品牌名/,
  )
})

test('normalizeCopyB 校验卡片字段并保留分组空行', () => {
  const copy = normalizeCopyB({
    title: '标题',
    paragraphs: ['正文'],
    tags: ['护肤'],
    brand: '岚栖',
    productName: '紧致舒缓霜',
    cardTitle: '岚栖紧致舒缓霜',
    cardLines: ['第一行', '第二行', '', '', '第三行', ''],
    solidTitle: '❤️既是日常护肤霜',
    solidParagraphs: ['软软绵绵很贴肤'],
    solidFooter: ['一瓶用了过半', '喜欢这罐'],
  })
  assert.equal(copy.brand, '岚栖')
  assert.equal(copy.cardTitle, '岚栖紧致舒缓霜')
  assert.deepEqual(copy.cardLines, ['第一行', '第二行', '', '第三行'])
  assert.deepEqual(copy.solidFooter, ['一瓶用了过半', '喜欢这罐'])
})

test('normalizeCopyB 缺少卡片标题时抛错', () => {
  assert.throws(
    () =>
      normalizeCopyB({
        title: '标题',
        paragraphs: ['正文'],
        tags: ['护肤'],
        brand: '岚栖',
        productName: '面霜',
        cardTitle: '',
        cardLines: [],
        solidTitle: '',
        solidParagraphs: [],
        solidFooter: [],
      }),
    /缺少卡片标题/,
  )
})

test('normalizeTags 去重并限制最多 10 个', () => {
  const tags = normalizeTags(Array.from({ length: 12 }, (_, index) => `tag${index}`))
  assert.equal(tags.length, 10)
})

test('wrapLines 按测量宽度逐字折行', () => {
  const lines = wrapLines('一二三四五六七八九十', 30, (text) => Array.from(text).length * 10)
  assert.deepEqual(lines, ['一二三', '四五六', '七八九', '十'])
})

test('fitFontSize 在超宽时缩小字号', () => {
  const size = fitFontSize('一二三四五六', {
    maxWidth: 100,
    maxSize: 40,
    minSize: 10,
    measure: (text, value) => Array.from(text).length * value * 0.6,
  })
  assert.equal(size, 27)
})

test('coverRect 将 3:4 源图铺满 1080x1440', () => {
  const rect = coverRect(1152, 1536, 1080, 1440)
  assert.ok(Math.abs(rect.width - 1080) < 1e-6)
  assert.ok(Math.abs(rect.height - 1440) < 1e-6)
  assert.ok(Math.abs(rect.x) < 1e-6 && Math.abs(rect.y) < 1e-6)
})

test('coverRect 源图更宽时裁切上下', () => {
  const rect = coverRect(2000, 1000, 1080, 1440)
  assert.ok(Math.abs(rect.width - 2880) < 1e-6)
  assert.ok(Math.abs(rect.height - 1440) < 1e-6)
  assert.ok(Math.abs(rect.x + 900) < 1e-6)
  assert.ok(Math.abs(rect.y) < 1e-6)
})
