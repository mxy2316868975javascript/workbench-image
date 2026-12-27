import assert from 'node:assert/strict'
import test from 'node:test'
import {
  countEpisodeFacts,
  coverLineTitleOf,
  coverTitleOf,
  editCoverLine,
  extractFacts,
  groundCoverTitles,
  mergeCoverLines,
  parseCoverBrief,
  preferredOriginalCoverTitle,
  sanitizeCandidateTitles,
  visibleCoverLines,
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
  assert.deepEqual(brief.tags, ['冷知识', '生活常识', '涨知识', '人体冷知识'])
  assert.equal(brief.selectedTitle, null)
  assert.equal(brief.includeIssue, false)
  assert.equal(brief.coverVisual, '章鱼、键盘、熊猫、橘子')
})

test('visibleCoverLines hides badge by default and keeps stored coverLines', () => {
  const brief = parseCoverBrief(
    JSON.stringify({
      titles: ['标题一'],
      coverLine: '标题一',
      coverLines: [
        { role: 'title', text: '标题一' },
        { role: 'series', text: '系列名' },
        { role: 'badge', text: '第一集' },
      ],
      coverVisual: '画面',
      hook: '开头',
      caption: ['正文'],
      cta: '结尾',
      tags: ['#冷知识'],
    }),
  )
  assert.equal(brief.includeIssue, false)
  assert.deepEqual(
    visibleCoverLines(brief).map((line) => `${line.role}:${line.text}`),
    ['title:标题一', 'series:系列名'],
  )
  // 隐藏期数不删除 stored coverLines 里的 badge 备份。
  assert.deepEqual(
    brief.coverLines.map((line) => `${line.role}:${line.text}`),
    ['title:标题一', 'series:系列名', 'badge:第一集'],
  )
  assert.deepEqual(
    visibleCoverLines({ ...brief, includeIssue: true }).map((line) => `${line.role}:${line.text}`),
    ['title:标题一', 'series:系列名', 'badge:第一集'],
  )
  assert.deepEqual(visibleCoverLines(null), [])
})

test('keeps one series/volume line but never trusts the model count or subtitle role', () => {
  const lines = mergeCoverLines(
    [{ role: 'title', text: '50个反常识冷知识', fromSource: false }],
    ['500个生活冷知识（第一集）', '500 Life Facts · Volume 1', '原创作者：@图解万物', '第 22 条我赌你不知道'],
    '50个反常识冷知识',
  )
  const texts = lines.map((line) => line.text)
  assert.equal(texts[0], '反常识冷知识')
  assert.ok(texts.includes('500个生活冷知识（第一集）'))
  // 中英文结构行同属系列角色，只留一条；不再产生 subtitle 行。
  assert.ok(!texts.includes('500 Life Facts · Volume 1'))
  assert.ok(!lines.some((line) => line.role === 'subtitle'))
  // 没有从正文数出条数时，不显示「本期 N 条」。
  assert.ok(!texts.some((text) => text.includes('本期')))
  assert.ok(!texts.some((text) => text.includes('图解万物')))
  assert.ok(lines.some((line) => line.fromSource))
  assert.ok(lines.length <= 4)
})

test('default cover uses the original cover title and keeps its English subtitle', () => {
  const sourceLines = ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV']
  const title = preferredOriginalCoverTitle(sourceLines)
  assert.equal(title, '500个生活冷知识(第四集)')
  assert.equal(preferredOriginalCoverTitle(['500 Life Trivia · Volume IV']), '')
  const lines = mergeCoverLines([{ role: 'title', text: title, fromSource: false }], sourceLines, title, {
    preserveTitleCount: true,
  })
  assert.deepEqual(
    lines.map((line) => line.text),
    ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV'],
  )
})

test('keeps series and translates subtitle even when it adds no new numbers', () => {
  const lines = mergeCoverLines(
    [{ role: 'title', text: '生活冷知识', fromSource: false }],
    ['500 Life Facts · Volume 1'],
    '生活冷知识',
  )
  assert.deepEqual(
    lines.map((line) => line.text),
    ['生活冷知识', '500 Life Facts · Volume 1'],
  )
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
  assert.deepEqual(texts, ['风油精能口服？这些冷知识太反常识', '500个生活冷知识(第二集)', '第二集'])
  assert.equal(lines.filter((line) => line.role === 'series').length, 1)
})

