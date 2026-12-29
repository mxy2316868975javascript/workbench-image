import assert from 'node:assert/strict'
import test from 'node:test'
import {
  approximateTitleWidth,
  cleanDuplicatedTitlePrefix,
  coverTitleLineCount,
  estimateTitleLineCount,
  missingPanels,
  normalizeTitleText,
  panelIndexFor,
  panelRect,
  REDRAW_CANVAS,
  REDRAW_COVER,
  REDRAW_PANEL,
  REDRAW_PANEL_POSITIONS,
  REDRAW_TITLE,
  REDRAW_TITLE_FONT_ALIAS,
  REDRAW_TITLE_FONT_FAMILY,
  REDRAW_TITLE_FONT_WEIGHT,
  REDRAW_TITLE_SAFETY,
  stripLeadingTitleNumber,
  validateCoverTitle,
  wrapBalancedTitleLines,
  wrapTitleLines,
} from './template.ts'

const fakeMeasure = (text) => Array.from(text).length * 10

test('固定模板坐标与参考笔记一致', () => {
  assert.deepEqual(REDRAW_CANVAS, { width: 1080, height: 1408 })
  assert.deepEqual(REDRAW_PANEL, { width: 1025, height: 668 })
  assert.deepEqual(REDRAW_PANEL_POSITIONS, { top: { x: 30, y: 19 }, bottom: { x: 30, y: 719 } })
  assert.deepEqual(panelRect('top'), { x: 30, y: 19, width: 1025, height: 668 })
  assert.deepEqual(panelRect('bottom'), { x: 30, y: 719, width: 1025, height: 668 })
})

test('短标题保持一行', () => {
  assert.deepEqual(wrapTitleLines('心理学上有一个真相', fakeMeasure), ['心理学上有一个真相'])
  assert.deepEqual(wrapTitleLines('只要你把该做的事情做了', fakeMeasure), ['只要你把该做的事情做了'])
})

test('长标题按最大宽度换行，行尾标点跟随上一行', () => {
  const lines = wrapTitleLines('大脑分不清「拖延的痛苦」和「事情的困难」', fakeMeasure, 10 * 14)
  assert.equal(lines.length, 2)
  assert.ok(lines.every((line) => Array.from(line).length <= 14))
  assert.equal(lines.join(''), '大脑分不清「拖延的痛苦」和「事情的困难」')
  assert.ok(lines[0]?.endsWith('」') || lines[0]?.endsWith('和') || lines[0]?.endsWith('的'))
})

test('开括号不落在行尾', () => {
  const lines = wrapTitleLines('一二三四五六七八九「还没开始」', fakeMeasure, 10 * 10)
  assert.equal(lines[0], '一二三四五六七八九')
  assert.ok(lines[1]?.startsWith('「'))
})

test('末行不留单字孤儿', () => {
  const lines = wrapTitleLines('真正让人内耗的从来不是做事本身', fakeMeasure, 10 * 14)
  assert.equal(lines.length, 2)
  assert.ok(Array.from(lines[1] ?? '').length >= 2)
  assert.equal(lines.join(''), '真正让人内耗的从来不是做事本身')
})

test('末行孤儿带闭合标点时一起下移', () => {
  const lines = wrapTitleLines('其实你只是被困在「还没开始」里', fakeMeasure, 10 * 14)
  assert.equal(lines.length, 2)
  assert.ok(Array.from(lines[1] ?? '').length >= 2)
  assert.equal(lines.join(''), '其实你只是被困在「还没开始」里')
})

test('标题行数估算', () => {
  assert.equal(estimateTitleLineCount('心理学上有一个真相'), 1)
  assert.equal(estimateTitleLineCount('大脑分不清「拖延的痛苦」和「事情的困难」'), 2)
})

