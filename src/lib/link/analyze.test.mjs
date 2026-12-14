import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeLink, buildRuleSummary } from './analyze.ts'

function source(overrides = {}) {
  return {
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
    contentId: '1',
    title: '一代人有一代人的笑点',
    author: '豚个自在',
    authorId: '',
    publishedAt: '',
    stats: { likes: 6943, collects: 3917, comments: 167, shares: 1793 },
    tags: ['谐音梗'],
    caption: '鸡不可湿',
    imageUrls: [],
    coverUrl: '',
    videoUrl: '',
    ...overrides,
  }
}

test('rule summary uses source metadata without author', () => {
  const summary = buildRuleSummary(source())
  assert.ok(summary.includes('小红书'))
  assert.ok(!summary.includes('豚个自在'))
  assert.ok(summary.includes('6943'))
  assert.ok(summary.includes('谐音梗'))
})

test('analyzeLink merges LLM insight', () => {
  const result = analyzeLink(source(), { summary: '模型摘要', insights: ['配图是谜面'], model: 'test' })
  assert.equal(result.summary, '模型摘要')
  assert.equal(result.source, 'llm')
  assert.deepEqual(result.insights, ['配图是谜面'])
  assert.equal(result.model, 'test')
})

test('empty source falls back to rule text', () => {
  const result = analyzeLink(null)
  assert.equal(result.source, 'rules')
  assert.ok(result.summary.includes('还没有作品信息'))
})
