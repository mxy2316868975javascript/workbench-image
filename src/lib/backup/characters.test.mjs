import assert from 'node:assert/strict'
import test from 'node:test'
import { uniqueImportName } from './import-name.ts'

test('uniqueImportName terminates for an existing 40-character name', () => {
  const base = '角'.repeat(40)
  const names = new Set([base])
  const first = uniqueImportName(base, names)
  assert.notEqual(first, base)
  assert.ok(first.length <= 40)
  names.add(first)
  const second = uniqueImportName(base, names)
  assert.notEqual(second, first)
  assert.ok(second.length <= 40)
})

test('uniqueImportName adds incrementing suffixes for normal duplicate names', () => {
  const base = '小白'
  const names = new Set([base])
  const second = uniqueImportName(base, names)
  assert.equal(second, '小白 副本 2')
  names.add(second)
  assert.equal(uniqueImportName(base, names), '小白 副本 3')
})

test('uniqueImportName stays unique for 39-character names across repeated imports', () => {
  const base = '猫'.repeat(39)
  const names = new Set([base])
  const first = uniqueImportName(base, names)
  names.add(first)
  const second = uniqueImportName(base, names)
  assert.notEqual(second, first)
  assert.ok(second.length <= 40)
})