test('单张面板索引与缺格判断', () => {
  assert.equal(panelIndexFor(0, 'top'), 0)
  assert.equal(panelIndexFor(0, 'bottom'), 1)
  assert.equal(panelIndexFor(4, 'bottom'), 9)
  assert.deepEqual(missingPanels({}, 0), ['top', 'bottom'])
  assert.deepEqual(missingPanels({ 0: 'a' }, 0), ['bottom'])
  assert.deepEqual(missingPanels({ 0: 'a', 1: 'b' }, 0), [])
  assert.deepEqual(missingPanels({ 2: 'x' }, 0), ['top', 'bottom'])
})

test('封面模板与标题行数', () => {
  assert.equal(REDRAW_TITLE_FONT_ALIAS, 'Workbench Xiguan')
  assert.ok(REDRAW_TITLE_FONT_FAMILY.includes('"Workbench Xiguan"'))
  assert.ok(REDRAW_TITLE_FONT_FAMILY.includes('"Songti SC"'))
  assert.equal(REDRAW_TITLE_FONT_WEIGHT, 500)
  assert.equal(REDRAW_TITLE.fontWeight, 500)
  assert.equal(REDRAW_COVER.title.fontWeight, 500)
  assert.equal(REDRAW_TITLE.fontSize, 56)
  assert.equal(REDRAW_TITLE.glyphHeight, 50)
  assert.equal(REDRAW_TITLE.lineHeight, 70)
  assert.equal(REDRAW_TITLE.topOffset, 39)
  assert.equal(REDRAW_TITLE.maxWidth, 945)
  assert.deepEqual(REDRAW_COVER.panel, { x: 30, y: 19, width: 1025, height: 1367 })
  assert.equal(REDRAW_COVER.title.fontSize, 78)
  assert.equal(REDRAW_COVER.title.glyphHeight, 70)
  assert.equal(REDRAW_COVER.title.lineHeight, 98)
  assert.equal(REDRAW_COVER.title.topOffset, 60)
  assert.equal(REDRAW_COVER.title.maxLines, 3)
  assert.equal('maxChars' in REDRAW_COVER.title, false)
  assert.equal('subtitle' in REDRAW_COVER, false)
  assert.equal(REDRAW_COVER.generation.size, '2880x3840')
  assert.equal(REDRAW_COVER.generation.fallbackSize, '1024x1536')
  assert.equal(coverTitleLineCount('心理学上有一个真相'), 1)
  assert.equal(coverTitleLineCount('真正让人内耗的从来不是做事本身'), 2)
  assert.equal(coverTitleLineCount('测'.repeat(36)), 3)
  assert.equal(coverTitleLineCount('测'.repeat(37)), 4)
  assert.deepEqual(validateCoverTitle('测'.repeat(36)), [])
  assert.equal(validateCoverTitle('测'.repeat(37))[0], '封面标题约 4 行，最多 3 行')
  assert.deepEqual(validateCoverTitle('   '), ['封面标题不能为空'])
})

test('封面均衡断行：优先空格断句并缩小行宽差', () => {
  const measure = (text) => approximateTitleWidth(text, REDRAW_COVER.title.fontSize)
  const text = '12家糕点店 必点清单 喊搭子一起囤'
  const lines = wrapBalancedTitleLines(text, measure)
  assert.deepEqual(lines, ['12家糕点店 必点清单', '喊搭子一起囤'])
  const widths = lines.map(measure)
  assert.ok(Math.abs((widths[0] ?? 0) - (widths[1] ?? 0)) < 320)
  assert.equal(lines.join('').replace(/\s+/g, ''), text.replace(/\s+/g, ''))
  assert.equal(coverTitleLineCount(text), lines.length)
})

