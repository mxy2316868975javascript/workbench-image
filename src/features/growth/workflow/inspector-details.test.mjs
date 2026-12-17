import assert from 'node:assert/strict'
import test from 'node:test'
import { createGrowthDraft } from '../../../lib/growth/types.ts'
import { buildGrowthDetails, growthNicheDetails } from './inspector-details.ts'

test('定位详情展示输入和确认状态', () => {
  const draft = createGrowthDraft()
  draft.nicheInput = 'AI 生产力'
  const fields = growthNicheDetails(draft)
  assert.equal(fields.find((field) => field.label === '大方向')?.value, 'AI 生产力')
  assert.equal(
    fields.some((field) => field.label === '细分领域'),
    false,
  )
})

test('每个节点都有可渲染的详情字段', () => {
  const draft = createGrowthDraft()
  const details = buildGrowthDetails(draft)
  for (const id of ['niche', 'account', 'research', 'remix', 'visual', 'schedule', 'engage', 'monetize']) {
    assert.ok(Array.isArray(details[id]), `${id} 缺少详情`)
    assert.ok(details[id].length > 0, `${id} 详情为空`)
  }
})

test('文案和配图详情汇总数量', () => {
  const draft = createGrowthDraft()
  draft.posts = [
    {
      id: 'p1',
      referenceId: null,
      hook: 'hook',
      caption: 'caption',
      tags: [],
      cta: '',
      imagePrompt: '',
      imageId: 'i1',
      imageStatus: 'done',
      imageError: null,
      contentVersion: '',
    },
    {
      id: 'p2',
      referenceId: null,
      hook: 'hook2',
      caption: 'caption2',
      tags: [],
      cta: '',
      imagePrompt: '',
      imageId: null,
      imageStatus: 'error',
      imageError: 'fail',
      contentVersion: '',
    },
  ]
  const details = buildGrowthDetails(draft)
  assert.equal(details.visual.find((field) => field.label === '已完成')?.value, '1/2')
  assert.equal(details.visual.find((field) => field.label === '失败')?.value, '1')
  assert.equal(details.remix.find((field) => field.label === '已生成')?.value, '2')
})
