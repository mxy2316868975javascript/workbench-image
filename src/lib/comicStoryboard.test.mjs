import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chunkPagePlan,
  emptyStoryboardPanel,
  mergeStoryboardChunks,
  missingStoryboardPanels,
} from './comicStoryboard.ts'

const page = (id) => ({ id, beatIds: [], title: id, goal: id })
const panel = (headline) => ({
  headline,
  action: '动作',
  expression: '表情',
  scene: '场景',
  shot: '中景',
  composition: '偏左',
  props: '道具',
})

test('按 3 页切批，7 页得到 3/3/1', () => {
  const chunks = chunkPagePlan(
    [1, 2, 3, 4, 5, 6, 7].map((n) => page(`p${n}`)),
    3,
  )
  assert.deepEqual(
    chunks.map((chunk) => chunk.length),
    [3, 3, 1],
  )
  assert.deepEqual(
    chunks.flat().map((item) => item.id),
    ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'],
  )
})

test('按 pageId 合并，缺失页补空，顺序以 pagePlan 为准', () => {
  const plan = [page('p1'), page('p2'), page('p3')]
  const chunks = [
    [{ pageId: 'p2', panels: [panel('B1'), panel('B2')] }],
    [{ pageId: 'p1', panels: [panel('A1'), panel('A2')] }],
  ]
  const merged = mergeStoryboardChunks(chunks, plan)

  assert.deepEqual(
    merged.map((item) => item.pageId),
    ['p1', 'p2', 'p3'],
  )
  assert.equal(merged[0].panels[0].headline, 'A1')
  assert.equal(merged[1].panels[1].headline, 'B2')
  assert.deepEqual(merged[2].panels[0], emptyStoryboardPanel())
  assert.deepEqual(merged[2].panels[1], emptyStoryboardPanel())
})

test('重复 pageId 以最后一批为准，面板不足两格自动补齐', () => {
  const plan = [page('p1')]
  const chunks = [[{ pageId: 'p1', panels: [panel('旧'), panel('旧2')] }], [{ pageId: 'p1', panels: [panel('新')] }]]
  const merged = mergeStoryboardChunks(chunks, plan)
  assert.equal(merged[0].panels[0].headline, '新')
  assert.deepEqual(merged[0].panels[1], emptyStoryboardPanel())
})

test('缺少动作/表情/场景时返回具体格', () => {
  const chunk = [page('p1'), page('p2')]
  const rawPages = [
    { pageId: 'p1', panels: [panel('A'), panel('B')] },
    { pageId: 'p2', panels: [{ headline: 'C', action: '', expression: '', scene: '场景' }, panel('D')] },
  ]
  assert.deepEqual(missingStoryboardPanels(rawPages, chunk), ['p2-1 缺少动作/表情'])
})

test('整页缺失时两格都报，且按位置回退匹配', () => {
  const chunk = [page('p3'), page('p4')]
  const rawPages = [{ pageId: 'p1', panels: [panel('A'), panel('B')] }]
  assert.deepEqual(missingStoryboardPanels(rawPages, chunk), [
    'p4-1 缺少标题/动作/表情/场景',
    'p4-2 缺少标题/动作/表情/场景',
  ])
})
