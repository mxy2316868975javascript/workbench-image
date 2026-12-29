import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const {
  buildSeriesPlan,
  fallbackSeriesPlan,
  formatNeighborCards,
  formatSeriesPlanForCard,
  formatSeriesPlanForPrompt,
  isLegacySeriesCard,
  isLegacySeriesPlan,
  isNoCompanionText,
  normalizeSeriesPlan,
  parseSeriesPlanJson,
  seriesPlanSummary,
} = await import('./series-plan.ts')

const panels = [
  { index: 0, top: '为什么越睡越累', bottom: '因为你一直在想明天的事' },
  { index: 1, top: '先做五分钟', bottom: '行动会带来确定感' },
  { index: 2, top: '别急着变好', bottom: '先允许自己慢下来' },
  { index: 3, top: '把今天过完', bottom: '就已经很好了' },
]

test('降级系列规划覆盖全部卡片并带上下格节拍、对比轴与道具母题', () => {
  const plan = fallbackSeriesPlan(panels)
  assert.equal(plan.model, '本地兜底规划')
  assert.equal(plan.cards.length, 4)
  assert.deepEqual(
    plan.cards.map((card) => card.index),
    [0, 1, 2, 3],
  )
  assert.ok(plan.cards.every((card) => card.beatTop && card.beatBottom))
  assert.ok(new Set(plan.cards.map((card) => card.contrastAxis)).size >= 3)
  assert.ok(plan.cards.every((card) => card.propMotif && card.companion))
  assert.ok(plan.cards.every((card) => !card.scene && !card.shot && !card.lighting))
  assert.ok(plan.visualConcept && plan.palette && plan.recurringMotifs.length > 0)
})

test('归一化系列规划：读取新字段、裁剪长度并补齐缺失卡片', () => {
  const plan = normalizeSeriesPlan(
    {
      visualConcept: ' 一整组窗边日常 ',
      palette: ' 暖赭、米白、灰蓝 ',
      recurringMotifs: [' 陶罐 ', '', 3, '窗棂', '贝壳', '纸页', '多余'],
      cards: [
        {
          index: 1,
          beatTop: `  ${'建立场景'.repeat(40)}  `,
          beatBottom: ' 揭晓答案 ',
          contrastAxis: ' 暗-明 ',
          propMotif: ' 陶罐与干叶 ',
          companion: ' 小水滴精灵（帮手）：扶着陶罐 ',
        },
        { index: 99, beatTop: '不存在的卡片' },
        'bad',
      ],
    },
    panels,
  )
  assert.equal(plan.visualConcept, '一整组窗边日常')
  assert.equal(plan.palette, '暖赭、米白、灰蓝')
  assert.deepEqual(plan.recurringMotifs, ['陶罐', '窗棂', '贝壳', '纸页', '多余'])
  assert.equal(plan.cards.length, 4)
  const second = plan.cards[1]
  assert.equal(second.beatTop.length, 90)
  assert.equal(second.beatBottom, '揭晓答案')
  assert.equal(second.contrastAxis, '暗-明')
  assert.equal(second.propMotif, '陶罐与干叶')
  assert.equal(second.companion, '小水滴精灵（帮手）：扶着陶罐')
  const fallback = fallbackSeriesPlan(panels)
  assert.equal(normalizeSeriesPlan(null, panels).cards[0].beatTop, fallback.cards[0].beatTop)
})

test('解析系列规划 JSON：缺少 cards 或非对象时报错', () => {
  const raw = JSON.stringify({
    visualConcept: '整组概念',
    palette: '暖赭、米白、灰蓝',
    recurringMotifs: ['贝壳'],
    cards: [
      {
        index: 0,
        beatTop: '建立：角色在窗边停下',
        beatBottom: '揭晓：角色转身举起贝壳',
        contrastAxis: '近-远',
        propMotif: '贝壳与托盘',
        companion: '无额外配角',
      },
    ],
  })
  const plan = parseSeriesPlanJson(raw, panels)
  assert.equal(plan.cards.length, 4)
  assert.equal(plan.cards[0].beatTop, '建立：角色在窗边停下')
  assert.equal(plan.cards[0].contrastAxis, '近-远')
  assert.throws(() => parseSeriesPlanJson('{}', panels), /缺少 cards/)
  assert.throws(() => parseSeriesPlanJson('[]', panels), /不是 JSON 对象/)
})

