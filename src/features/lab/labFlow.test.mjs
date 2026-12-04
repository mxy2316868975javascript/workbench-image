import assert from 'node:assert/strict'
import test from 'node:test'
import { createLabFlow, describeNode, formatDuration, labFlowReducer, runningSubstep } from './workflow/model.ts'

test('initial flow starts idle with pending substeps', () => {
  const flow = createLabFlow()
  assert.equal(flow.selected, 'source')
  assert.equal(flow.active, null)
  assert.equal(flow.nodes.source.status, 'idle')
  assert.deepEqual(
    flow.nodes.source.substeps.map((step) => step.status),
    ['pending', 'pending'],
  )
  assert.equal(flow.nodes.done.substeps.length, 0)
})

test('node start selects and activates the node', () => {
  const flow = labFlowReducer(createLabFlow(), { type: 'node/start', node: 'vision', at: 100 })
  assert.equal(flow.active, 'vision')
  assert.equal(flow.selected, 'vision')
  assert.equal(flow.nodes.vision.status, 'running')
  assert.equal(flow.nodes.vision.startedAt, 100)
})

test('substep progress and finish keep timings and counters', () => {
  let flow = labFlowReducer(createLabFlow(), { type: 'node/start', node: 'vision', at: 100 })
  flow = labFlowReducer(flow, { type: 'substep/start', node: 'vision', substep: 'recognize', at: 110 })
  flow = labFlowReducer(flow, {
    type: 'substep/progress',
    node: 'vision',
    substep: 'recognize',
    done: 3,
    total: 8,
    detail: '3/8 张',
  })
  assert.equal(runningSubstep(flow.nodes.vision)?.id, 'recognize')
  flow = labFlowReducer(flow, {
    type: 'substep/finish',
    node: 'vision',
    substep: 'recognize',
    status: 'success',
    detail: '8 张图',
    at: 200,
  })
  const step = flow.nodes.vision.substeps.find((item) => item.id === 'recognize')
  assert.equal(step?.status, 'success')
  assert.equal(step?.done, 3)
  assert.equal(step?.total, 8)
  assert.equal(step?.finishedAt, 200)
  assert.equal(runningSubstep(flow.nodes.vision), null)
})

test('finishing a node settles any running substep and clears active', () => {
  let flow = labFlowReducer(createLabFlow(), { type: 'node/start', node: 'content', at: 1 })
  flow = labFlowReducer(flow, { type: 'substep/start', node: 'content', substep: 'segments', at: 2 })
  flow = labFlowReducer(flow, { type: 'node/finish', node: 'content', status: 'success', at: 9 })
  assert.equal(flow.active, null)
  assert.equal(flow.nodes.content.status, 'success')
  assert.equal(flow.nodes.content.substeps.find((step) => step.id === 'segments')?.status, 'success')
  // 未启动的子步骤保持 pending，避免伪造完成。
  assert.equal(flow.nodes.content.substeps.find((step) => step.id === 'quality')?.status, 'pending')
})

test('node finish with error marks the running substep as error', () => {
  let flow = labFlowReducer(createLabFlow(), { type: 'node/start', node: 'storyboard', at: 1 })
  flow = labFlowReducer(flow, { type: 'substep/start', node: 'storyboard', substep: 'model', at: 2 })
  flow = labFlowReducer(flow, {
    type: 'node/finish',
    node: 'storyboard',
    status: 'error',
    error: '模型失败',
    at: 9,
  })
  assert.equal(flow.nodes.storyboard.status, 'error')
  assert.equal(flow.nodes.storyboard.error, '模型失败')
  assert.equal(flow.nodes.storyboard.substeps.find((step) => step.id === 'model')?.status, 'error')
  assert.equal(flow.active, null)
})

test('reset only touches requested nodes and keeps selection when possible', () => {
  let flow = labFlowReducer(createLabFlow(), { type: 'node/start', node: 'content', at: 1 })
  flow = labFlowReducer(flow, { type: 'node/finish', node: 'content', status: 'success', at: 2 })
  flow = labFlowReducer(flow, { type: 'node/select', node: 'content' })
  const next = labFlowReducer(flow, { type: 'node/reset', nodes: ['storyboard', 'save', 'done'] })
  assert.equal(next.nodes.content.status, 'success')
  assert.equal(next.selected, 'content')
  assert.equal(next.nodes.storyboard.status, 'idle')
})

test('flow reset returns to the source node', () => {
  let flow = labFlowReducer(createLabFlow(), { type: 'node/start', node: 'save', at: 1 })
  flow = labFlowReducer(flow, { type: 'flow/reset' })
  assert.equal(flow.selected, 'source')
  assert.equal(flow.active, null)
  assert.equal(flow.nodes.save.status, 'idle')
})

test('describeNode derives summaries from current data', () => {
  const base = {
    link: '',
    manualSource: false,
    note: null,
    vision: null,
    content: null,
    pages: 0,
    selectedCardName: null,
    selectedCandidateName: null,
    storyboard: null,
    projectName: null,
  }
  assert.equal(describeNode('source', base), '粘贴链接开始')
  assert.equal(
    describeNode('source', { ...base, link: 'https://xhslink.cn/a', note: { title: '标题', images: [1, 2] } }),
    '标题 · 2 张图',
  )
  assert.equal(describeNode('source', { ...base, manualSource: true }), '手动文案')
  assert.equal(
    describeNode('vision', {
      ...base,
      vision: {
        images: [{ textBlocks: [{}, {}] }, { textBlocks: [{}] }],
        warnings: ['第 2 张失败'],
      },
    }),
    '2 张图 · 3 段文字 · 1 个警告',
  )
  const content = {
    segments: [{ selected: true }, { selected: false }, { selected: true }],
    characters: [{ name: '主角' }],
  }
  assert.equal(describeNode('content', { ...base, content, pages: 4 }), '2/3 段选中 · 预计 4 页')
  assert.equal(describeNode('character', { ...base, content }), '1 个候选 · 可跳过')
  assert.equal(describeNode('character', { ...base, content: { ...content, characters: [] } }), '没有候选 · 可跳过')
  assert.equal(describeNode('character', { ...base, content, characterSkipped: true }), '让 AI 决定')
  assert.equal(describeNode('character', { ...base, content, selectedCardName: '阿岚' }), '角色卡：阿岚')
  assert.equal(describeNode('storyboard', { ...base, storyboard: { pages: 6, panels: 12 } }), '6 页 · 12 格')
  assert.equal(
    describeNode('storyboard', { ...base, storyboard: { pages: 6, panels: 12 }, characterDirty: true }),
    '角色已更改 · 需重新生成',
  )
  assert.equal(describeNode('save', { ...base, projectName: '末班车' }), '《末班车》已创建')
  assert.equal(describeNode('done', base), '等待完成')
})

test('formatDuration keeps sub-second, seconds and minutes readable', () => {
  assert.equal(formatDuration(120), '120ms')
  assert.equal(formatDuration(1500), '1.5s')
  assert.equal(formatDuration(65_000), '1m05s')
})
