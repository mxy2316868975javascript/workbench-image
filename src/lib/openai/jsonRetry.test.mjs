import assert from 'node:assert/strict'
import test from 'node:test'
import { jsonAttemptPlans } from './jsonRetry.ts'

test('第二次关闭思考，预算从 base 翻倍', () => {
  const plans = jsonAttemptPlans({
    base: 100,
    max: 500,
    attempts: 2,
    extra: { reasoning_effort: 'low' },
  })
  assert.deepEqual(
    plans.map((plan) => plan.maxTokens),
    [100, 200],
  )
  assert.equal(plans[0].extra.reasoning_effort, 'low')
  assert.deepEqual(plans[1].extra.thinking, { type: 'disabled' })
  assert.equal(plans[1].extra.reasoning_effort, undefined)
})

test('分镜 3600 的重试预算升到 7200，而不是 5400', () => {
  const plans = jsonAttemptPlans({ base: 3600, max: 8000, attempts: 2 })
  assert.deepEqual(
    plans.map((plan) => plan.maxTokens),
    [3600, 7200],
  )
})

test('重试预算不超过 maxMaxTokens', () => {
  const plans = jsonAttemptPlans({ base: 100, max: 150, attempts: 2 })
  assert.deepEqual(
    plans.map((plan) => plan.maxTokens),
    [100, 150],
  )
})

test('base 等于 max 时也切换关闭思考，不做同额无效重试', () => {
  const plans = jsonAttemptPlans({ base: 8000, max: 8000, attempts: 2 })
  assert.deepEqual(
    plans.map((plan) => plan.maxTokens),
    [8000, 8000],
  )
  assert.deepEqual(plans[1].extra.thinking, { type: 'disabled' })
})

test('多轮尝试按指数升预算', () => {
  const plans = jsonAttemptPlans({ base: 100, max: 1000, attempts: 3 })
  assert.deepEqual(
    plans.map((plan) => plan.maxTokens),
    [100, 200, 400],
  )
})