test('系列规划摘要与单卡上下文包含整组概念、上下格节拍与对比轴', () => {
  const plan = fallbackSeriesPlan(panels)
  const summary = seriesPlanSummary(plan)
  assert.ok(summary.includes(`整组视觉概念：${plan.visualConcept}`))
  assert.ok(summary.includes(`整组色调：${plan.palette}`))
  assert.ok(summary.includes(plan.recurringMotifs.join('、')))
  const cardText = formatSeriesPlanForCard(plan, 1)
  assert.ok(cardText.includes('本张上格节拍：'))
  assert.ok(cardText.includes('本张下格节拍：'))
  assert.ok(cardText.includes('本张对比轴：'))
  assert.ok(cardText.includes('本张道具母题：'))
  assert.ok(cardText.includes('本张配角安排：'))
  const neighborText = formatNeighborCards(plan, 1)
  assert.ok(neighborText.includes('相邻#1'))
  assert.ok(neighborText.includes('相邻#3'))
  assert.equal(seriesPlanSummary(null), '')
  assert.equal(formatSeriesPlanForCard(null, 0), '')
  assert.equal(formatNeighborCards(null, 1), '')
})

test('未配置文本模型时 buildSeriesPlan 返回降级规划与警告', async () => {
  const result = await buildSeriesPlan({
    panels,
    source: null,
    character: '豚啵啵',
    style: '复古博物图鉴',
  })
  assert.equal(result.plan.cards.length, 4)
  assert.equal(result.plan.model, '本地兜底规划')
  assert.ok(result.warnings.some((warning) => warning.includes('未配置文本模型')))
})

test('系列规划配角节奏：允许时约 65% 卡有配角，禁止时全部无配角', () => {
  const allowed = fallbackSeriesPlan(panels)
  const companions = allowed.cards.filter((card) => !isNoCompanionText(card.companion)).length
  assert.equal(companions, 3)
  const forbidden = fallbackSeriesPlan(panels, { companionAllowed: false })
  assert.ok(forbidden.cards.every((card) => isNoCompanionText(card.companion)))
  const promptText = formatSeriesPlanForPrompt(allowed)
  assert.ok(promptText.includes('上格节拍：'))
  assert.ok(promptText.includes('对比轴：'))
  assert.ok(promptText.includes('配角安排：'))
})

test('系列规划提示词可按卡片下标裁剪', () => {
  const plan = fallbackSeriesPlan(panels)
  const filtered = formatSeriesPlanForPrompt(plan, [0, 1])
  assert.ok(filtered.includes(seriesPlanSummary(plan)))
  assert.ok(filtered.includes(`#1 上格节拍：${plan.cards[0].beatTop}`))
  assert.ok(!filtered.includes(`#4 上格节拍：${plan.cards[3].beatTop}`))
})

test('旧版规划迁移：保留旧字段只读展示、派生节拍并标记 legacy', () => {
  const plan = normalizeSeriesPlan(
    {
      cards: [
        {
          index: 0,
          scene: '旧场景',
          landmark: '旧地标',
          foreground: '前景桌沿',
          emotionBeat: '好奇',
          storyAction: '指向桌面',
          propMotif: '陶罐与书',
          characterChange: '戴围巾、沾面粉',
          companion: '小水滴精灵（帮手）：扶着陶罐',
        },
      ],
    },
    panels,
    { companionAllowed: false },
  )
  assert.equal(
    plan.cards.every((card) => isNoCompanionText(card.companion)),
    true,
  )
  const first = plan.cards[0]
  assert.equal(first.landmark, '旧地标')
  assert.equal(first.beatTop, '好奇')
  assert.equal(first.beatBottom, '指向桌面')
  assert.equal(isLegacySeriesCard(first), true)
  assert.equal(isLegacySeriesPlan(plan), true)
  const second = plan.cards[1]
  assert.ok(second.beatTop && second.beatBottom && second.contrastAxis)
  assert.equal(isLegacySeriesCard(second), false)
  const cardText = formatSeriesPlanForCard(plan, 0)
  assert.ok(cardText.includes('本张旧版场景：旧场景'))
  assert.ok(cardText.includes('本张旧版地标：旧地标'))
})

test('新规划卡片不带旧版字段，不标记 legacy', () => {
  const plan = fallbackSeriesPlan(panels)
  assert.equal(isLegacySeriesPlan(plan), false)
  assert.equal(
    plan.cards.every((card) => !isLegacySeriesCard(card)),
    true,
  )
})

test('无配角文案判断忽略尾部标点', () => {
  assert.equal(isNoCompanionText('无额外配角。'), true)
  assert.equal(isNoCompanionText('无额外配角！'), true)
  assert.equal(isNoCompanionText('小水滴精灵（帮手）'), false)
})
