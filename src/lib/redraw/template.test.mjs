import assert from 'node:assert/strict'
import test from 'node:test'
import {
  coverTitleLineCount,
  estimateTitleLineCount,
  generationBlankRatios,
  missingPanels,
  panelIndexFor,
  panelRect,
  REDRAW_CANVAS,
  REDRAW_COVER,
  REDRAW_PANEL,
  REDRAW_PANEL_POSITIONS,
  REDRAW_TITLE,
  wrapTitleLines,
} from './template.ts'

const fakeMeasure = (text) => Array.from(text).length * REDRAW_TITLE.fontSize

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
  const lines = wrapTitleLines('大脑分不清「拖延的痛苦」和「事情的困难」', fakeMeasure, 66 * 14)
  assert.equal(lines.length, 2)
  assert.ok(lines.every((line) => Array.from(line).length <= 14))
  assert.equal(lines.join(''), '大脑分不清「拖延的痛苦」和「事情的困难」')
  assert.ok(lines[0]?.endsWith('」') || lines[0]?.endsWith('和') || lines[0]?.endsWith('的'))
})

test('开括号不落在行尾', () => {
  const lines = wrapTitleLines('一二三四五六七八九「还没开始」', fakeMeasure, 66 * 10)
  assert.equal(lines[0], '一二三四五六七八九')
  assert.ok(lines[1]?.startsWith('「'))
})

test('末行不留单字孤儿', () => {
  const lines = wrapTitleLines('真正让人内耗的从来不是做事本身', fakeMeasure, 66 * 14)
  assert.equal(lines.length, 2)
  assert.ok(Array.from(lines[1] ?? '').length >= 2)
  assert.equal(lines.join(''), '真正让人内耗的从来不是做事本身')
})

test('末行孤儿带闭合标点时一起下移', () => {
  const lines = wrapTitleLines('其实你只是被困在「还没开始」里', fakeMeasure, 66 * 14)
  assert.equal(lines.length, 2)
  assert.ok(Array.from(lines[1] ?? '').length >= 2)
  assert.equal(lines.join(''), '其实你只是被困在「还没开始」里')
})

test('行数估算与留白比例：单行 22%，两行 36%', () => {
  assert.equal(estimateTitleLineCount('心理学上有一个真相'), 1)
  assert.equal(estimateTitleLineCount('大脑分不清「拖延的痛苦」和「事情的困难」'), 2)
  assert.equal(generationBlankRatios('心理学上有一个真相').topBlankRatio, 0.22)
  assert.equal(generationBlankRatios('大脑分不清「拖延的痛苦」和「事情的困难」').topBlankRatio, 0.36)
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
  assert.deepEqual(REDRAW_COVER.panel, { x: 30, y: 19, width: 1025, height: 1367 })
  assert.equal(REDRAW_COVER.title.fontSize, 88)
  assert.equal(REDRAW_COVER.title.topOffset, 60)
  assert.equal(REDRAW_COVER.title.maxChars, 12)
  assert.equal(REDRAW_COVER.generation.size, '1080x1440')
  assert.equal(REDRAW_COVER.generation.fallbackSize, '1024x1536')
  assert.equal(coverTitleLineCount('心理学上有一个真相'), 1)
  assert.equal(coverTitleLineCount('真正让人内耗的从来不是做事本身'), 2)
})
