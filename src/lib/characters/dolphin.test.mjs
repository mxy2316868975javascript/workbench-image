import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDolphinDraft } from './dolphin.ts'
import { validateDraft } from './validate.ts'

test('内置角色豚啵啵能通过角色卡保存校验', () => {
  const draft = buildDolphinDraft()
  assert.equal(draft.name, '豚啵啵')
  assert.deepEqual(validateDraft(draft, 0), [])
  assert.equal(draft.shots.filter((shot) => shot.role === 'cover').length, 1)
})
