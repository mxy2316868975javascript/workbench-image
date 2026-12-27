import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  buildPlatformEntries,
  buildPlatformsJson,
  buildPlatformsMarkdown,
  DOMESTIC_PLATFORM_IDS,
  fallbackCoverPlan,
  fallbackPublishPlan,
  normalizeCoverPlan,
  normalizePlatformCopy,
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
    assert.ok(item.tags.length >= spec.tagMin && item.tags.length <= spec.tagMax, spec.id)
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
  assert.equal(item.tags.length, 12)
  assert.ok(item.tags.every((tag) => tag.startsWith('#') && !tag.includes(' ')))
  assert.equal(new Set(item.tags).size, item.tags.length)
})

test('平台文案归一化：标签不足补到下限，空对象走兜底', () => {
  const sparse = fakeXhs({ tags: ['#心理学'], body: '', primaryTitle: '' })
  assert.equal(sparse.tags.length, 10)
  assert.ok(sparse.body.length > 0)
  assert.equal(sparse.primaryTitle, sparse.titles[0].text)
  const empty = normalizePlatformCopy(null, platformSpec('instagram'), copy, source)
  assert.equal(empty.platform, 'instagram')
  assert.equal(empty.language, 'en')
  assert.ok(empty.tags.length >= 8 && empty.tags.length <= 15)
  assert.ok(empty.titles.length >= 3)
})

test('封面方案归一化：标题限 12 字，缺项兜底', () => {
  const cover = normalizeCoverPlan(
    {
      title: '「真正让人内耗的从来不是做事本身」',
      subtitle: '别再逼自己了',
      expression: '委屈',
      action: '抱膝坐在书堆旁',
      gesture: '指向标题',
      props: ['沙漏', '指南针', '', 3],
      composition: '角色居中',
      ctrReason: '反差',
    },
    copy,
  )
  assert.equal(cover.title.length, 12)
  assert.equal(cover.subtitle, '别再逼自己了')
  assert.deepEqual(cover.props, ['沙漏', '指南针'])
  const fallback = fallbackCoverPlan(copy)
  assert.equal(fallback.title, '心理学上有一个真相')
  assert.ok(fallback.expression && fallback.action && fallback.gesture && fallback.ctrReason)
  assert.equal(normalizeCoverPlan({ title: '' }, copy).title, '心理学上有一个真相')
})

test('发布产物：Markdown / JSON / 每平台文件 / 复制文本', () => {
  const { platforms, cover } = fallbackPublishPlan(copy, source)
  const plan = {
    platforms,
    cover,
    activePlatform: 'xhs',
    generatedAt: '2026-12-27T00:00:00.000Z',
    model: 'gpt-5.4',
    warnings: [],
  }
  const markdown = buildPlatformsMarkdown(plan)
  assert.ok(markdown.includes('## 封面方案'))
  assert.ok(markdown.includes('## 小红书（xhs · 中文）'))
  assert.ok(markdown.includes('## Instagram（instagram · 英文）'))
  assert.ok(markdown.includes('### 标题候选'))
  const json = JSON.parse(buildPlatformsJson(plan))
  assert.equal(json.format, 'workbench-redraw-publish')
  assert.equal(Object.keys(json.platforms).length, 9)
  const entries = buildPlatformEntries(plan)
  assert.equal(entries.length, 27)
  assert.ok(entries.some((entry) => entry.path === 'publish/xhs/title.txt'))
  assert.ok(entries.some((entry) => entry.path === 'publish/instagram/tags.txt'))
  const text = platformPublishText(platforms.xhs)
  assert.ok(text.includes(platforms.xhs.primaryTitle))
  assert.ok(text.includes(platforms.xhs.tags.join(' ')))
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