test('封面均衡断行：优先在标点后断行且不拆英文词/数字', () => {
  const measure = (text) => approximateTitleWidth(text, REDRAW_COVER.title.fontSize)
  const punctuation = wrapBalancedTitleLines('真正让人内耗的，从来不是做事本身', measure, 900)
  assert.equal(punctuation.length, 2)
  assert.ok(punctuation[0]?.endsWith('，'))
  assert.equal(punctuation.join('').replace(/\s+/g, ''), '真正让人内耗的，从来不是做事本身')

  const mixed = wrapBalancedTitleLines('GPT Image 2026 新版本来了', measure, 700)
  assert.ok(mixed.length >= 2)
  for (let index = 0; index < mixed.length - 1; index += 1) {
    const tail = Array.from(mixed[index] ?? '').at(-1) ?? ''
    const head = Array.from(mixed[index + 1] ?? '')[0] ?? ''
    assert.equal(/[A-Za-z0-9]/.test(tail) && /[A-Za-z0-9]/.test(head), false)
  }
  assert.equal(mixed.join('').replace(/\s+/g, ''), 'GPTImage2026新版本来了')
})

test('封面均衡断行：多行宽度接近且保持 3 行上限边界', () => {
  const measure = (text) => approximateTitleWidth(text, REDRAW_COVER.title.fontSize)
  const lines = wrapBalancedTitleLines('测'.repeat(36), measure)
  assert.equal(lines.length, 3)
  const widths = lines.map(measure)
  assert.equal(Math.max(...widths) - Math.min(...widths), 0)
  assert.equal(wrapBalancedTitleLines('测'.repeat(36), measure).length, 3)
  assert.equal(wrapBalancedTitleLines('测'.repeat(37), measure).length, 4)
  assert.equal(REDRAW_TITLE_SAFETY.minTopGap, 12)
  assert.equal(REDRAW_TITLE_SAFETY.minBottomGap, 12)
})

test('标题断行：不拆数字量词、编号与英文词，行首不出现空格', () => {
  assert.deepEqual(wrapTitleLines('abcd efgh', fakeMeasure, 40), ['abcd', 'efgh'])
  const quantity = wrapTitleLines('2025年12家糕点店必点清单', fakeMeasure, 100)
  assert.ok(quantity.every((line) => !/^\s|\s$/.test(line)))
  assert.ok(quantity.every((line, index) => !(/(?:\d|年)$/.test(line) && /^(?:\d|年)/.test(quantity[index + 1] ?? ''))))
  assert.equal(quantity.join(''), '2025年12家糕点店必点清单')

  const numbered = wrapTitleLines('1、2025年必吃清单', fakeMeasure, 80)
  assert.notEqual(numbered[0], '1、')
  assert.ok(numbered.every((line) => !line.startsWith(' ')))

  const chinese = wrapTitleLines('十二个月养成计划清单', fakeMeasure, 70)
  assert.ok(chinese.every((line, index) => !(line.endsWith('十') && (chinese[index + 1] ?? '').startsWith('二'))))
})

test('标题展示文案清理：去掉 OCR 拼在标点旁的空格但保留英文词间距', () => {
  assert.equal(normalizeTitleText('1、 鲍师傅， 点芋泥奶贝'), '1、鲍师傅，点芋泥奶贝')
  assert.equal(normalizeTitleText('GPT Image  2026 新版本'), 'GPT Image 2026 新版本')
  assert.equal(normalizeTitleText('好利来…… 点冰山熔岩'), '好利来……点冰山熔岩')
})

test('标题重复编号与重复品牌清洗', () => {
  assert.equal(cleanDuplicatedTitlePrefix('Holiland 5、好利来，点冰山熔岩'), '5、好利来，点冰山熔岩')
  assert.equal(cleanDuplicatedTitlePrefix('幸福西饼6、幸福西饼，点榴莲千层'), '6、幸福西饼，点榴莲千层')
  assert.equal(cleanDuplicatedTitlePrefix('5、 5、好利来，点冰山熔岩'), '5、好利来，点冰山熔岩')
  assert.equal(cleanDuplicatedTitlePrefix('5、好利来，点冰山熔岩'), '5、好利来，点冰山熔岩')
  assert.equal(stripLeadingTitleNumber('5、好利来，点冰山熔岩'), '好利来，点冰山熔岩')
})
