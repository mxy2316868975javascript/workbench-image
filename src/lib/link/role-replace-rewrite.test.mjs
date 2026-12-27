import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../errors.ts'
import {
  buildRoleReplaceRewriteMessages,
  isRoleReplaceRetry,
  parseRoleReplaceRewriteResult,
  rewriteRoleReplacePrompt,
  roleReplaceFailureSummary,
} from './role-replace-rewrite.ts'

const baseInput = {
  prompt: '只替换人物，保持原图版式、背景和文字不变。',
  characterName: '海豚宝宝',
  sourceTitle: '原帖标题',
  failures: ['第 1 张：内容政策拦截', '第 2 张：图片模型没有返回图片'],
  attempt: 1,
  forbiddenTerms: ['某作者'],
}

test('role replace rewrite messages include original rules and failures without forbidden terms', () => {
  const { system, user } = buildRoleReplaceRewriteMessages({
    ...baseInput,
    prompt: `${baseInput.prompt} 某作者`,
    failures: ['第 1 张：内容政策拦截 某作者', '第 2 张：图片模型没有返回图片'],
  })
  assert.match(system, /只替换人物/)
  assert.ok(user.includes('海豚宝宝'))
  assert.ok(user.includes('原帖标题'))
  assert.ok(user.includes('只替换人物'))
  assert.ok(user.includes('内容政策拦截'))
  assert.ok(user.includes('图片模型没有返回图片'))
  assert.ok(!user.includes('某作者'))
})

test('parseRoleReplaceRewriteResult rejects empty or malformed results', () => {
  assert.equal(
    parseRoleReplaceRewriteResult('{"prompt":"只替换人物，保持原图版式不变"}'),
    '只替换人物，保持原图版式不变',
  )
  assert.throws(() => parseRoleReplaceRewriteResult('not json'), /没有返回可解析的 JSON/)
  assert.throws(() => parseRoleReplaceRewriteResult('{"prompt":"  "}'), /改写结果为空/)
  assert.equal(parseRoleReplaceRewriteResult('{"prompt":"只替换人物 某作者"}', ['某作者']), '只替换人物')
})

test('rewriteRoleReplacePrompt calls injected LLM once and surfaces failures', async () => {
  let calls = 0
  const rewritten = await rewriteRoleReplacePrompt(baseInput, {
    call: async () => {
      calls += 1
      return JSON.stringify({ prompt: '只替换人物，保持原图版式文字不变，并加强角色边缘融合。' })
    },
  })
  assert.equal(calls, 1)
  assert.match(rewritten, /只替换人物/)

  await assert.rejects(
    () =>
      rewriteRoleReplacePrompt(baseInput, {
        call: async () => {
          throw new AppError({ kind: 'validation', message: '未配置文本模型，无法改写角色替换提示词' })
        },
      }),
    /未配置文本模型/,
  )
  await assert.rejects(
    () =>
      rewriteRoleReplacePrompt(baseInput, {
        call: async () => {
          throw new Error('网络错误')
        },
      }),
    /提示词改写失败：网络错误/,
  )
})

test('role replace retry detection and failure summary', () => {
  const plans = [
    { index: 0, role: 'cover', status: 'error', error: '内容政策' },
    { index: 1, role: 'page', status: 'done', error: null },
    { index: 2, role: 'page', status: 'error', error: '原图未下载' },
  ]
  assert.equal(isRoleReplaceRetry({ plans }), true)
  assert.equal(isRoleReplaceRetry({ plans: [], roleReplaceVersion: 'v1' }), true)
  assert.equal(isRoleReplaceRetry({ plans: [], previewedAt: '2026-12-26' }), true)
  assert.equal(isRoleReplaceRetry({ plans: [] }), false)
  assert.deepEqual(roleReplaceFailureSummary(plans), ['第 1 张：内容政策', '第 3 张：原图未下载'])
})
