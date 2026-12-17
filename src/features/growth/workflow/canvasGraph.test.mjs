import assert from 'node:assert/strict'
import test from 'node:test'
import { createGrowthDraft } from '../../../lib/growth/types.ts'
import { syncFlowNodes, toCanvasNodeEntry } from './canvasGraph.ts'
import { deriveGrowthNodes } from './model.ts'

function nodesWithDetail(detail) {
  const draft = createGrowthDraft()
  draft.nicheInput = 'AI 生产力'
  return deriveGrowthNodes({
    draft,
    run: {
      niche: {
        status: 'running',
        substep: 'generate',
        done: null,
        total: null,
        detail,
        error: null,
        startedAt: 1,
      },
    },
  })
}

test('流式 detail 不进入画布签名，避免节点反复重测', () => {
  const first = nodesWithDetail('已接收 100 字 · 2s')
  const second = nodesWithDetail('已接收 200 字 · 4s')
  const firstEntry = toCanvasNodeEntry(first[0])
  const secondEntry = toCanvasNodeEntry(second[0])
  assert.equal(firstEntry.signature, secondEntry.signature)
  assert.equal(firstEntry.position.x, first[0].definition.position.x + 220)
})

test('状态变化会改变签名，未变节点复用旧引用', () => {
  const first = nodesWithDetail('已接收 100 字 · 2s')
  const entries = first.map(toCanvasNodeEntry)
  const initial = syncFlowNodes([], entries, 'niche')
  assert.equal(initial[0].type, 'growth')
  assert.equal(initial[0].selected, true)

  const same = syncFlowNodes(initial, entries, 'niche')
  assert.equal(same, initial)

  const selectedOther = syncFlowNodes(initial, entries, 'account')
  assert.equal(selectedOther[0].selected, false)
  assert.notEqual(selectedOther[0], initial[0])
  assert.equal(selectedOther[2], initial[2])

  const finished = deriveGrowthNodes({
    draft: { ...createGrowthDraft(), nicheInput: 'AI 生产力' },
    run: {},
  }).map(toCanvasNodeEntry)
  const changed = syncFlowNodes(selectedOther, finished, 'account')
  assert.notEqual(changed[0], selectedOther[0])
  assert.equal(changed[0].data.signature, finished[0].signature)
})
