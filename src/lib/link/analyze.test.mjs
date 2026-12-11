import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeLink, classifyComment, computeStats, normalizeComments } from './analyze.ts'

function rawComment(id, content, likeCount = 0, extra = {}) {
  return {
    id,
    parentId: null,
    author: `用户${id}`,
    userId: `u-${id}`,
    content,
    likeCount,
    ipLocation: '广东',
    createdAt: '10-15',
    isSub: false,
    replyCount: 0,
    ...extra,
  }
}

test('classifies representative comments into one primary category', () => {
  assert.equal(classifyComment(normalizeComments([rawComment('1', '我母鸡是什么意思？')])[0]), 'ask')
  assert.equal(classifyComment(normalizeComments([rawComment('2', '我以为小唧唧')])[0]), 'remix')
  assert.equal(classifyComment(normalizeComments([rawComment('3', '耐心有限，不是应该馒头更有耐心吗')])[0]), 'debate')
  assert.equal(classifyComment(normalizeComments([rawComment('4', '开啤酒要带什么动物')])[0]), 'chain')
  assert.equal(classifyComment(normalizeComments([rawComment('5', '好尬啊 全是谐音梗')])[0]), 'negative')
  assert.equal(classifyComment(normalizeComments([rawComment('6', '北京中💊，专调马尾神经损伤等疾病')])[0]), 'ad')
  assert.equal(classifyComment(normalizeComments([rawComment('7', '哈哈哈哈')])[0]), 'positive')
  assert.equal(classifyComment(normalizeComments([rawComment('8', '[表情]')])[0]), 'other')
})

test('dedupes comments and marks emoji/mention/ad flags', () => {
  const comments = normalizeComments([
    rawComment('1', '重复'),
    rawComment('1', '重复'),
    rawComment('2', '[表情]'),
    rawComment('3', '@小明 @小红'),
    rawComment('4', '北京中💊，专调马尾神经损伤等疾病'),
  ])
  assert.equal(comments.length, 4)
  assert.equal(comments.find((item) => item.id === '2')?.flags.emojiOnly, true)
  assert.equal(comments.find((item) => item.id === '3')?.flags.mentionOnly, true)
  assert.equal(comments.find((item) => item.id === '4')?.flags.ad, true)
})

test('computes stats and merges LLM summary', () => {
  const comments = [
    rawComment('1', '我母鸡是什么意思？', 14),
    rawComment('2', '我以为小唧唧', 27),
    {
      ...rawComment('2-1', '你比笔记有笑点', 5),
      parentId: '2',
      isSub: true,
    },
  ]
  const source = {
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
  }
  const stats = computeStats(source, normalizeComments(comments), 167)
  assert.equal(stats.visibleTotal, 3)
  assert.equal(stats.topLevel, 2)
  assert.equal(stats.replies, 1)
  assert.equal(stats.missing, 164)
  assert.equal(stats.topComments[0]?.content, '我以为小唧唧')

  const result = analyzeLink(source, comments, 167, { summary: '模型摘要', insights: ['有代沟'], model: 'test' })
  assert.equal(result.analysis.summary, '模型摘要')
  assert.equal(result.analysis.source, 'llm')
  assert.deepEqual(result.analysis.insights, ['有代沟'])
  assert.ok(result.analysis.categories.some((item) => item.key === 'ask' && item.count === 1))
})
