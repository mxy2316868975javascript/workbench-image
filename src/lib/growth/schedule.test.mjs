import assert from 'node:assert/strict'
import test from 'node:test'
import { addDaysIso, buildDefaultSchedule, reconcileSchedule, scheduleRows } from './schedule.ts'
import { createGrowthDraft } from './types.ts'

test('日期偏移跨月正确', () => {
  assert.equal(addDaysIso('2026-12-30', 3), '2027-01-02')
  assert.equal(addDaysIso('2026-02-28', 1), '2026-03-01')
  assert.equal(addDaysIso('bad-date', 1), '')
})

test('默认排期每天 1 条或 2 条', () => {
  const posts = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.deepEqual(buildDefaultSchedule(posts, 1), [
    { postId: 'a', day: 1, time: '19:00' },
    { postId: 'b', day: 2, time: '19:00' },
    { postId: 'c', day: 3, time: '19:00' },
  ])
  assert.deepEqual(buildDefaultSchedule(posts, 2), [
    { postId: 'a', day: 1, time: '12:30' },
    { postId: 'b', day: 1, time: '19:00' },
    { postId: 'c', day: 2, time: '12:30' },
  ])
})

test('帖子变化后排期保留旧项并给新帖补位', () => {
  const schedule = [
    { postId: 'a', day: 1, time: '19:00' },
    { postId: 'gone', day: 2, time: '19:00' },
  ]
  const next = reconcileSchedule(schedule, [{ id: 'a' }, { id: 'new' }])
  assert.deepEqual(next, [
    { postId: 'a', day: 1, time: '19:00' },
    { postId: 'new', day: 2, time: '19:00' },
  ])
})

test('排期行按天和时间排序并附带日期，忽略已删除帖子', () => {
  const draft = createGrowthDraft()
  draft.startDate = '2026-12-17'
  draft.posts = [
    {
      id: 'a',
      referenceId: null,
      hook: 'A',
      caption: 'A caption',
      tags: [],
      cta: '',
      imagePrompt: '',
      imageId: null,
      imageStatus: 'idle',
      imageError: null,
      contentVersion: '',
    },
    {
      id: 'b',
      referenceId: null,
      hook: 'B',
      caption: 'B caption',
      tags: [],
      cta: '',
      imagePrompt: '',
      imageId: null,
      imageStatus: 'idle',
      imageError: null,
      contentVersion: '',
    },
  ]
  draft.schedule = [
    { postId: 'b', day: 2, time: '19:00' },
    { postId: 'a', day: 1, time: '19:00' },
    { postId: 'missing', day: 1, time: '09:00' },
  ]
  const rows = scheduleRows(draft)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].postId, 'a')
  assert.equal(rows[0].date, '2026-12-17')
  assert.equal(rows[1].date, '2026-12-18')
})
