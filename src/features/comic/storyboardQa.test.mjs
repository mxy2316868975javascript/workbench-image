import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyPerformanceFix,
  diffStoryboard,
  mergeScanIssues,
  scanStoryboardRules,
  storyboardHash,
  summarizeScan,
} from './storyboardQa.ts'

const panel = (overrides = {}) => ({
  headline: '标题',
  scene: '场景',
  action: '动作',
  expression: '表情',
  shot: '中景',
  composition: '构图',
  props: '道具',
  ...overrides,
})

const page = (pageId, first = {}, second = {}) => ({
  pageId,
  panels: [panel(first), panel(second)],
})

const plan = (id, beatIds = ['b1']) => ({ id, title: id, goal: '目标', beatIds })

const script = (overrides = {}) => ({
  source: '来源',
  brief: null,
  beats: [{ id: 'b1', summary: '转折', emotion: '紧张', purpose: 'turn' }],
  pagePlan: [plan('p1'), plan('p2')],
  storyboard: [page('p1'), page('p2')],
  ...overrides,
})

test('空分镜返回一个 error', () => {
  const issues = scanStoryboardRules(script({ storyboard: [] }))
  assert.equal(issues.length, 1)
  assert.equal(issues[0].code, 'empty-storyboard')
  assert.equal(issues[0].severity, 'error')
})

test('页数和页面规划不一致时给提醒', () => {
  const issues = scanStoryboardRules(script({ storyboard: [page('p1')] }))
  assert.ok(issues.some((item) => item.code === 'plan-page-count' && item.severity === 'warn'))
})

test('缺标题/场景是 error，缺表演字段是 fix', () => {
  const issues = scanStoryboardRules(
    script({
      storyboard: [
        page('p1', { headline: '', scene: '' }, { action: '', expression: '', shot: '', composition: '', props: '' }),
        page('p2'),
      ],
    }),
  )
  assert.ok(issues.some((item) => item.code === 'missing-headline' && item.severity === 'error'))
  assert.ok(issues.some((item) => item.code === 'missing-scene' && item.severity === 'error'))
  assert.ok(issues.some((item) => item.code === 'missing-action' && item.severity === 'fix'))
  assert.ok(issues.some((item) => item.code === 'missing-expression' && item.severity === 'fix'))
  assert.ok(issues.some((item) => item.code === 'missing-shot' && item.severity === 'fix'))
})

test('连续重复动作/表情和连续同景别会提示', () => {
  const repeated = { headline: '标题', scene: '场景', action: '抬手', expression: '平静', shot: '中景' }
  const issues = scanStoryboardRules(
    script({
      storyboard: [page('p1', repeated, repeated), page('p2', repeated, repeated)],
    }),
  )
  assert.ok(issues.some((item) => item.code === 'repeat-action' && item.severity === 'fix'))
  assert.ok(issues.some((item) => item.code === 'repeat-expression' && item.severity === 'fix'))
  assert.ok(issues.some((item) => item.code === 'repeat-shot' && item.severity === 'fix'))
})

test('标题过长和节拍未覆盖只提醒，不自动修正', () => {
  const issues = scanStoryboardRules(
    script({
      beats: [
        { id: 'b1', summary: '第一拍', emotion: '紧张', purpose: 'turn' },
        { id: 'b2', summary: '第二拍', emotion: '释然', purpose: 'cta' },
      ],
      pagePlan: [plan('p1', ['b1']), plan('p2', ['b1'])],
      storyboard: [page('p1', { headline: '这是一个非常非常非常非常长的标题需要压到安全区以内' }), page('p2')],
    }),
  )
  assert.ok(issues.some((item) => item.code === 'headline-too-long' && item.severity === 'warn'))
  assert.ok(issues.some((item) => item.code === 'beat-uncovered-b2' && item.severity === 'warn'))
})

