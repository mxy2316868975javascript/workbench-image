import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCoverRetryPrompt, buildCoverSystemPrompt } from './cover-prompt.ts'

test('cover prompt keeps original rules when cover hook is off', () => {
  const off = buildCoverSystemPrompt()
  assert.ok(off.includes('titles 每条不超过 20 个汉字'))
  assert.ok(off.includes('coverVisual 是封面插画的新画面方案'))
  assert.ok(!off.includes('封面 3 秒钩子'))
  assert.equal(buildCoverSystemPrompt({ coverHook: false }), off)
})

test('cover prompt adds golden three-second hook rules when enabled', () => {
  const on = buildCoverSystemPrompt({ coverHook: true })
  assert.ok(on.includes('封面 3 秒钩子'))
  assert.ok(on.includes('前 3-6 个字直接抛出反常识结论'))
  assert.ok(on.includes('role=title 的主标题行直接使用钩子标题'))
  assert.ok(on.includes('前后对比、反常动作、冲突场景或显眼道具'))
  assert.ok(on.includes('禁用标题党套话'))
  assert.ok(on.includes('发布正文 hook/caption 不应用封面钩子规则'))
})

test('cover retry prompt reinforces hook rules only when enabled', () => {
  const off = buildCoverRetryPrompt()
  assert.ok(!off.includes('3 秒钩子'))
  const on = buildCoverRetryPrompt({ coverHook: true })
  assert.ok(on.includes('titles 前 3-6 个字'))
  assert.ok(on.includes('不用标题党套话'))
})