test('never adds 本期N条 even when numbered facts can be counted', () => {
  assert.equal(countEpisodeFacts(['1. 忘忧草是黄花菜', '2. 雪莲不是莲', '3. 章鱼有三颗心脏']), 3)
  assert.equal(countEpisodeFacts(['500 风油精', 'Stomach Size', '第一集']), null)
  assert.equal(countEpisodeFacts(['1. 只有一条']), null)

  const lines = mergeCoverLines(
    [
      { role: 'title', text: '这些冷知识', fromSource: false },
      { role: 'badge', text: '第二集 · 本期5条', fromSource: false },
    ],
    ['500个生活冷知识(第二集)', '本期5条'],
    '这些冷知识',
  )
  const texts = lines.map((line) => line.text)
  assert.ok(!texts.some((text) => /本期\s*\d+\s*[条个]/.test(text)))
  assert.ok(texts.includes('第二集'))
})

test('parseCoverBrief strips 本期N条 from model output', () => {
  const brief = parseCoverBrief(
    JSON.stringify({
      titles: ['第一条标题', '第二条标题'],
      coverLine: '本期21条',
      coverLines: [
        { role: 'title', text: '重写的主标题' },
        { role: 'badge', text: '第二集 · 本期21条' },
        { role: 'series', text: '本期21条' },
      ],
      coverVisual: '画面',
      hook: '开头',
      caption: ['第一段'],
      cta: '结尾',
      tags: ['冷知识'],
    }),
  )
  assert.ok(!brief.coverLines.some((line) => /本期/.test(line.text)))
  assert.deepEqual(
    brief.coverLines.map((line) => `${line.role}:${line.text}`),
    ['title:重写的主标题', 'badge:第二集'],
  )
  assert.equal(brief.coverLine, '重写的主标题')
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

test('rejects overlong title candidates and keeps only the 4 core tags', () => {
  const base = {
    titles: ['一二三四五六七八九十一二三四五六七八九十超出'],
    coverLines: [{ role: 'title', text: '标题' }],
    coverVisual: '画面',
    hook: '钩子',
    caption: ['正文'],
    cta: '结尾',
    tags: Array.from({ length: 12 }, (_, index) => `标签${index}`),
  }
  assert.throws(() => parseCoverBrief(JSON.stringify(base)), /超过 20/)
  const parsed = parseCoverBrief(JSON.stringify({ ...base, titles: ['正常标题'] }))
  assert.equal(parsed.tags.length, 4)
})

test('editing title line clamps to 20 characters', () => {
  const brief = parseCoverBrief(
    JSON.stringify({
      titles: ['正常标题'],
      coverLines: [{ role: 'title', text: '正常标题' }],
      coverVisual: '画面',
      hook: '钩子',
      caption: ['正文'],
      cta: '结尾',
      tags: ['标签'],
    }),
  )
  const selected = { ...brief, selectedTitle: 0 }
  const edited = editCoverLine(selected, 0, '一二三四五六七八九十一二三四五六七八九十超出')
  assert.equal(Array.from(edited.coverLines[0].text).length, 20)
  assert.equal(Array.from(edited.titles[0]).length, 20)
  // 默认不选标题时编辑主标题行只改封面文字，不改候选标题列表。
  const unselected = editCoverLine(brief, 0, '只用原标题')
  assert.equal(unselected.selectedTitle, null)
  assert.equal(unselected.titles[0], '正常标题')
  assert.equal(unselected.coverLines[0]?.text, '只用原标题')
})

test('rejects a truncated brief so the model call can retry', () => {
  const partial = JSON.stringify({
    titles: ['标题一', '标题二'],
    coverLines: [{ role: 'title', text: '标题一' }],
  })
  assert.throws(() => parseCoverBrief(partial), /封面建议不完整/)
})

test('strips hashtags from cover titles and moves them into tags', () => {
  const brief = parseCoverBrief(
    JSON.stringify({
      titles: ['第4集 | 500个生活冷知识第四集。#冷知识 #冷知识科普 #科普 #图解万物'],
      coverLine: '#冷知识',
      coverLines: [
        { role: 'title', text: '第4集 | 500个生活冷知识第四集。 #冷知识' },
        { role: 'series', text: '500个生活冷知识 #科普' },
      ],
      coverVisual: '画面',
      hook: '开头 #冷知识',
      caption: ['正文 #科普', '第二段'],
      cta: '关注 #图解万物',
      tags: ['#冷知识', '冷知识科普'],
    }),
  )
  assert.deepEqual(brief.titles, ['第4集 | 500个生活冷知识第四集。'])
  assert.ok(!brief.hook.includes('#'))
  assert.deepEqual(brief.caption, ['正文', '第二段'])
  assert.ok(!brief.cta.includes('#'))
  assert.deepEqual(brief.tags, ['冷知识', '冷知识科普', '科普', '图解万物'])
  assert.deepEqual(
    brief.coverLines.map((line) => line.text),
    ['500个生活冷知识'],
  )
  assert.equal(coverLineTitleOf(null, '第4集 | 500个生活冷知识第四集。#冷知识'), '第4集 | 500个生活冷知识第四集。')
})

test('drops hashtag metadata lines and repeated title lines from cover text', () => {
  const parsed = parseCoverBrief(
    JSON.stringify({
      titles: ['500个生活冷知识(第三集)'],
      coverLine: '#冷知识 #冷知识科普',
      coverLines: [
        { role: 'title', text: '500个生活冷知识(第三集)' },
        { role: 'subtitle', text: '第3集 | 500个生活冷知识第三集. #冷知识 #冷知识科普 #科普 #趣味科普' },
        { role: 'subtitle', text: '500 Life Curiosities · Volume III' },
      ],
      coverVisual: '新的画面方案',
      hook: '开头',
      caption: ['正文第一段'],
      cta: '结尾',
      tags: ['冷知识'],
    }),
  )
  assert.deepEqual(
    parsed.coverLines.map((line) => line.text),
    ['生活冷知识(第三集)'],
  )
  assert.equal(parsed.coverLine, '生活冷知识(第三集)')

  const lines = mergeCoverLines(
    [{ role: 'title', text: '生活冷知识(第三集)', fromSource: false }],
    [
      '第3集 | 500个生活冷知识第三集. #冷知识 #冷知识科普 #科普 #趣味科普',
      '生活冷知识(第三集)',
      '500 Life Facts · Volume III',
    ],
    '生活冷知识(第三集)',
  )
  const texts = lines.map((line) => line.text)
  assert.ok(!texts.some((text) => text.includes('#')))
  assert.equal(texts.filter((text) => text.includes('生活冷知识')).length, 1)
  assert.ok(texts.includes('500 Life Facts · Volume III'))

  const deduped = mergeCoverLines(
    [
      { role: 'title', text: '什么动物不能洗澡？因为鸡不可湿', fromSource: false },
      { role: 'subtitle', text: '什么动物不能洗澡?', fromSource: false },
    ],
    [],
    '什么动物不能洗澡？因为鸡不可湿',
  )
  assert.deepEqual(
    deduped.map((line) => line.text),
    ['什么动物不能洗澡？因为鸡不可湿'],
  )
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
  assert.notEqual(coverVersionOf(brief), coverVersionOf(brief, 'two-panel'))
  assert.notEqual(coverVersionOf(brief), coverVersionOf({ ...brief, includeIssue: true }))
  assert.equal(coverVersionOf(brief), coverVersionOf({ ...brief, includeIssue: false }))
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

test('selected title wins over the model cover title and stays synced after edits', () => {
  const merged = mergeCoverLines(
    [
      { role: 'title', text: '模型写的另一条标题', fromSource: false },
      { role: 'badge', text: '第二集', fromSource: false },
    ],
    ['500个生活冷知识(第二集)'],
    '选中的标题',
  )
  assert.equal(merged.find((line) => line.role === 'title')?.text, '选中的标题')

  const brief = {
    titles: ['标题一', '标题二', '标题三'],
    coverLine: '标题一',
    coverLines: [{ role: 'title', text: '标题一', fromSource: false }],
    coverVisual: '主体',
    hook: '',
    caption: [],
    cta: '',
    tags: [],
    selectedTitle: 1,
  }
  assert.equal(coverTitleOf(brief), '标题二')
  const edited = editCoverLine(brief, 0, '改过的标题')
  assert.deepEqual(edited.titles, ['标题一', '改过的标题', '标题三'])
  assert.equal(coverTitleOf(edited), '改过的标题')
  // 标题行清空时交付回退到当前候选，不会留下空标题。
  const blank = editCoverLine(brief, 0, '  ')
  assert.deepEqual(blank.titles, ['标题一', '标题二', '标题三'])
  assert.equal(coverTitleOf(blank), '标题二')
  assert.equal(coverTitleOf({ ...brief, coverLines: [] }), '标题二')
  assert.equal(coverTitleOf({ ...brief, titles: [] }), '标题一')
  assert.equal(coverTitleOf(null), '')
  // 显式不选标题：交付标题留空给交付层回退原标题，封面主标题行优先用封面自己的标题行。
  const noSelection = { ...brief, selectedTitle: null }
  assert.equal(coverTitleOf(noSelection), '')
  assert.equal(coverLineTitleOf(noSelection, '原标题就是这条'), '标题一')
  assert.equal(coverLineTitleOf({ ...noSelection, coverLines: [] }, '原标题就是这条'), '原标题就是这条')
  assert.equal(coverLineTitleOf(brief, '原标题就是这条'), '标题二')
  assert.equal(coverLineTitleOf(null, '原标题就是这条'), '原标题就是这条')
})

test('keeps the original episode-prefixed title and drops subtitle lines when used as main title', () => {
  const merged = mergeCoverLines(
    [
      { role: 'series', text: '500个生活冷知识(第四集)', fromSource: true },
      { role: 'subtitle', text: '500 Life Trivia · Volume IV', fromSource: true },
      { role: 'badge', text: '本期50条', fromSource: false },
    ],
    ['500个生活冷知识(第四集)', '500 Life Trivia · Volume IV'],
    '第4集 | 500个生活冷知识第四集。',
  )
  assert.deepEqual(
    merged.map((line) => `${line.role}:${line.text}`),
    ['title:第4集 | 500个生活冷知识第四集。', 'series:500 Life Trivia · Volume IV'],
  )
  assert.ok(!merged.some((line) => line.role === 'subtitle'))
})

test('rejects publish body over 100 chars and allows empty cta', () => {
  const base = {
    titles: ['标题一'],
    coverLines: [{ role: 'title', text: '标题一' }],
    coverVisual: '画面',
    hook: '开头',
    cta: '结尾',
    tags: ['冷知识'],
  }
  const ok = parseCoverBrief(
    JSON.stringify({
      ...base,
      hook: '**开头**',
      caption: ['- 要点一', '- 要点二', '- 要点三'],
      cta: '',
    }),
  )
  assert.equal(ok.hook, '开头')
  assert.deepEqual(ok.caption, ['要点一', '要点二', '要点三'])
  assert.equal(ok.cta, '')

  assert.throws(
    () => parseCoverBrief(JSON.stringify({ ...base, caption: ['字'.repeat(60), '字'.repeat(60)] })),
    /发布正文.*超过 100 字上限/,
  )
})

test('keeps model core tags first and fills only missing slots from other fields', () => {
  const base = {
    coverLines: [{ role: 'title', text: '标题' }],
    coverVisual: '画面',
    hook: '钩子',
    caption: ['正文'],
  }
  const filled = parseCoverBrief(
    JSON.stringify({
      ...base,
      titles: ['标题 #补位一 #补位二 #多余'],
      tags: ['核心一', '核心二'],
    }),
  )
  assert.deepEqual(filled.tags, ['核心一', '核心二', '补位一', '补位二'])

  const modelFour = parseCoverBrief(
    JSON.stringify({
      ...base,
      titles: ['标题 #一条 #二条'],
      tags: ['核心一', '核心二', '核心三', '核心四', '多余五'],
    }),
  )
  assert.deepEqual(modelFour.tags, ['核心一', '核心二', '核心三', '核心四'])
})
