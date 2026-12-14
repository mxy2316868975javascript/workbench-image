import assert from 'node:assert/strict'
import test from 'node:test'
import {
  countEpisodeFacts,
  extractFacts,
  groundCoverTitles,
  mergeCoverLines,
  parseCoverBrief,
  sanitizeCandidateTitles,
} from './cover-brief.ts'
import { coverVersionOf } from './version.ts'

test('parses cover brief and normalizes tags', () => {
  const brief = parseCoverBrief(
    JSON.stringify({
      titles: ['第一条标题', '第二条标题', '第三条标题', '多余的第四条'],
      coverLine: '封面主文案',
      coverLines: [
        { role: 'title', text: '重写的主标题' },
        { role: 'series', text: '500个生活冷知识' },
        { role: 'badge', text: '第一集' },
      ],
      coverVisual: '章鱼、键盘、熊猫、橘子',
      hook: '先别急着划走',
      caption: ['第一段正文', '第二段正文'],
      cta: '主页有合集',
      tags: ['#冷知识', '冷知识', '生活常识', '', '涨知识', '人体冷知识', '多余的第六个'],
    }),
  )
  assert.deepEqual(brief.titles, ['第一条标题', '第二条标题', '第三条标题'])
  assert.deepEqual(
    brief.coverLines.map((line) => `${line.role}:${line.text}`),
    ['title:重写的主标题', 'series:500个生活冷知识', 'badge:第一集'],
  )
  assert.deepEqual(brief.caption, ['第一段正文', '第二段正文'])
  assert.deepEqual(brief.tags, ['冷知识', '生活常识', '涨知识', '人体冷知识', '多余的第六个'])
  assert.equal(brief.selectedTitle, 0)
  assert.equal(brief.coverVisual, '章鱼、键盘、熊猫、橘子')
})

test('keeps series and volume lines but never trusts the model count', () => {
  const lines = mergeCoverLines(
    [{ role: 'title', text: '50个反常识冷知识', fromSource: false }],
    ['500个生活冷知识（第一集）', '500 Life Facts · Volume 1', '原创作者：@图解万物', '第 22 条我赌你不知道'],
    '50个反常识冷知识',
  )
  const texts = lines.map((line) => line.text)
  assert.equal(texts[0], '反常识冷知识')
  assert.ok(texts.includes('500个生活冷知识（第一集）'))
  assert.ok(texts.includes('500 Life Facts · Volume 1'))
  // 没有从正文数出条数时，不显示「本期 N 条」。
  assert.ok(!texts.some((text) => text.includes('本期')))
  assert.ok(!texts.some((text) => text.includes('图解万物')))
  assert.ok(lines.some((line) => line.fromSource))
  assert.ok(lines.length <= 4)
})

test('strips an invented episode count and keeps one series line', () => {
  const lines = mergeCoverLines(
    [
      { role: 'title', text: '风油精能口服？这些冷知识太反常识', fromSource: false },
      { role: 'badge', text: '第二集 · 本期6条', fromSource: false },
      { role: 'series', text: '500 Life Facts Vol.2 · 冷知识图鉴', fromSource: false },
    ],
    ['500个生活冷知识(第二集)', '500 Life Facts Vol.2', '500 风油精'],
    '风油精能口服？这些冷知识太反常识',
  )
  const texts = lines.map((line) => line.text)
  assert.deepEqual(texts, [
    '风油精能口服？这些冷知识太反常识',
    '500个生活冷知识(第二集)',
    '500 Life Facts Vol.2',
    '第二集',
  ])
  assert.equal(lines.filter((line) => line.role === 'series').length, 1)
})

test('adds the episode count only when正文编号能数出来', () => {
  assert.equal(countEpisodeFacts(['1. 忘忧草是黄花菜', '2. 雪莲不是莲', '3. 章鱼有三颗心脏']), 3)
  assert.equal(countEpisodeFacts(['500 风油精', 'Stomach Size', '第一集']), null)
  assert.equal(countEpisodeFacts(['1. 只有一条']), null)

  const lines = mergeCoverLines(
    [{ role: 'title', text: '这些冷知识', fromSource: false }],
    ['500个生活冷知识(第二集)'],
    '这些冷知识',
    5,
  )
  assert.ok(lines.some((line) => line.text === '本期5条'))
})

test('dedupes cover lines and ignores blank text', () => {
  const lines = mergeCoverLines(
    [
      { role: 'title', text: '同一个标题', fromSource: false },
      { role: 'series', text: '同一个标题', fromSource: false },
      { role: 'badge', text: '', fromSource: false },
    ],
    ['同一个标题'],
    '同一个标题',
  )
  assert.deepEqual(
    lines.map((line) => line.text),
    ['同一个标题'],
  )
})

test('rejects a brief without titles', () => {
  assert.throws(() => parseCoverBrief(JSON.stringify({ titles: [] })), /封面标题/)
})

test('cover version changes when the selected title changes', () => {
  const brief = {
    titles: ['a', 'b', 'c'],
    coverLine: 'line',
    coverLines: [{ role: 'title', text: 'line', fromSource: false }],
    coverVisual: 'visual',
    hook: 'hook',
    caption: ['body'],
    cta: 'cta',
    tags: ['tag'],
    selectedTitle: 0,
  }
  assert.match(coverVersionOf(brief), /^c1-/)
  assert.equal(coverVersionOf(brief), coverVersionOf({ ...brief }))
  assert.notEqual(coverVersionOf(brief), coverVersionOf({ ...brief, selectedTitle: 1 }))
  assert.notEqual(
    coverVersionOf(brief),
    coverVersionOf({ ...brief, coverLines: [{ role: 'title', text: '改了', fromSource: false }] }),
  )
  assert.equal(coverVersionOf(null), '')
})

test('candidate titles drop counts that are not in the content', () => {
  assert.deepEqual(sanitizeCandidateTitles(['6个冷知识，第5条别急着试', '水在真空里先沸腾再结冰?'], null), [
    '冷知识，别急着试',
    '水在真空里先沸腾再结冰?',
  ])
  assert.deepEqual(sanitizeCandidateTitles(['6个冷知识，第5条别急着试'], 6), ['6个冷知识，第5条别急着试'])
  assert.deepEqual(sanitizeCandidateTitles(['6个冷知识，第5条别急着试'], 3), ['3个冷知识，别急着试'])
})

test('titles are grounded in facts extracted from the note', () => {
  const facts = extractFacts([
    '1. 水在真空里先沸腾再结冰',
    '2. 蜂蜜放三千年也能吃',
    '3. 章鱼有三颗心脏',
    '500 风油精',
    'Stomach Size',
  ])
  assert.deepEqual(facts, ['水在真空里先沸腾再结冰', '蜂蜜放三千年也能吃', '章鱼有三颗心脏'])

  const titles = groundCoverTitles(['爱收藏冷知识的人，这集别错过', '水在真空里先沸腾再结冰?'], facts)
  assert.ok(!titles.some((title) => title.includes('爱收藏')))
  assert.ok(titles.some((title) => title.includes('水在真空里')))
  assert.ok(titles.length >= 1)

  // 没有事实可引用时保持原样，不额外编造。
  assert.deepEqual(groundCoverTitles(['原样'], []), ['原样'])
})
