import assert from 'node:assert/strict'
import test from 'node:test'

const { REDRAW_TIMELINE_STEPS, deriveRedrawTimeline } = await import('./timeline.ts')

const base = {
  parsing: false,
  ocrBusy: false,
  briefBusy: false,
  characterLoading: false,
  publishBusy: false,
  tagBusy: false,
  generating: false,
  generatingDone: 0,
  generatingTotal: 0,
  composing: false,
  exporting: false,
  copy: [],
  briefs: [],
  characterRefs: [],
  stylePrompt: '复古图鉴',
  publish: null,
  manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
  composed: {},
  composedQa: {},
  history: [],
  historyId: 'h1',
}

const copy = [
  { index: 0, top: '上', bottom: '下' },
  { index: 1, top: '上二', bottom: '下二' },
]
const briefs = [
  {
    index: 0,
    top: { description: 'a', expression: '', action: '', gesture: '' },
    bottom: { description: 'b', expression: '', action: '', gesture: '' },
  },
  {
    index: 1,
    top: { description: 'c', expression: '', action: '', gesture: '' },
    bottom: { description: 'd', expression: '', action: '', gesture: '' },
  },
]
const allManual = { copy: true, character: true, leak: true, visual: true, publish: true }
const cleanQa = { issues: [], width: 1080, height: 1408, border: { ok: true }, titles: [] }

test('8 步时间轴定义完整且卡片 id 唯一', () => {
  assert.equal(REDRAW_TIMELINE_STEPS.length, 8)
  assert.deepEqual(
    REDRAW_TIMELINE_STEPS.map((step) => step.id),
    ['source', 'copy', 'character', 'style', 'publish', 'generate', 'qa', 'export'],
  )
  assert.equal(new Set(REDRAW_TIMELINE_STEPS.map((step) => step.cardId)).size, 8)
})

test('空白工作流激活 01 内容来源', () => {
  const state = deriveRedrawTimeline(base)
  assert.equal(state.activeId, 'source')
  assert.equal(state.activeIndex, 0)
  assert.equal(state.progress, 0)
  assert.equal(state.allDone, false)
  assert.equal(state.steps[0]?.status, 'active')
  assert.equal(state.steps[0]?.detail, '待输入链接')
})

test('一句话来源的 01 详情显示来自一句话', () => {
  const state = deriveRedrawTimeline({ ...base, question: '为什么越睡越累？', copy })
  assert.equal(state.steps[0]?.detail, '来自一句话')
})

test('按完成度依次推进：文案→形象→生成→质检→导出', () => {
  const withCopy = deriveRedrawTimeline({ ...base, copy, briefs })
  assert.equal(withCopy.activeId, 'character')
  assert.equal(withCopy.activeIndex, 2)
  assert.equal(withCopy.steps[0]?.status, 'done')
  assert.equal(withCopy.steps[1]?.status, 'done')
  assert.equal(withCopy.steps[1]?.detail, '2 组文案')
  assert.ok(Math.abs(withCopy.progress - 2 / 7) < 1e-9)

  const publish = { platforms: {}, cover: {}, activePlatform: 'xhs', generatedAt: '', model: 'm', warnings: [] }
  const readyToGenerate = deriveRedrawTimeline({
    ...base,
    copy,
    briefs,
    characterRefs: ['ref'],
    publish,
  })
  assert.equal(readyToGenerate.activeId, 'generate')
  assert.equal(readyToGenerate.steps[2]?.status, 'done')
  assert.equal(readyToGenerate.steps[3]?.status, 'done')
  assert.equal(readyToGenerate.steps[5]?.detail, '0/2 张已合成')

  const withPartial = deriveRedrawTimeline({
    ...base,
    copy,
    briefs,
    characterRefs: ['ref'],
    publish,
    composed: { 0: 'data:image/png;base64,a' },
    composedQa: { 0: cleanQa },
  })
  assert.equal(withPartial.activeId, 'qa')
  assert.equal(withPartial.steps[5]?.detail, '1/2 张已合成')
  assert.equal(withPartial.steps[6]?.detail, '人工 0/5')

  const withQaIssues = deriveRedrawTimeline({
    ...base,
    copy,
    briefs,
    characterRefs: ['ref'],
    publish,
    composed: { 0: 'x' },
    composedQa: { 0: { ...cleanQa, issues: ['标题异常'] } },
    manualQa: allManual,
  })
  assert.equal(withQaIssues.activeId, 'qa')
  assert.equal(withQaIssues.steps[6]?.detail, '自动 QA 有问题')

  const readyToExport = deriveRedrawTimeline({
    ...base,
    copy,
    briefs,
    characterRefs: ['ref'],
    publish,
    composed: { 0: 'x' },
    composedQa: { 0: cleanQa },
    manualQa: allManual,
  })
  assert.equal(readyToExport.activeId, 'export')
  assert.equal(readyToExport.steps[6]?.status, 'done')
  assert.equal(readyToExport.steps[7]?.status, 'active')
  assert.equal(readyToExport.steps[7]?.detail, '待导出')

  const allDone = deriveRedrawTimeline({
    ...base,
    copy,
    briefs,
    characterRefs: ['ref'],
    publish,
    composed: { 0: 'x' },
    composedQa: { 0: cleanQa },
    manualQa: allManual,
    history: [
      {
        id: 'h1',
        lastExport: { filename: 'a.zip', exportedAt: '2026-12-28T00:00:00.000Z' },
      },
    ],
  })
  assert.equal(allDone.allDone, true)
  assert.equal(allDone.progress, 1)
  assert.ok(allDone.steps.every((step) => step.status === 'done'))
  assert.equal(allDone.steps[7]?.detail, '已导出')
})

test('忙碌状态覆盖当前步骤并显示进度', () => {
  const parsing = deriveRedrawTimeline({ ...base, parsing: true })
  assert.equal(parsing.activeId, 'source')
  assert.equal(parsing.steps[0]?.status, 'busy')
  assert.equal(parsing.steps[0]?.detail, '解析中…')

  const briefBusy = deriveRedrawTimeline({ ...base, copy, parsing: true, briefBusy: true })
  assert.equal(briefBusy.activeId, 'copy')
  assert.equal(briefBusy.steps[1]?.status, 'busy')
  assert.equal(briefBusy.steps[1]?.detail, '生成分镜中…')

  const tagBusy = deriveRedrawTimeline({ ...base, copy, briefs, tagBusy: true })
  assert.equal(tagBusy.activeId, 'publish')
  assert.equal(tagBusy.steps[4]?.status, 'busy')

  const generating = deriveRedrawTimeline({
    ...base,
    copy,
    briefs,
    characterRefs: ['ref'],
    generating: true,
    generatingDone: 1,
    generatingTotal: 4,
  })
  assert.equal(generating.activeId, 'generate')
  assert.equal(generating.steps[5]?.status, 'busy')
  assert.equal(generating.steps[5]?.detail, '1/4 格生成中…')

  const exporting = deriveRedrawTimeline({ ...base, copy, briefs, characterRefs: ['ref'], exporting: true })
  assert.equal(exporting.activeId, 'export')
  assert.equal(exporting.steps[7]?.status, 'busy')
})
