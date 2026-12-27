import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyAllDeliverySelection,
  coverPlanOf,
  isDeliverySelected,
  layoutCardPlans,
  layoutPlansForCoverMode,
  pagePlansOf,
  planForSourceIndex,
  planRoleLabel,
  planSourceIndexes,
  sortPlansByOutputOrder,
} from './plan-layout.ts'

const pages = [0, 1, 2].map((sourceIndex) => ({
  sourceIndex,
  sourceUrl: `https://example.com/${sourceIndex}.jpg`,
  illustration: `第 ${sourceIndex + 1} 页`,
  textLines: [`内容 ${sourceIndex + 1}`],
}))

test('first-image-cover keeps source cover at slot 0 and pages at original slots', () => {
  const plans = layoutPlansForCoverMode({ mode: 'first-image-cover', pages })
  assert.equal(plans.length, 3)
  assert.equal(plans[0]?.role, 'cover')
  assert.equal(plans[0]?.sourceIndex, 0)
  assert.equal(plans[0]?.index, 0)
  assert.deepEqual(
    plans.map((plan) => [plan.index, plan.role, plan.sourceIndex]),
    [
      [0, 'cover', 0],
      [1, 'page', 1],
      [2, 'page', 2],
    ],
  )
})

test('extra-cover adds a synthetic cover and shifts every source page by one', () => {
  const plans = layoutPlansForCoverMode({ mode: 'extra-cover', pages })
  assert.equal(plans.length, 4)
  assert.equal(plans[0]?.role, 'cover')
  assert.equal(plans[0]?.sourceIndex, null)
  assert.equal(plans[0]?.sourceUrl, '')
  assert.deepEqual(
    plans.map((plan) => [plan.index, plan.role, plan.sourceIndex]),
    [
      [0, 'cover', null],
      [1, 'page', 0],
      [2, 'page', 1],
      [3, 'page', 2],
    ],
  )
  assert.equal(planForSourceIndex(plans, 0)?.textLines[0], '内容 1')
  assert.equal(pagePlansOf(plans).length, 3)
  assert.equal(coverPlanOf(plans)?.index, 0)
})

test('extra-cover keeps platform cover URL on the synthetic cover', () => {
  const plans = layoutPlansForCoverMode({
    mode: 'extra-cover',
    pages,
    cover: { sourceUrl: 'https://example.com/platform-cover.jpg', illustration: '平台封面' },
  })
  assert.equal(plans[0]?.sourceUrl, 'https://example.com/platform-cover.jpg')
  assert.equal(plans[0]?.sourceIndex, null)
  assert.equal(plans[0]?.illustration, '平台封面')
})

test('sorts plans by output slot and labels cover/pages by role', () => {
  const plans = layoutPlansForCoverMode({ mode: 'extra-cover', pages }).reverse()
  assert.deepEqual(
    sortPlansByOutputOrder(plans).map((plan) => plan.index),
    [0, 1, 2, 3],
  )
  const sorted = sortPlansByOutputOrder(plans)
  assert.equal(planRoleLabel(sorted[0]), '封面')
  assert.equal(planRoleLabel(sorted[1]), '内容页 1')
})

test('card layout numbers content cards after the cover and reads panel sources', () => {
  const cards = [0, 1].map((cardIndex) => ({
    sourceIndex: cardIndex + 1,
    sourceUrl: `https://example.com/${cardIndex + 1}.jpg`,
    illustration: `卡片 ${cardIndex + 1}`,
    textLines: [`事实 ${cardIndex + 1}`],
    structure: {
      layout: '上下双格',
      panelCount: 2,
      panels: [
        {
          position: '上格',
          content: '上格画面',
          textLineIndexes: [0],
          source: { imageIndexes: [cardIndex + 1], segmentIds: [], factId: `fact-${cardIndex + 1}` },
        },
        {
          position: '下格',
          content: '下格画面',
          textLineIndexes: [],
          source: { imageIndexes: [cardIndex + 2], segmentIds: [], factId: `fact-${cardIndex + 2}` },
        },
      ],
      textPlacement: '先上后下',
    },
  }))
  const plans = layoutCardPlans({
    mode: 'extra-cover',
    cards,
    cover: { sourceUrl: 'https://example.com/cover.jpg', illustration: '', textLines: [] },
  })
  assert.equal(plans.length, 3)
  assert.deepEqual(
    plans.map((plan) => [plan.index, plan.role, plan.sourceIndex]),
    [
      [0, 'cover', null],
      [1, 'page', 1],
      [2, 'page', 2],
    ],
  )
  assert.equal(planRoleLabel(plans[1]), '卡片 1（上下双格）')
  assert.deepEqual(planSourceIndexes(plans[1]), [1, 2])
  assert.deepEqual(planSourceIndexes(plans[0]), [])
})

test('labels single-page quote cards and reports their single panel source', () => {
  const single = {
    index: 2,
    role: 'page',
    sourceIndex: 3,
    sourceUrl: '',
    illustration: '大场景',
    textLines: ['一句金句'],
    structure: {
      layout: '金句整页',
      panelCount: 1,
      panels: [
        {
          position: '整页',
          content: '整页大场景',
          textLineIndexes: [0],
          source: { imageIndexes: [3], segmentIds: [], factId: 'fact-3' },
        },
      ],
      textPlacement: '整页顶部大标题区',
    },
  }
  assert.equal(planRoleLabel(single), '卡片 2（整页单格）')
  assert.deepEqual(planSourceIndexes(single), [3])
  assert.equal(isDeliverySelected(single), true)
})

test('delivery selection defaults on and cover is always included', () => {
  const cover = { role: 'cover', deliverySelected: false }
  const unset = { role: 'page' }
  const selected = { role: 'page', deliverySelected: true }
  const unchecked = { role: 'page', deliverySelected: false }
  assert.equal(isDeliverySelected(cover), true)
  assert.equal(isDeliverySelected(unset), true)
  assert.equal(isDeliverySelected(selected), true)
  assert.equal(isDeliverySelected(unchecked), false)
})

test('select all content cards in output order with cap and clear only pages', () => {
  const plans = [
    { index: 0, role: 'cover', deliverySelected: false },
    { index: 2, role: 'page', deliverySelected: false },
    { index: 1, role: 'page', deliverySelected: false },
    { index: 3, role: 'page', deliverySelected: true },
  ]
  const selected = applyAllDeliverySelection(plans, true, 2)
  assert.deepEqual(
    selected.map((plan) => plan.index),
    [0, 2, 1, 3],
  )
  assert.deepEqual(
    selected.map((plan) => isDeliverySelected(plan)),
    [true, true, true, false],
  )
  assert.equal(selected[0]?.deliverySelected, false)
  const cleared = applyAllDeliverySelection(selected, false, 2)
  assert.deepEqual(
    cleared.map((plan) => isDeliverySelected(plan)),
    [true, false, false, false],
  )
  assert.equal(cleared[0]?.deliverySelected, false)
})
