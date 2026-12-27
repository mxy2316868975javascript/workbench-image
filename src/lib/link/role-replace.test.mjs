import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildRoleReplacePlans,
  buildRoleReplacePrompt,
  DEFAULT_ROLE_REPLACE_PROMPT,
  effectiveRoleReplacePrompt,
  roleReplaceRequestSize,
} from './role-replace-prompt.ts'
import { roleReplaceVersionOf } from './version.ts'

const source = {
  platform: 'xhs',
  url: 'https://xhslink.com/o/1',
  resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
  contentId: '1',
  title: '标题',
  author: '作者',
  authorId: '',
  publishedAt: '',
  stats: { likes: 0, collects: 0, comments: 0, shares: 0 },
  tags: [],
  caption: '',
  imageUrls: ['https://example.com/1.webp', 'https://example.com/2.webp'],
  coverUrl: '',
  videoUrl: '',
}

test('empty role replace prompt falls back to default template', () => {
  assert.equal(effectiveRoleReplacePrompt({ prompt: '' }), DEFAULT_ROLE_REPLACE_PROMPT)
  assert.equal(effectiveRoleReplacePrompt({ prompt: '  自定义  ' }), '自定义')
})

test('role replace prompt explains source and character reference order', () => {
  const prompt = buildRoleReplacePrompt({ prompt: '替换人物', characterName: '小海豚', referenceCount: 2 })
  assert.ok(prompt.includes('第 1 张参考图 = 需要编辑的原帖图片'))
  assert.ok(prompt.includes('共 2 张'))
  assert.ok(prompt.includes('小海豚'))
  assert.ok(prompt.includes('替换人物'))
})

test('role replace plans use first source image as cover and keep order', () => {
  const plans = buildRoleReplacePlans(source)
  assert.equal(plans.length, 2)
  assert.deepEqual(
    plans.map((plan) => ({ index: plan.index, role: plan.role, sourceIndex: plan.sourceIndex })),
    [
      { index: 0, role: 'cover', sourceIndex: 0 },
      { index: 1, role: 'page', sourceIndex: 1 },
    ],
  )
  assert.equal(plans[0]?.sourceUrl, 'https://example.com/1.webp')
})

test('role replace plans only deliver the first 18 images', () => {
  const imageUrls = Array.from({ length: 20 }, (_, index) => `https://example.com/${index + 1}.webp`)
  const plans = buildRoleReplacePlans({ ...source, imageUrls })
  assert.equal(plans.length, 20)
  assert.equal(plans.filter((plan) => plan.deliverySelected).length, 18)
  assert.equal(plans[17]?.deliverySelected, true)
  assert.equal(plans[18]?.deliverySelected, false)
})

test('role replace plans reserve one slot when the fixed outro is enabled', () => {
  const imageUrls = Array.from({ length: 20 }, (_, index) => `https://example.com/${index + 1}.webp`)
  const plans = buildRoleReplacePlans({ ...source, imageUrls }, true)
  assert.equal(plans.filter((plan) => plan.deliverySelected).length, 17)
  assert.equal(plans[16]?.deliverySelected, true)
  assert.equal(plans[17]?.deliverySelected, false)
})

test('role replace request size keeps aspect ratio with max edge 1536', () => {
  assert.equal(roleReplaceRequestSize(1080, 1440), '1152x1536')
  assert.equal(roleReplaceRequestSize(1600, 900), '1536x864')
  assert.equal(roleReplaceRequestSize(0, 0), '1152x1536')
})

test('role replace version changes with config and is empty when disabled', () => {
  const config = { enabled: true, characterId: 'char-1', referenceImageIds: ['ref-1'], prompt: '' }
  const base = roleReplaceVersionOf({ contentVersion: 'v1', config, imageUrls: source.imageUrls })
  const same = roleReplaceVersionOf({ contentVersion: 'v1', config: { ...config }, imageUrls: source.imageUrls })
  const changed = roleReplaceVersionOf({
    contentVersion: 'v1',
    config: { ...config, prompt: '改一下' },
    imageUrls: source.imageUrls,
  })
  assert.ok(base)
  assert.equal(base, same)
  assert.notEqual(base, changed)
  assert.equal(
    roleReplaceVersionOf({ contentVersion: 'v1', config: { ...config, enabled: false }, imageUrls: source.imageUrls }),
    '',
  )
})
