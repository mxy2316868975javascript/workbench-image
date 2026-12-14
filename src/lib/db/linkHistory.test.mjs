import assert from 'node:assert/strict'
import test from 'node:test'
import { upsertLinkHistory } from './linkHistory.ts'

function record(id, updatedAt) {
  return {
    id,
    platform: null,
    url: '',
    title: id,
    author: '',
    createdAt: updatedAt,
    updatedAt,
    schemaVersion: 1,
    draft: { id },
  }
}

test('新记录按更新时间插入正确位置', () => {
  const history = [record('b', 2_000), record('a', 1_000)]

  const next = upsertLinkHistory(history, record('c', 3_000))

  assert.deepEqual(
    next.map((item) => item.id),
    ['c', 'b', 'a'],
  )
})

test('同 id 替换而不是新增', () => {
  const history = [record('b', 2_000), record('a', 1_000)]

  const next = upsertLinkHistory(history, record('a', 3_000))

  assert.equal(next.length, 2)
  assert.deepEqual(
    next.map((item) => item.id),
    ['a', 'b'],
  )
})

test('空历史直接放入', () => {
  const next = upsertLinkHistory([], record('a', 1_000))

  assert.deepEqual(
    next.map((item) => item.id),
    ['a'],
  )
})

test('不修改传入的历史数组', () => {
  const history = [record('a', 1_000)]

  upsertLinkHistory(history, record('b', 2_000))

  assert.deepEqual(
    history.map((item) => item.id),
    ['a'],
  )
})
