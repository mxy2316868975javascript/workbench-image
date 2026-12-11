import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCategoryMarkdown,
  buildJokeMarkdown,
  buildJson,
  buildMarkdown,
  buildOverviewMarkdown,
  buildTopCommentsMarkdown,
} from './preview.ts'

function draft() {
  const top = {
    id: 'c1',
    parentId: null,
    author: '教书匠',
    userId: 'u1',
    content: '我以为小唧唧，含逗号,和"引号"',
    likeCount: 27,
    ipLocation: '上海',
    createdAt: '2026-10-16',
    isSub: false,
    replyCount: 1,
    flags: { emojiOnly: false, empty: false, mentionOnly: false, ad: false },
  }
  const sub = {
    id: 'c1-1',
    parentId: 'c1',
    author: 'Ally',
    userId: 'u2',
    content: '你这句更有深意',
    likeCount: 3,
    ipLocation: '广东',
    createdAt: '2026-10-17',
    isSub: true,
    replyCount: 0,
    flags: { emojiOnly: false, empty: false, mentionOnly: false, ad: false },
  }
  return {
    id: 'p1',
    platform: 'xhs',
    url: 'https://xhslink.com/o/1',
    source: {
      platform: 'xhs',
      url: 'https://xhslink.com/o/1',
      resolvedUrl: 'https://www.xiaohongshu.com/explore/1',
      contentId: '1',
      title: '一代人有一代人的笑点',
      author: '豚个自在',
      authorId: '',
      publishedAt: '2026-10-14T13:19:18.000Z',
      stats: { likes: 6943, collects: 3917, comments: 167, shares: 1793 },
      tags: ['谐音梗'],
      caption: '鸡不可湿',
      imageUrls: [],
      coverUrl: '',
      videoUrl: '',
    },
    comments: [top, sub],
    stats: {
      visibleTotal: 2,
      platformTotal: 167,
      missing: 165,
      topLevel: 1,
      replies: 1,
      topIps: [{ name: '上海', count: 1 }],
      dateBuckets: [{ date: '2026-10-16', count: 1 }],
      topComments: [top],
      emojiOnly: 0,
      empty: 0,
      mentionOnly: 0,
      adCount: 0,
    },
    analysis: {
      summary: '评论区在解释梗和玩梗。',
      jokePairs: [{ setup: '什么动物不能洗澡？', punchline: '鸡不可湿', mechanism: '机不可失', source: 'image' }],
      categories: [{ key: 'remix', label: '二创/玩梗', count: 1, examples: ['我以为小唧唧'] }],
      insights: ['最高赞是性暗示二创'],
      source: 'llm',
      model: 'test',
      createdAt: '2026-12-09T00:00:00.000Z',
    },
    warnings: ['平台 167，抓到 2'],
    contentVersion: 'v1',
    analysisVersion: 'a1',
    confirmedVersion: 'a1',
    previewedAt: '2026-12-09T10:00:00.000Z',
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  }
}

test('markdown includes overview, joke table, categories and threads', () => {
  const markdown = buildMarkdown(draft())
  assert.ok(markdown.includes('# 一代人有一代人的笑点'))
  assert.ok(markdown.includes('| 什么动物不能洗澡？ | 鸡不可湿 | 机不可失 | 配图 |'))
  assert.ok(markdown.includes('## 评论分类'))
  assert.ok(markdown.includes('## 全部评论'))
  assert.ok(markdown.includes('回复（1）'))
  assert.ok(markdown.includes('你这句更有深意'))
})

test('json preview keeps note, stats, analysis, comments and preview time', () => {
  const parsed = JSON.parse(buildJson(draft()))
  assert.equal(parsed.note.author, '豚个自在')
  assert.equal(parsed.stats.visibleTotal, 2)
  assert.equal(parsed.analysis.jokePairs.length, 1)
  assert.equal(parsed.comments.length, 2)
  assert.equal(parsed.previewedAt, '2026-12-09T10:00:00.000Z')
})

test('section builders produce copyable text', () => {
  assert.ok(buildOverviewMarkdown(draft()).includes('可见评论：2 条'))
  assert.ok(buildJokeMarkdown(draft().analysis).includes('鸡不可湿'))
  assert.ok(buildCategoryMarkdown(draft().analysis).includes('二创/玩梗'))
  assert.ok(buildTopCommentsMarkdown(draft()).includes('教书匠'))
})
