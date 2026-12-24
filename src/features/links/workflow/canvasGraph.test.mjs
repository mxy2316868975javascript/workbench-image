import assert from 'node:assert/strict'
import test from 'node:test'
import { syncFlowNodes, toCanvasNodeEntry } from './canvasGraph.ts'

function nodeView(overrides = {}) {
  return {
    id: 'link',
    status: 'ready',
    summary: '等待链接',
    error: null,
    progress: null,
    substeps: [
      { id: 'parse', label: '提取链接', status: 'pending', detail: '已接收 10 字' },
      { id: 'platform', label: '识别平台', status: 'pending' },
    ],
    definition: {
      id: 'link',
      index: 1,
      title: '链接解析',
      hint: '小红书 / 抖音链接',
      stage: 'capture',
      position: { x: 0, y: 0 },
      handles: { target: null, source: 'right' },
    },
    ...overrides,
  }
}

test('canvas node signature ignores streaming detail and keeps references stable', () => {
  const first = nodeView()
  const second = nodeView({
    substeps: [
      { id: 'parse', label: '提取链接', status: 'pending', detail: '已接收 999 字' },
      { id: 'platform', label: '识别平台', status: 'pending' },
    ],
  })
  const entries1 = [toCanvasNodeEntry(first)]
  const entries2 = [toCanvasNodeEntry(second)]
  assert.equal(entries1[0].signature, entries2[0].signature)
  const nodes = syncFlowNodes([], entries1, 'link')
  const next = syncFlowNodes(nodes, entries2, 'link')
  assert.equal(next, nodes)
  assert.equal(next[0], nodes[0])
})

test('changed visual fields replace only that node and preserve measured size', () => {
  const link = nodeView()
  const analyze = nodeView({
    id: 'analyze',
    definition: { ...nodeView().definition, id: 'analyze', index: 6, position: { x: 0, y: 180 } },
  })
  const entries = [toCanvasNodeEntry(link), toCanvasNodeEntry(analyze)]
  const initial = syncFlowNodes([], entries, 'link')
  initial[1] = { ...initial[1], measured: { width: 238, height: 140 } }
  const updatedEntries = [
    entries[0],
    toCanvasNodeEntry({ ...analyze, status: 'running', progress: { done: 1, total: 3 } }),
  ]
  const next = syncFlowNodes(initial, updatedEntries, 'link')
  assert.notEqual(next, initial)
  assert.equal(next[0], initial[0])
  assert.notEqual(next[1], initial[1])
  assert.deepEqual(next[1].measured, { width: 238, height: 140 })
  assert.equal(next[1].data.node.progress.done, 1)
})

test('selection changes do not reset node data identity unexpectedly', () => {
  const entries = [
    toCanvasNodeEntry(nodeView()),
    toCanvasNodeEntry(
      nodeView({
        id: 'analyze',
        definition: { ...nodeView().definition, id: 'analyze', index: 6, position: { x: 0, y: 180 } },
      }),
    ),
  ]
  const initial = syncFlowNodes([], entries, 'link')
  const next = syncFlowNodes(initial, entries, 'analyze')
  assert.equal(next[0].selected, false)
  assert.equal(next[1].selected, true)
  assert.equal(next[1].data.signature, initial[1].data.signature)
})

test('sample confirmable flag is part of node signature and only applies to sample', () => {
  const sample = nodeView({
    id: 'sample',
    definition: { ...nodeView().definition, id: 'sample', index: 9, position: { x: 0, y: 360 } },
  })
  const before = toCanvasNodeEntry(sample)
  const after = toCanvasNodeEntry(sample, { sampleConfirmable: true })
  assert.equal(before.view.sampleConfirmable, false)
  assert.equal(after.view.sampleConfirmable, true)
  assert.notEqual(before.signature, after.signature)
  assert.equal(toCanvasNodeEntry(nodeView(), { sampleConfirmable: true }).view.sampleConfirmable, false)
})
