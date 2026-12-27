import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const { fallbackBriefs, fallbackPanelBrief, normalizePanelBrief, parsePanelBriefs } = await import('./briefs.ts')

const panels = [
  { index: 0, top: '心理学上有一个真相', bottom: '只要你把该做的事情做了' },
  { index: 1, top: '上格二', bottom: '下格二' },
]

test('旧草稿的字符串分镜迁移成 description', () => {
  const brief = normalizePanelBrief('  海豚站在木桌前  ')
  assert.deepEqual(brief, { description: '海豚站在木桌前', expression: '', action: '', gesture: '' })
})

test('新分镜对象保留四项并去掉空白', () => {
  const brief = normalizePanelBrief({
    description: ' 角色摊开书页 ',
    expression: ' 笃定 ',
    action: ' 举手 ',
    gesture: ' 指向上方 ',
    extra: '忽略',
  })
  assert.deepEqual(brief, { description: '角色摊开书页', expression: '笃定', action: '举手', gesture: '指向上方' })
})

test('空值或非法值回退到默认分镜', () => {
  assert.deepEqual(normalizePanelBrief(null), fallbackPanelBrief())
  assert.deepEqual(normalizePanelBrief({}), fallbackPanelBrief())
  assert.deepEqual(normalizePanelBrief(['x']), fallbackPanelBrief())
})

test('解析模型返回的分镜数组并补齐缺项', () => {
  const raw = JSON.stringify([
    {
      index: 0,
      top: { description: '上格画面', expression: '惊讶', action: '后退一步', gesture: '捂嘴' },
      bottom: { description: '下格画面', expression: '笃定', action: '摊手', gesture: '握拳' },
    },
  ])
  const briefs = parsePanelBriefs(raw, panels)
  assert.equal(briefs.length, 2)
  assert.equal(briefs[0]?.top.expression, '惊讶')
  assert.equal(briefs[0]?.bottom.gesture, '握拳')
  assert.deepEqual(briefs[1]?.top, fallbackPanelBrief())
})

test('兼容 items 包装与旧版字符串字段', () => {
  const raw = `\`\`\`json
{"items":[{"index":1,"top":"旧上格","bottom":{"description":"新下格","expression":"平静","action":"坐着","gesture":"托腮"}}]}
\`\`\``
  const briefs = parsePanelBriefs(raw, panels)
  assert.equal(briefs[1]?.top.description, '旧上格')
  assert.equal(briefs[1]?.top.expression, '')
  assert.equal(briefs[1]?.bottom.gesture, '托腮')
})

test('兜底分镜覆盖所有图片', () => {
  const briefs = fallbackBriefs(panels)
  assert.equal(briefs.length, 2)
  assert.ok(briefs.every((item) => item.top.description && item.bottom.gesture))
})
