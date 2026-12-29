import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  buildCoverPlanJson,
  buildPlatformEntries,
  buildPlatformsJson,
  buildPlatformsMarkdown,
  DOMESTIC_PLATFORM_IDS,
  fallbackCoverPlan,
  fallbackPublishPlan,
  normalizeCoverPlan,
  normalizePlatformCopy,
  optimizePlatformTags,
  OVERSEAS_PLATFORM_IDS,
  platformPublishText,
  platformSpec,
  PUBLISH_PLATFORM_IDS,
  PUBLISH_PLATFORMS,
} = await import('./publish.ts')

const copy = [{ index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' }]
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
  tags: ['心理学', '内耗'],
  caption: '',
  imageUrls: [],
  coverUrl: '',
  videoUrl: '',
}

test('9 个平台：国内 6 个中文，海外 3 个英文', () => {
  assert.equal(PUBLISH_PLATFORMS.length, 9)
  assert.equal(DOMESTIC_PLATFORM_IDS.length, 6)
  assert.deepEqual(OVERSEAS_PLATFORM_IDS, ['tiktok', 'facebook', 'instagram'])
  assert.deepEqual(PUBLISH_PLATFORM_IDS.slice(0, 6), ['xhs', 'douyin', 'kuaishou', 'shipinhao', 'baijiahao', 'toutiao'])
  assert.equal(platformSpec('xhs').titleMax, 20)
  assert.equal(platformSpec('tiktok').language, 'en')
})

test('兜底发布文案满足各平台上限与标签数量', () => {
  const plan = fallbackPublishPlan(copy, source)
  for (const spec of PUBLISH_PLATFORMS) {
    const item = plan.platforms[spec.id]
    assert.ok(item, spec.id)
    assert.equal(item.language, spec.language)
    assert.ok(item.titles.length >= 3 && item.titles.length <= 5, spec.id)
    assert.ok(item.primaryTitle.length > 0 && item.primaryTitle.length <= spec.titleMax, spec.id)
    assert.ok(item.body.length > 0 && item.body.length <= spec.bodyMax, spec.id)
    assert.equal(item.tags.length, 3, spec.id)
    assert.ok(
      item.tags.every((tag) => tag.startsWith('#') && !/\s/.test(tag)),
      spec.id,
    )
    assert.ok(
      item.titles.every((title) => title.text.length <= spec.titleMax),
      spec.id,
    )
  }
  assert.ok(plan.platforms.xhs.tags.includes('#心理学'))
  assert.ok(plan.platforms.tiktok.primaryTitle.startsWith('The psychology'))
  assert.deepEqual(plan.seriesTag, { zh: '#心理学上有一个真相', en: '#psychologytruths' })
  const xhs = plan.platforms.xhs
  assert.ok(xhs.tagItems?.length)
  assert.equal(xhs.tagItems?.length, xhs.tags.length)
  assert.equal(xhs.tagItems?.[xhs.tagItems.length - 1].tier, 'series')
  assert.equal(xhs.tagItems?.[xhs.tagItems.length - 1].tag, plan.seriesTag.zh)
  assert.ok(xhs.tagItems?.some((item) => item.tag === '#心理学' && item.tier === 'core' && item.fromSource === true))
  const tiktok = plan.platforms.tiktok
  assert.ok(tiktok.tagItems?.every((item) => /^#[a-z0-9_]+$/.test(item.tag)))
  assert.equal(tiktok.tagItems?.[tiktok.tagItems.length - 1].tag, plan.seriesTag.en)
})

function fakeXhs(overrides) {
  const spec = platformSpec('xhs')
  const base = {
    titles: [
      { text: '一二三四五六七八九十一二三四五六七八九十超出', type: '反常识', reason: '钩子', score: 120 },
      { text: '候选二', type: '痛点', reason: '', score: 'bad' },
      '候选三',
      { title: '候选四', type: '共鸣', score: 70 },
    ],
    primaryTitle: '  心理学上有一个真相，真的不是标题党啊太长了  ',
    body: '正'.repeat(spec.bodyMax + 50),
    tags: [
      '#心理学',
      '心理学',
      '#内耗',
      '#内耗',
      ' #情绪管理 ',
      '',
      '标签五',
      '标签六',
      '标签七',
      '标签八',
      '标签九',
      '标签十',
      '标签十一',
      '标签十二',
      '标签十三',
    ],
  }
  return normalizePlatformCopy({ ...base, ...overrides }, spec, copy, source)
}

test('平台文案归一化：标题截断、分数收敛、标签去重补齐裁剪', () => {
  const item = fakeXhs({})
  assert.equal(item.titles.length, 4)
  assert.equal(item.titles[0].text.length, 20)
  assert.equal(item.titles[0].score, 100)
  assert.equal(item.titles[1].score, 80)
  assert.equal(item.titles[2].type, '通用')
  assert.equal(item.titles[3].type, '共鸣')
  assert.equal(item.primaryTitle.length, 20)
  assert.equal(item.body.length, 300)
  assert.equal(item.tags.length, 3)
  assert.ok(item.tags.every((tag) => tag.startsWith('#') && !tag.includes(' ')))
  assert.equal(new Set(item.tags).size, item.tags.length)
})

test('平台文案归一化：标签不足补到下限，空对象走兜底', () => {
  const sparse = fakeXhs({ tags: ['#心理学'], body: '', primaryTitle: '' })
  assert.equal(sparse.tags.length, 3)
  assert.equal(sparse.tagItems?.length, 3)
  assert.ok(sparse.body.length > 0)
  assert.equal(sparse.primaryTitle, sparse.titles[0].text)
  const empty = normalizePlatformCopy(null, platformSpec('instagram'), copy, source)
  assert.equal(empty.platform, 'instagram')
  assert.equal(empty.language, 'en')
  assert.equal(empty.tags.length, 3)
  assert.ok(empty.titles.length >= 3)
  assert.ok(empty.tagItems?.every((item) => /^#[a-z0-9_]+$/.test(item.tag)))
})

test('平台文案归一化：对象标签保留分层/理由/原笔记，系列标签固定排末位', () => {
  const item = normalizePlatformCopy(
    {
      titles: ['你不是累，是悬着'],
      primaryTitle: '你不是累，是悬着',
      body: '正文内容',
      tags: [
        { tag: '心理学', tier: 'core', reason: '核心主题词' },
        { tag: '#内耗', tier: 'niche', reason: '精准痛点', fromSource: true },
        { tag: '#先做五分钟', tier: 'method', reason: '具体方法' },
        { tag: '#模型系列', tier: 'series', reason: '模型系列' },
      ],
    },
    platformSpec('xhs'),
    copy,
    source,
    '#心理学上有一个真相',
  )
  assert.equal(item.tagItems?.length, 3)
  assert.equal(item.tagItems?.[item.tagItems.length - 1].tag, '#心理学上有一个真相')
  assert.equal(item.tagItems?.[item.tagItems.length - 1].tier, 'series')
  const core = item.tagItems?.find((tag) => tag.tag === '#心理学')
  assert.equal(core?.tier, 'core')
  assert.equal(core?.reason, '核心主题词')
  assert.equal(core?.fromSource, true)
  const method = item.tagItems?.find((tag) => tag.tag === '#先做五分钟')
  assert.equal(method?.tier, 'method')
  assert.equal(method?.reason, '具体方法')
  assert.equal(item.tags.includes('#模型系列'), false)
})

test('封面方案归一化：保留完整标题，缺项兜底', () => {
  const cover = normalizeCoverPlan(
    {
      title: '「真正让人内耗的从来不是做事本身」',
      expression: '委屈',
      action: '抱膝坐在书堆旁',
      gesture: '指向标题',
      props: ['沙漏', '指南针', '', 3],
      composition: '角色居中',
      ctrReason: '反差',
    },
    copy,
  )
  assert.equal(cover.title, '「真正让人内耗的从来不是做事本身」')
  assert.equal('subtitle' in cover, false)
  assert.deepEqual(cover.props, ['沙漏', '指南针'])
  assert.ok(cover.scene && cover.lighting && cover.layers && cover.staging)
  const fallback = fallbackCoverPlan(copy)
  assert.equal(fallback.title, '心理学上有一个真相')
  assert.ok(fallback.expression && fallback.action && fallback.gesture && fallback.ctrReason)
  assert.deepEqual(fallback.props, [])
  assert.ok(fallback.scene && fallback.lighting && fallback.layers && fallback.staging)
  assert.equal(normalizeCoverPlan({ title: '' }, copy).title, '心理学上有一个真相')
})

test('封面标题支持长问题且锁定标题优先、原样保留', () => {
  const longTitle = '盘点那些一年一度的网红美食，你吃过几个？'
  const normalized = normalizeCoverPlan({ title: longTitle }, copy)
  assert.equal(normalized.title, longTitle)
  const locked = normalizeCoverPlan({ title: '模型改写标题' }, copy, longTitle)
  assert.equal(locked.title, longTitle)
  const fallback = fallbackCoverPlan(copy, undefined, longTitle)
  assert.equal(fallback.title, longTitle)
  const publishFallback = fallbackPublishPlan(copy, source, undefined, undefined, longTitle)
  assert.equal(publishFallback.cover.title, longTitle)
})

test('封面方案归一化保留场景/光影/层次/造型并接入系列规划', async () => {
  const { fallbackSeriesPlan } = await import('./series-plan.ts')
  const plan = fallbackSeriesPlan(copy)
  const cover = normalizeCoverPlan(
    {
      title: '标题',
      scene: '  旧木窗边的小书桌  ',
      lighting: ' 左侧暖黄侧光 ',
      layers: ' 前景桌沿遮挡，中景角色，背景窗棂 ',
      staging: ' 围巾沾着水珠 ',
    },
    copy,
  )
  assert.equal(cover.scene, '旧木窗边的小书桌')
  assert.equal(cover.lighting, '左侧暖黄侧光')
  assert.equal(cover.layers, '前景桌沿遮挡，中景角色，背景窗棂')
  assert.equal(cover.staging, '围巾沾着水珠')

  const fromPlan = fallbackCoverPlan(copy, plan)
  assert.ok(fromPlan.scene)
  assert.ok(fromPlan.lighting)
  assert.ok(fromPlan.staging)
  assert.equal(fromPlan.emotionBeat, plan.cards[0].beatTop)
})

test('旧封面方案携带 subtitle 时归一化与封面 JSON 均彻底移除', () => {
  const cover = normalizeCoverPlan({ title: '旧封面', subtitle: '旧副标题', expression: '平静' }, copy)
  assert.equal('subtitle' in cover, false)
  assert.equal(cover.title, '旧封面')
  assert.equal(buildCoverPlanJson(cover).includes('subtitle'), false)
  assert.equal(buildCoverPlanJson(cover).includes('旧副标题'), false)
})

test('发布产物：Markdown / JSON / 每平台文件 / 复制文本', () => {
  const { platforms, cover, seriesTag } = fallbackPublishPlan(copy, source)
  const plan = {
    platforms,
    cover,
    seriesTag,
    activePlatform: 'xhs',
    generatedAt: '2026-12-27T00:00:00.000Z',
    model: 'gpt-5.4',
    warnings: [],
  }
  const markdown = buildPlatformsMarkdown(plan)
  assert.ok(markdown.includes('## 封面方案'))
  assert.ok(!markdown.includes('封面副标题'))
  assert.ok(!markdown.includes('subtitle'))
  assert.ok(markdown.includes('## 小红书（xhs · 中文）'))
  assert.ok(markdown.includes('## Instagram（instagram · 英文）'))
  assert.ok(markdown.includes('### 标题候选'))
  assert.ok(markdown.includes('## 系列标签'))
  assert.ok(markdown.includes('#### 标签分层与理由'))
  assert.ok(markdown.includes('（原笔记标签）'))
  const json = JSON.parse(buildPlatformsJson(plan))
  assert.equal(json.format, 'workbench-redraw-publish')
  assert.equal(json.version, 2)
  assert.equal('subtitle' in json.cover, false)
  assert.deepEqual(json.seriesTags, seriesTag)
  assert.equal(Object.keys(json.platforms).length, 9)
  assert.equal(json.platforms.xhs.tagItems.length, 3)
  assert.equal(json.platforms.xhs.tagItems[json.platforms.xhs.tagItems.length - 1].tier, 'series')
  const entries = buildPlatformEntries(plan)
  assert.equal(entries.length, 27)
  assert.ok(entries.some((entry) => entry.path === 'publish/xhs/title.txt'))
  assert.ok(entries.some((entry) => entry.path === 'publish/instagram/tags.txt'))
  const xhsTagsEntry = entries.find((entry) => entry.path === 'publish/xhs/tags.txt')
  assert.equal(xhsTagsEntry?.data, `${platforms.xhs.tags.join(' ')}\n`)
  const text = platformPublishText(platforms.xhs)
  assert.ok(text.includes(platforms.xhs.primaryTitle))
  assert.ok(text.includes(platforms.xhs.tags.join(' ')))
})

test('未配置文本模型时 optimizePlatformTags 走本地分层兜底且不改标题正文', async () => {
  const { platforms, cover, seriesTag } = fallbackPublishPlan(copy, source)
  const plan = {
    platforms,
    cover,
    seriesTag,
    activePlatform: 'xhs',
    generatedAt: '2026-12-27T00:00:00.000Z',
    model: 'm',
    warnings: [],
  }
  const single = await optimizePlatformTags({
    copy,
    briefs: [],
    source,
    publish: plan,
    platform: 'tiktok',
  })
  assert.ok(single.warnings.some((warning) => warning.includes('未配置文本模型')))
  assert.equal(single.platforms.xhs, undefined)
  assert.ok(single.platforms.tiktok?.tagItems.length)
  assert.equal(single.platforms.tiktok.tags.length, 3)
  assert.deepEqual(single.seriesTags, { en: '#psychologytruths' })

  const all = await optimizePlatformTags({ copy, briefs: [], source, publish: plan })
  assert.equal(Object.keys(all.platforms).length, 9)
  assert.deepEqual(all.seriesTags, seriesTag)
  for (const spec of PUBLISH_PLATFORMS) {
    const item = all.platforms[spec.id]
    assert.ok(item, spec.id)
    assert.equal(item.tags.length, 3, spec.id)
    assert.equal(item.tagItems.length, item.tags.length, spec.id)
    assert.equal(item.tagItems[item.tagItems.length - 1].tier, 'series', spec.id)
  }
})

test('正文超长时在句末或词边界截断，不硬切单词', () => {
  const enSentence = 'Stop waiting to feel ready and start with five minutes today. '
  const en = normalizePlatformCopy(
    { titles: ['Start now'], primaryTitle: 'Start now', body: enSentence.repeat(5), tags: ['#a', '#b', '#c'] },
    platformSpec('tiktok'),
    copy,
    source,
  )
  assert.ok(en.body.length <= 150)
  assert.ok(en.body.endsWith('.') || en.body.endsWith('…'))
  assert.ok(!/\s[a-z]$/.test(en.body), en.body)

  const zhSentence = '你不是累，你是悬着。'
  const zh = normalizePlatformCopy(
    { titles: ['你不是累'], primaryTitle: '你不是累', body: zhSentence.repeat(80), tags: ['#心理学'] },
    platformSpec('xhs'),
    copy,
    source,
  )
  assert.ok(zh.body.length <= 300)
  assert.ok(zh.body.endsWith('。') || zh.body.endsWith('…'))
})

test('封面方案新字段：保留情绪/前景/人物变化/配角并接入系列首卡', async () => {
  const { fallbackSeriesPlan } = await import('./series-plan.ts')
  const cover = normalizeCoverPlan(
    {
      title: '封面',
      emotionBeat: '发现宝藏的惊喜',
      foreground: '左下角托盘边缘虚化',
      characterChange: '戴厨师帽、系围裙',
      companion: '小水滴精灵（帮手）：举着奶贝',
    },
    copy,
  )
  assert.equal(cover.emotionBeat, '发现宝藏的惊喜')
  assert.equal(cover.foreground, '左下角托盘边缘虚化')
  assert.equal(cover.characterChange, '戴厨师帽、系围裙')
  assert.equal(cover.companion, '小水滴精灵（帮手）：举着奶贝')
  const plan = fallbackSeriesPlan(copy)
  const fallback = fallbackCoverPlan(copy, plan)
  assert.equal(fallback.emotionBeat, plan.cards[0].beatTop)
  assert.ok(fallback.foreground)
  assert.ok(fallback.characterChange)
  assert.equal(fallback.companion, plan.cards[0].companion)
})