test('applyPerformanceFix 永远保留标题和场景，空值不覆盖', () => {
  const before = [page('p1', { headline: '旧标题', scene: '旧场景', action: '旧动作', props: '旧道具' })]
  const fixed = [
    page('p1', {
      headline: '新标题',
      scene: '新场景',
      action: '新动作',
      expression: '新表情',
      shot: '近景',
      composition: '',
      props: '',
    }),
  ]
  const result = applyPerformanceFix(before, fixed)
  assert.equal(result[0].panels[0].headline, '旧标题')
  assert.equal(result[0].panels[0].scene, '旧场景')
  assert.equal(result[0].panels[0].action, '新动作')
  assert.equal(result[0].panels[0].expression, '新表情')
  assert.equal(result[0].panels[0].shot, '近景')
  assert.equal(result[0].panels[0].composition, '构图')
  assert.equal(result[0].panels[0].props, '旧道具')
})

test('applyPerformanceFix 对缺失页/缺失格保持原样', () => {
  const before = [page('p1'), page('p2')]
  assert.equal(applyPerformanceFix(before, [])[0], before[0])
  const partial = [{ pageId: 'p1', panels: [panel({ action: '新动作' })] }]
  const result = applyPerformanceFix(before, partial)
  assert.equal(result[0].panels[0].action, '新动作')
  assert.equal(result[0].panels[1].action, '动作')
  assert.equal(result[1].panels[0].action, '动作')
})

test('diffStoryboard 只返回变化字段', () => {
  const before = [page('p1', { headline: '旧标题', action: '旧动作' })]
  const after = [page('p1', { headline: '新标题', action: '新动作' })]
  const diff = diffStoryboard(before, after)
  assert.deepEqual(
    diff.map((item) => `${item.pageId}:${item.slot}:${item.field}`),
    ['p1:0:headline', 'p1:0:action'],
  )
})

test('mergeScanIssues 去重，并把非表演字段的 fix 降级为 warn', () => {
  const ruleIssues = [
    {
      id: 'p1-0-missing-action',
      pageId: 'p1',
      slot: 0,
      severity: 'fix',
      code: 'missing-action',
      field: 'action',
      message: '第 1 页上格：动作没填。',
      suggestion: null,
    },
  ]
  const modelIssues = [
    {
      id: 'p1-0-missing-action',
      pageId: 'p1',
      slot: 0,
      severity: 'fix',
      code: 'missing-action',
      field: 'action',
      message: '第 1 页上格：动作没填。',
      suggestion: '补一个抬手的动作。',
    },
    {
      id: 'p1-0-headline',
      pageId: 'p1',
      slot: 0,
      severity: 'fix',
      code: 'headline-weak',
      field: 'headline',
      message: '第 1 页上格：标题太弱。',
      suggestion: '换一句更具体的。',
    },
  ]
  const merged = mergeScanIssues(ruleIssues, modelIssues)
  assert.equal(merged.find((item) => item.code === 'missing-action')?.suggestion, '补一个抬手的动作。')
  assert.equal(merged.find((item) => item.code === 'headline-weak')?.severity, 'warn')
})

test('summarizeScan 统计并生成摘要', () => {
  const summary = summarizeScan([
    { id: 'a', pageId: 'p1', slot: 0, severity: 'error', code: 'a', field: null, message: 'a', suggestion: null },
    { id: 'b', pageId: 'p1', slot: 0, severity: 'fix', code: 'b', field: 'action', message: 'b', suggestion: null },
    { id: 'c', pageId: 'p1', slot: 1, severity: 'warn', code: 'c', field: null, message: 'c', suggestion: null },
  ])
  assert.deepEqual(summary, { errors: 1, fixes: 1, warnings: 1, text: '1 个阻断项 · 1 项可自动修正 · 1 项提醒' })
  assert.equal(summarizeScan([]).text, '未发现问题')
})

test('storyboardHash 随内容变化', () => {
  const before = [page('p1')]
  const after = [page('p1', { action: '新动作' })]
  assert.notEqual(storyboardHash(before), storyboardHash(after))
  assert.equal(storyboardHash(before), storyboardHash([page('p1')]))
})
