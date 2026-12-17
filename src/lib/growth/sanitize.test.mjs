import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeGrowthDraft } from './sanitize.ts'

test('空值返回默认草稿', () => {
  const draft = sanitizeGrowthDraft(null)
  assert.equal(draft.language, 'en')
  assert.equal(draft.postCount, 7)
  assert.deepEqual(draft.posts, [])
  assert.deepEqual(draft.references, [])
})

test('generating 状态读库后恢复为 idle，避免刷新后卡住', () => {
  const draft = sanitizeGrowthDraft({
    id: 'g1',
    logoStatus: 'generating',
    logoImageId: 'logo-1',
    posts: [
      {
        id: 'p1',
        hook: 'hook',
        caption: 'caption',
        tags: ['#ai'],
        cta: 'cta',
        imagePrompt: 'prompt',
        imageId: 'img-1',
        imageStatus: 'generating',
        contentVersion: 'v1',
      },
    ],
  })
  assert.equal(draft.logoStatus, 'idle')
  assert.equal(draft.logoImageId, null)
  assert.equal(draft.posts[0].imageStatus, 'idle')
  assert.equal(draft.posts[0].imageId, null)
  assert.deepEqual(draft.posts[0].tags, ['#ai'])
})

test('无效排期和不存在的帖子被丢弃，非法语言回退英文', () => {
  const draft = sanitizeGrowthDraft({
    language: 'jp',
    postCount: 999,
    posts: [{ id: 'p1', caption: 'caption' }],
    schedule: [
      { postId: 'p1', day: 1, time: '08:00' },
      { postId: 'missing', day: 1, time: '09:00' },
      { postId: 'p1', day: 2, time: 'bad' },
    ],
  })
  assert.equal(draft.language, 'en')
  assert.equal(draft.postCount, 30)
  assert.equal(draft.schedule.length, 1)
  assert.equal(draft.schedule[0].postId, 'p1')
  assert.equal(draft.schedule[0].time, '08:00')
})

test('清洗变现方案只保留合法 kind', () => {
  const draft = sanitizeGrowthDraft({
    monetization: {
      options: [
        { kind: 'digital', title: '模板', firstStep: '做模板', notes: '' },
        { kind: 'hack', title: '非法', firstStep: 'x', notes: '' },
      ],
      selectedKind: 'hack',
    },
  })
  assert.equal(draft.monetization?.options.length, 1)
  assert.equal(draft.monetization?.selectedKind, null)
})

test('旧帖缺图上文案时回退 hook，并清洗校对结果', () => {
  const legacy = sanitizeGrowthDraft({
    posts: [
      {
        id: 'p1',
        hook: 'Legacy hook',
        caption: 'caption',
        imagePrompt: 'prompt',
        imageStatus: 'done',
        imageId: 'img-1',
      },
    ],
  })
  assert.equal(legacy.posts[0].imageTitle, 'Legacy hook')
  assert.equal(legacy.posts[0].imageSubtitle, '')
  assert.deepEqual(legacy.posts[0].imagePoints, [])
  assert.equal(legacy.posts[0].imageCheck, null)

  const checked = sanitizeGrowthDraft({
    posts: [
      {
        id: 'p2',
        hook: 'h',
        caption: 'caption',
        imageTitle: 'Title',
        imageSubtitle: 'Subtitle',
        imagePoints: ['a', 'b', 'c'],
        imageStatus: 'done',
        imageId: 'img-2',
        imageCheck: {
          matched: false,
          missing: ['Title'],
          extra: ['Titlee', 123],
          mismatched: [{ expected: 'Title', actual: 'Titlee' }, 'bad'],
        },
      },
    ],
  })
  assert.deepEqual(checked.posts[0].imagePoints, ['a', 'b', 'c'])
  assert.equal(checked.posts[0].imageCheck?.matched, false)
  assert.deepEqual(checked.posts[0].imageCheck?.missing, ['Title'])
  assert.deepEqual(checked.posts[0].imageCheck?.extra, ['Titlee'])
  assert.equal(checked.posts[0].imageCheck?.mismatched.length, 1)
})
