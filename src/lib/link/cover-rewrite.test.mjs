import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../errors.ts'
import { buildCoverCast } from './cover-director.ts'
import { buildCoverRewriteMessages, parseCoverRewriteResult, rewriteCoverIllustrationPrompt } from './cover-rewrite.ts'
import { parseCoverSpec } from './cover-spec.ts'

function sampleSpec() {
  return parseCoverSpec({
    aspectRatio: '3:4',
    background: '暖米白纸底',
    style: { artStyle: '粗黑描边扁平手绘' },
    texts: [
      { id: 't1', text: '行内人不会明说的64件事', role: 'title', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.12 } },
    ],
    characters: [
      {
        id: 'char-11',
        name: '数据分析员',
        role: '数据分析/办公人员',
        description: '短黑发戴眼镜，浅色上衣，站在屏幕旁',
        pose: '指向折线图',
        props: ['文件夹'],
        mascot: '',
        box: { x: 0.2, y: 0.3, width: 0.25, height: 0.3 },
      },
    ],
    elements: [
      {
        id: 'el-22',
        kind: 'prop',
        label: '米色夹板',
        description: '白纸夹板',
        box: { x: 0.6, y: 0.6, width: 0.15, height: 0.15 },
      },
    ],
  })
}

const forbidden = ['行内人不会明说的64件事']

test('buildCoverRewriteMessages includes full spec and audit failures without forbidden copy', () => {
  const spec = sampleSpec()
  const cast = buildCoverCast(spec, 7)
  const { system, user } = buildCoverRewriteMessages({
    spec,
    cast,
    forbiddenCopy: forbidden,
    audit: { missing: ['角色 11 数据分析员未出现'], issues: ['前景道具偏小'] },
    previousPrompt: '旧提示词 mentions 行内人不会明说的64件事',
    attempt: 1,
  })
  assert.ok(system.includes('只输出一个 JSON 对象'))
  assert.ok(user.includes('char-11'))
  assert.ok(user.includes('数据分析/办公人员'))
  assert.ok(user.includes('el-22'))
  assert.ok(user.includes('米色夹板'))
  assert.ok(user.includes('角色 11 数据分析员未出现'))
  assert.ok(user.includes('前景道具偏小'))
  assert.ok(user.includes('旧提示词'))
  assert.ok(!user.includes('行内人不会明说的64件事'))
})

test('parseCoverRewriteResult validates JSON and cleans forbidden copy', () => {
  const parsed = parseCoverRewriteResult(
    JSON.stringify({
      scene: '厨师与数据分析员在印刷机旁，米色夹板清晰可见。',
      fixes: ['补齐角色 11 数据分析员', '补齐元素 22 米色夹板'],
    }),
    forbidden,
  )
  assert.match(parsed.scene, /数据分析员/)
  assert.equal(parsed.fixes.length, 2)
  assert.throws(() => parseCoverRewriteResult('not json', forbidden), /没有返回可解析的 JSON/)
  assert.throws(
    () => parseCoverRewriteResult(JSON.stringify({ scene: '行内人不会明说的64件事', fixes: [] }), forbidden),
    /改写结果为空/,
  )
})

test('rewriteCoverIllustrationPrompt calls injected LLM and stops on errors', async () => {
  const spec = sampleSpec()
  const cast = buildCoverCast(spec, 7)
  let calls = 0
  const result = await rewriteCoverIllustrationPrompt(
    {
      spec,
      cast,
      forbiddenCopy: forbidden,
      audit: { missing: ['缺少角色'], issues: [] },
      previousPrompt: '旧提示词',
      attempt: 1,
    },
    {
      call: async () => {
        calls += 1
        return JSON.stringify({ scene: '丰富后的画面', fixes: ['补齐角色'] })
      },
    },
  )
  assert.equal(calls, 1)
  assert.deepEqual(result, { scene: '丰富后的画面', fixes: ['补齐角色'] })

  await assert.rejects(
    () =>
      rewriteCoverIllustrationPrompt(
        {
          spec,
          cast,
          audit: { missing: [], issues: [] },
          previousPrompt: '',
          attempt: 1,
        },
        {
          call: async () => {
            throw new AppError({ kind: 'validation', message: '未配置文本模型，无法改写重试提示词' })
          },
        },
      ),
    /未配置文本模型/,
  )
  await assert.rejects(
    () =>
      rewriteCoverIllustrationPrompt(
        {
          spec,
          cast,
          audit: { missing: [], issues: [] },
          previousPrompt: '',
          attempt: 1,
        },
        {
          call: async () => {
            throw new Error('网络异常')
          },
        },
      ),
    /提示词改写失败：网络异常/,
  )
  await assert.rejects(
    () =>
      rewriteCoverIllustrationPrompt(
        {
          spec,
          cast,
          audit: { missing: [], issues: [] },
          previousPrompt: '',
          attempt: 1,
        },
        {
          call: async () => {
            throw new AppError({ kind: 'aborted', message: '已停止' })
          },
        },
      ),
    (error) => error instanceof AppError && error.kind === 'aborted',
  )
})
