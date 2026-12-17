import assert from 'node:assert/strict'
import test from 'node:test'
import {
  coverPlanOf,
  layoutPlansForCoverMode,
  pagePlansOf,
  planForSourceIndex,
  planRoleLabel,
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
