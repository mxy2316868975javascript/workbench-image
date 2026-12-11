import assert from 'node:assert/strict'
import test from 'node:test'
import { listRemovedStores, listSchemaGaps } from './core.ts'

/** 用最小对象模拟 IDBPDatabase 的两个方法，验证缺表/缺索引的判定。 */
function fakeDb(stores) {
  const indexes = new Map(Object.entries(stores))
  const calls = { transactions: 0 }
  return {
    calls,
    db: {
      objectStoreNames: { contains: (name) => indexes.has(name) },
      transaction(names) {
        calls.transactions += 1
        assert.ok(Array.isArray(names) && names.length > 0, '空库不应创建事务')
        return {
          objectStore(name) {
            return {
              indexNames: { contains: (index) => (indexes.get(name) ?? []).includes(index) },
            }
          },
        }
      },
    },
  }
}

test('缺表时按表名报告，不误报已有表的索引', () => {
  const { db } = fakeDb({ characters: ['by-updated', 'by-name', 'by-archived'] })
  const gaps = listSchemaGaps(db)
  assert.equal(gaps.includes('characters'), false)
  assert.equal(gaps.includes('characters.by-name'), false)
  assert.equal(gaps.includes('settings'), true)
  assert.equal(gaps.includes('projects'), true)
})

test('表存在但索引缺失时报告 表.索引', () => {
  const { db } = fakeDb({ characters: ['by-updated'] })
  const gaps = listSchemaGaps(db)
  assert.equal(gaps.includes('characters'), false)
  assert.equal(gaps.includes('characters.by-name'), true)
  assert.equal(gaps.includes('characters.by-archived'), true)
})

test('空库直接返回全部表，且不创建空事务', () => {
  const { db, calls } = fakeDb({})
  const gaps = listSchemaGaps(db)
  assert.equal(calls.transactions, 0)
  assert.equal(gaps.includes('settings'), true)
  assert.equal(gaps.includes('linkProjects'), true)
  assert.equal(gaps.includes('drawGenerations'), false)
  assert.ok(gaps.length > 10)
})

test('识别下线模块遗留的对象表', () => {
  const { db } = fakeDb({ contentPosts: [], perlerProjects: ['by-updated'], characters: [] })
  assert.deepEqual(listRemovedStores(db), ['contentPosts', 'perlerProjects'])
})
