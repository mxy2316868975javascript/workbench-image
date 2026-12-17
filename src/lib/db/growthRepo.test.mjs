import assert from 'node:assert/strict'
import test from 'node:test'
import { createGrowthDraft } from '../growth/types.ts'
import { growthProjectTitleOf, sanitizeGrowthProject } from './growthRepo.ts'

test('非法记录返回 null', () => {
  assert.equal(sanitizeGrowthProject(null), null)
  assert.equal(sanitizeGrowthProject({ id: 'x' }), null)
})

test('清洗旧记录并回填标题和时间戳', () => {
  const draft = createGrowthDraft()
  draft.nicheInput = 'AI 生产力'
  draft.posts = [
    {
      id: 'p1',
      referenceId: null,
      hook: 'hook',
      caption: 'caption',
      tags: ['ai'],
      cta: 'cta',
      imagePrompt: 'prompt',
      imageId: 'img',
      imageStatus: 'generating',
      imageError: null,
      contentVersion: 'v1',
    },
  ]
  const record = sanitizeGrowthProject({
    id: 'g1',
    draft,
  })
  assert.equal(record?.id, 'g1')
  assert.equal(record?.title, 'AI 生产力')
  assert.equal(record?.draft.posts[0].imageStatus, 'idle')
  assert.equal(record?.language, 'en')
  assert.equal(typeof record?.updatedAt, 'number')
})

test('标题回退顺序：自定义名 → 细分领域 → 输入', () => {
  const draft = createGrowthDraft()
  assert.equal(growthProjectTitleOf(draft), '未命名项目')
  draft.nicheInput = 'AI 生产力'
  assert.equal(growthProjectTitleOf(draft), 'AI 生产力')
  draft.nicheBrief = {
    niche: 'AI 生产力工具',
    audience: '独立开发者',
    pillars: [],
    keywords: [],
    positioning: '',
  }
  assert.equal(growthProjectTitleOf(draft), 'AI 生产力工具')
  draft.title = '我的项目'
  assert.equal(growthProjectTitleOf(draft), '我的项目')
})
