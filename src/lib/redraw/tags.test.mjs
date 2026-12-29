import assert from 'node:assert/strict'
import test from 'node:test'

const {
  TAG_TIER_LABELS,
  TAG_TIER_ORDER,
  applySeriesTagToCopy,
  buildTagOptimizationPrompt,
  deriveSeriesTags,
  describeTagTierRules,
  fallbackTagItems,
  normalizeTag,
  normalizeTagItems,
  parseTagResponse,
  syncTagItems,
  tagTierRules,
} = await import('./tags.ts')

const copy = [
  { index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' },
  { index: 1, top: '其实你只是被困在还没开始里', bottom: '大脑分不清拖延的痛苦和事情的困难' },
  { index: 2, top: '所以你不是累，你是悬着', bottom: '真正让人内耗的从来不是做事本身' },
  { index: 3, top: '先做五分钟，恐惧就会让路', bottom: '情绪不会消失，只会转移' },
]
const briefs = [
  {
    index: 0,
    top: { description: '角色站在奇珍柜前', expression: '沉思', action: '俯身端详', gesture: '托腮' },
    bottom: { description: '角色伏在木桌前', expression: '专注', action: '低头书写', gesture: '按住纸角' },
  },
]
const source = {
  platform: 'xhs',
  url: 'https://xhslink.com/o/demo',
  resolvedUrl: '',
  contentId: 'demo',
  title: '心理学上有一个真相',
  author: '作者',
  authorId: '',
  publishedAt: '',
  stats: {},
  tags: ['心理学', '内耗', '日常'],
  caption: '你以为你在担心结果，其实你只是被困在还没开始里。',
  imageUrls: [],
  coverUrl: '',
  videoUrl: '',
}

const zhSpec = { id: 'xhs', label: '小红书', language: 'zh', tagMin: 3, tagMax: 3 }
const enSpec = { id: 'tiktok', label: 'TikTok', language: 'en', tagMin: 3, tagMax: 3 }

test('标签规范化：去空格、补 #、英文小写且只允许英文数字下划线', () => {
  assert.equal(normalizeTag('  心理学 ', 'zh'), '#心理学')
  assert.equal(normalizeTag('## 内耗', 'zh'), '#内耗')
  assert.equal(normalizeTag('#OverThinking', 'en'), '#overthinking')
  assert.equal(normalizeTag('#情绪管理', 'en'), '')
  assert.equal(normalizeTag('#self-growth', 'en'), '')
  assert.equal(normalizeTag('', 'zh'), '')
  assert.equal(normalizeTag(`#${'a'.repeat(31)}`, 'en'), '')
})

test('平台分层规则统一为恰好 3 个：核心 1 + 方法 1 + 系列 1', () => {
  assert.deepEqual(TAG_TIER_ORDER, ['core', 'niche', 'method', 'series'])
  assert.deepEqual(TAG_TIER_LABELS, { core: '核心', niche: '精准', method: '方法', series: '系列' })
  assert.equal(tagTierRules('xhs').core.max, 1)
  assert.equal(tagTierRules('xhs').niche.max, 0)
  assert.equal(tagTierRules('xhs').method.max, 1)
  assert.equal(tagTierRules('xhs').series.min, 1)
  assert.ok(describeTagTierRules('xhs').includes('核心 1 个'))
  assert.ok(describeTagTierRules('xhs').includes('方法 1 个'))
  assert.ok(describeTagTierRules('xhs').includes('系列 1 个'))
  assert.equal(describeTagTierRules('instagram').includes('精准'), false)
  assert.ok(describeTagTierRules('unknown').includes('系列 1 个'))
})

test('normalizeTagItems：分层、去重、系列固定、原笔记标注、数量裁剪', () => {
  const items = normalizeTagItems(
    [
      { tag: '#心理学', tier: 'core', reason: '核心大词' },
      '#内耗',
      { tag: '#拖延症', tier: '痛点', reason: '拖延精准词' },
      { tag: '#先做五分钟', tier: 'method', reason: '五分钟方法' },
      { tag: '#停止内耗', tier: 'weird', reason: '' },
      { tag: '#错误系列', tier: 'series', reason: '模型写错系列' },
      { tag: '#心理学', tier: 'niche', reason: '重复' },
      { tag: '#焦虑', tier: 'niche', reason: '焦虑情绪' },
      { tag: '#成年人的崩溃', tier: 'niche', reason: '崩溃共鸣' },
      { tag: '#情绪管理', tier: 'core', reason: '情绪大词' },
      { tag: '#行动力', tier: 'method', reason: '行动结果' },
      { tag: '#心理科普', tier: 'method', reason: '科普属性' },
      { tag: '#自我成长', tier: 'niche', reason: '成长人群' },
      { tag: '#情绪稳定', tier: 'method', reason: '方法结果' },
      { tag: '#多余标签', tier: 'niche', reason: '应该被裁掉' },
    ],
    { spec: zhSpec, seriesTag: '#心理学上有一个真相', sourceTags: ['心理学', '内耗'] },
  )
  assert.equal(items.length, 3)
  assert.equal(new Set(items.map((item) => item.tag)).size, 3)
  assert.deepEqual(
    items.map((item) => item.tier),
    ['core', 'method', 'series'],
  )
  const series = items.filter((item) => item.tier === 'series')
  assert.equal(series.length, 1)
  assert.equal(series[0].tag, '#心理学上有一个真相')
  assert.equal(items[items.length - 1].tier, 'series')
  assert.equal(items.find((item) => item.tag === '#心理学').tier, 'core')
  assert.equal(items.find((item) => item.tag === '#心理学').fromSource, true)
  assert.equal(
    items.some((item) => item.tier === 'niche'),
    false,
  )
  assert.ok(items.every((item) => item.reason.length > 0))
  assert.equal(
    items.some((item) => item.tag === '#错误系列'),
    false,
  )
})

test('normalizeTagItems：不足下限自动补齐，空输入也能给出合法标签', () => {
  const sparse = normalizeTagItems(['#心理学'], {
    spec: zhSpec,
    seriesTag: '#心理学上有一个真相',
    sourceTags: ['心理学'],
  })
  assert.equal(sparse.length, 3)
  assert.deepEqual(
    sparse.map((item) => item.tier),
    ['core', 'method', 'series'],
  )
  assert.equal(sparse[sparse.length - 1].tag, '#心理学上有一个真相')
  const empty = normalizeTagItems(null, { spec: enSpec, seriesTag: '#psychologytruths' })
  assert.equal(empty.length, 3)
  assert.deepEqual(
    empty.map((item) => item.tier),
    ['core', 'method', 'series'],
  )
  assert.ok(empty.every((item) => /^#[a-z0-9_]+$/.test(item.tag)))
  assert.equal(empty[empty.length - 1].tag, '#psychologytruths')
})

test('syncTagItems：保留已有元数据并为旧标签补“原有标签”', () => {
  const items = syncTagItems(
    ['#心理学', '#内耗', '#新标签'],
    [{ tag: '#心理学', tier: 'core', reason: '核心大词', fromSource: true }],
    'zh',
  )
  assert.deepEqual(items, [
    { tag: '#心理学', tier: 'core', reason: '核心大词', fromSource: true },
    { tag: '#内耗', tier: 'niche', reason: '原有标签' },
    { tag: '#新标签', tier: 'niche', reason: '原有标签' },
  ])
  assert.deepEqual(
    items.map((item) => item.tag),
    ['#心理学', '#内耗', '#新标签'],
  )
})

test('deriveSeriesTags：中文取来源标题/首格文案，英文兜底', () => {
  assert.deepEqual(deriveSeriesTags(copy, source), { zh: '#心理学上有一个真相', en: '#psychologytruths' })
  const long = [{ index: 0, top: '这是一个非常非常长的标题不能作为系列标签使用', bottom: '' }]
  assert.equal(deriveSeriesTags(long, null).zh, '#心理成长笔记')
  const shortTop = [{ index: 0, top: '停止内耗', bottom: '' }]
  assert.equal(
    deriveSeriesTags(shortTop, { ...source, title: '一个超过十二个字的非常长的来源标题啊啊啊' }).zh,
    '#停止内耗',
  )
})

test('fallbackTagItems：按平台语言生成恰好 3 个（核心+方法+系列）并保留相关原笔记标签', () => {
  const xhs = fallbackTagItems({ spec: zhSpec, copy, briefs, source, seriesTag: '#心理学上有一个真相' })
  assert.equal(xhs.length, 3)
  assert.deepEqual(
    xhs.map((item) => item.tier),
    ['core', 'method', 'series'],
  )
  assert.equal(xhs[xhs.length - 1].tag, '#心理学上有一个真相')
  assert.equal(xhs[xhs.length - 1].tier, 'series')
  assert.ok(xhs.some((item) => item.tag === '#心理学' && item.fromSource === true && item.tier === 'core'))
  assert.equal(
    xhs.some((item) => item.tag === '#日常'),
    false,
  )
  assert.ok(xhs.some((item) => item.tier === 'method' && item.reason))
  assert.equal(new Set(xhs.map((item) => item.tag)).size, xhs.length)

  const tiktok = fallbackTagItems({ spec: enSpec, copy, briefs, source, seriesTag: '#psychologytruths' })
  assert.equal(tiktok.length, 3)
  assert.ok(tiktok.every((item) => /^#[a-z0-9_]+$/.test(item.tag)))
  assert.equal(tiktok[tiktok.length - 1].tag, '#psychologytruths')

  const instagramSpec = { id: 'instagram', language: 'en', tagMin: 3, tagMax: 3 }
  const ig = fallbackTagItems({ spec: instagramSpec, copy, briefs, source, seriesTag: '#psychologytruths' })
  assert.equal(ig.length, 3)
  const baijia = fallbackTagItems({
    spec: { id: 'baijiahao', language: 'zh', tagMin: 3, tagMax: 3 },
    copy,
    briefs,
    source,
    seriesTag: '#心理学上有一个真相',
  })
  assert.equal(baijia.length, 3)
})

test('applySeriesTagToCopy：替换系列标签并同步旧标签元数据，不超上限', () => {
  const legacy = {
    language: 'zh',
    tags: ['#心理学', '#内耗', '#情绪管理'],
    tagItems: undefined,
  }
  const next = applySeriesTagToCopy(legacy, zhSpec, '#心理学上有一个真相')
  assert.ok(next.tags.includes('#心理学上有一个真相'))
  assert.ok(next.tags.includes('#心理学'))
  assert.equal(next.tagItems.length, 3)
  assert.equal(next.tags.length, 3)
  assert.equal(next.tagItems[next.tagItems.length - 1].tier, 'series')
  assert.equal(next.tags[next.tags.length - 1], '#心理学上有一个真相')
  assert.ok(next.tags.length <= zhSpec.tagMax)

  const fullTags = Array.from({ length: 12 }, (_, index) => `#标签${index + 1}`)
  fullTags[0] = '#心理学上有一个真相'
  const replaced = applySeriesTagToCopy(
    {
      language: 'zh',
      tags: fullTags,
      tagItems: fullTags.map((tag, index) => ({ tag, tier: index === 0 ? 'series' : 'niche', reason: 'x' })),
    },
    zhSpec,
    '#新系列',
  )
  assert.equal(replaced.tags.length, 3)
  assert.equal(replaced.tags.includes('#心理学上有一个真相'), false)
  assert.equal(replaced.tags[replaced.tags.length - 1], '#新系列')
  assert.equal(replaced.tagItems.filter((item) => item.tier === 'series').length, 1)
})

test('parseTagResponse：解析模型分层标签，固定系列标签并区分单/多语言', () => {
  const raw = JSON.stringify({
    seriesTags: { zh: '#模型系列', en: '#model_series' },
    platforms: {
      xhs: {
        tags: [
          { tag: '心理学', tier: 'core', reason: '核心主题', fromSource: true },
          { tag: '内耗', tier: 'niche', reason: '精准痛点', fromSource: true },
          { tag: '先做五分钟', tier: 'method', reason: '具体方法' },
        ],
      },
      tiktok: {
        tags: [
          { tag: '#Psychology', tier: 'core', reason: 'broad topic' },
          { tag: '#overthinking', tier: 'niche', reason: 'niche pain' },
          { tag: '#takeaction', tier: 'method', reason: 'action' },
        ],
      },
    },
  })
  const both = parseTagResponse(raw, [zhSpec, enSpec], { copy, briefs, source })
  assert.equal(both.seriesTags.zh, '#模型系列')
  assert.equal(both.seriesTags.en, '#model_series')
  assert.equal(both.platforms.xhs.tags.length, 3)
  assert.equal(both.platforms.xhs.tags[both.platforms.xhs.tags.length - 1], '#模型系列')
  assert.ok(
    both.platforms.xhs.tagItems.some((item) => item.tag === '#心理学' && item.tier === 'core' && item.fromSource),
  )
  assert.ok(both.platforms.xhs.tagItems.some((item) => item.tag === '#先做五分钟' && item.tier === 'method'))
  assert.equal(both.platforms.tiktok.tags.length, 3)
  assert.equal(both.platforms.tiktok.tags[both.platforms.tiktok.tags.length - 1], '#model_series')

  const single = parseTagResponse(raw, [zhSpec], {
    copy,
    briefs,
    source,
    currentSeries: { zh: '#已编辑系列', en: '#keep_me' },
  })
  assert.deepEqual(single.seriesTags, { zh: '#已编辑系列' })
  assert.equal(single.platforms.xhs.tags[single.platforms.xhs.tags.length - 1], '#已编辑系列')
  assert.equal(single.platforms.tiktok, undefined)

  assert.throws(() => parseTagResponse('not json at all', [enSpec], { copy, briefs, source }), /话题标签/)
  const empty = parseTagResponse('{}', [enSpec], { copy, briefs, source })
  assert.equal(empty.platforms.tiktok.tags.length, 3)
  assert.equal(empty.platforms.tiktok.tags[empty.platforms.tiktok.tags.length - 1], '#psychologytruths')
})

test('buildTagOptimizationPrompt：包含平台分层规则、当前标题正文、原笔记标签与只改标签约束', () => {
  const prompt = buildTagOptimizationPrompt({
    specs: [
      { ...zhSpec, currentTitle: '你不是累，是悬着', currentBody: '正文内容', currentTags: ['#旧标签'] },
      { ...enSpec, currentTitle: 'Start in 5 minutes', currentBody: 'English body', currentTags: ['#old'] },
    ],
    copy,
    briefs,
    source,
    seriesTags: { zh: '#心理学上有一个真相' },
  })
  assert.ok(prompt.includes('只优化话题标签，不要改写标题和正文'))
  assert.ok(prompt.includes('核心 1 个'))
  assert.ok(prompt.includes('固定恰好 3 个'))
  assert.ok(prompt.includes('你不是累，是悬着'))
  assert.ok(prompt.includes('Start in 5 minutes'))
  assert.ok(prompt.includes('心理学、内耗、日常'))
  assert.ok(prompt.includes('#心理学上有一个真相'))
  assert.ok(prompt.includes('"fromSource":false'))
  assert.ok(prompt.includes('seriesTags'))
})
