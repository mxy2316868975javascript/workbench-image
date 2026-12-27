import assert from 'node:assert/strict'
import test from 'node:test'
import { listRemovedIndexes, listRemovedStores, listSchemaGaps } from './core.ts'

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
  const { db } = fakeDb({ characters: ['by-updated'] })
  const gaps = listSchemaGaps(db)
  assert.equal(gaps.includes('characters'), false)
  assert.equal(gaps.includes('characters.by-updated'), false)
  assert.equal(gaps.includes('settings'), true)
  assert.equal(gaps.includes('projects'), false)
  assert.equal(gaps.includes('linkProjects'), true)
})

test('表存在但索引缺失时报告 表.索引', () => {
  const { db } = fakeDb({ characters: [] })
  const gaps = listSchemaGaps(db)
  assert.equal(gaps.includes('characters'), false)
  assert.equal(gaps.includes('characters.by-updated'), true)
  assert.equal(gaps.includes('characters.by-name'), false)
  assert.equal(gaps.includes('characters.by-archived'), false)
})

test('空库直接返回全部表，且不创建空事务', () => {
  const { db, calls } = fakeDb({})
  const gaps = listSchemaGaps(db)
  assert.equal(calls.transactions, 0)
  assert.equal(gaps.includes('settings'), true)
  assert.equal(gaps.includes('linkProjects'), true)
  assert.equal(gaps.includes('drawGenerations'), false)
  assert.equal(gaps.includes('nailProjects'), true)
  assert.equal(gaps.includes('nailImages'), true)
  assert.equal(gaps.includes('nailRecipeHistory'), true)
  assert.equal(gaps.includes('redrawProjects'), true)
  assert.equal(gaps.length, 10)
})

test('识别下线模块遗留的对象表', () => {
  const { db } = fakeDb({ contentPosts: [], perlerProjects: ['by-updated'], characters: [] })
  assert.deepEqual(listRemovedStores(db), ['contentPosts', 'perlerProjects'])
})

test('识别 v12 下线的漫画与创作表', () => {
  const { db } = fakeDb({
    projects: ['by-updated'],
    projectDrafts: [],
    comicImages: ['by-project'],
    jobs: ['by-project'],
    labSessions: [],
    labSessionImages: [],
    characters: [],
  })
  assert.deepEqual(listRemovedStores(db), [
    'projects',
    'projectDrafts',
    'comicImages',
    'jobs',
    'labSessions',
    'labSessionImages',
  ])
})

test('识别 v13 下线的生成历史表', () => {
  const { db } = fakeDb({ generationHistory: ['by-project'], characters: [] })
  assert.deepEqual(listRemovedStores(db), ['generationHistory'])
})

test('识别 v15 下线的内容增长表', () => {
  const { db } = fakeDb({ growthProjects: ['by-updated'], growthImages: ['by-project'], characters: [] })
  assert.deepEqual(listRemovedStores(db), ['growthProjects', 'growthImages'])
})

test('识别已下线的旧索引', () => {
  const { db, calls } = fakeDb({
    characters: ['by-updated', 'by-name', 'by-archived'],
    linkImages: ['by-draft', 'by-created'],
    linkProjects: ['by-updated'],
  })
  assert.deepEqual(listRemovedIndexes(db), ['characters.by-name', 'characters.by-archived', 'linkImages.by-created'])
  assert.equal(calls.transactions, 1)
})

test('空库或只剩旧表时不报告旧索引且不创建空事务', () => {
  const { db, calls } = fakeDb({ contentPosts: ['by-created'] })
  assert.deepEqual(listRemovedIndexes(db), [])
  assert.equal(calls.transactions, 0)
})
