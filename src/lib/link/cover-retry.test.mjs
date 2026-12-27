import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCoverCast } from './cover-director.ts'
import { runCoverGenerationAttempts } from './cover-retry.ts'
import { parseCoverSpec } from './cover-spec.ts'

function sampleSpec() {
  return parseCoverSpec({
    aspectRatio: '3:4',
    background: '暖米白纸底',
    style: { artStyle: '粗黑描边扁平手绘' },
    texts: [{ id: 't1', text: '主标题', role: 'title', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.12 } }],
    characters: [
      {
        id: 'char-1',
        name: '厨师',
        role: '厨师',
        description: '白色厨师服',
        pose: '烹饪',
        props: ['锅铲'],
        mascot: '',
        box: { x: 0.2, y: 0.3, width: 0.3, height: 0.4 },
      },
    ],
    elements: [
      {
        id: 'el-1',
        kind: 'prop',
        label: '平底锅',
        description: '黑色平底锅',
        box: { x: 0.5, y: 0.5, width: 0.2, height: 0.2 },
      },
    ],
  })
}

function inputFor(spec) {
  return {
    spec,
    cast: buildCoverCast(spec, 7),
    forbiddenCopy: ['主标题'],
    guideDataUrl: 'data:image/png;base64,guide',
  }
}

test('cover audit failure calls LLM rewrite before second image generation', async () => {
  const spec = sampleSpec()
  const calls = []
  const rewrites = []
  const statuses = []
  let auditCalls = 0
  const result = await runCoverGenerationAttempts(
    { ...inputFor(spec), onStatus: (message) => statuses.push(message) },
    {
      generate: async ({ attempt, prompt }) => {
        calls.push({ attempt, prompt })
        return { dataUrl: `data:image/png;base64,${attempt}`, prompt, seed: attempt }
      },
      audit: async () => {
        auditCalls += 1
        if (auditCalls === 1) return { matched: false, missing: ['缺少角色 1 厨师'], issues: ['细节不足'] }
        return { matched: true, missing: [], issues: [] }
      },
      rewrite: async (input) => {
        rewrites.push(input)
        return {
          scene: '厨师在左侧颠勺，前景放大黑色平底锅，右侧角色清晰挥手。',
          fixes: ['补齐角色 1 厨师和元素 1 平底锅'],
        }
      },
    },
  )
  assert.equal(calls.length, 2)
  assert.equal(rewrites.length, 1)
  assert.deepEqual(rewrites[0].audit.missing, ['缺少角色 1 厨师'])
  assert.equal(rewrites[0].attempt, 1)
  assert.ok(rewrites[0].previousPrompt.includes('最高优先级硬性要求'))
  assert.ok(calls[0].prompt.includes('最高优先级硬性要求'))
  assert.ok(calls[1].prompt.includes('画面重写方案'))
  assert.ok(calls[1].prompt.includes('厨师在左侧颠勺'))
  assert.ok(calls[1].prompt.includes('本次重绘修正重点'))
  assert.ok(calls[1].prompt.includes('最高优先级硬性要求'))
  assert.ok(calls[1].prompt.includes('共 1 个角色，一个都不能少'))
  assert.ok(calls[1].prompt.includes('共 1 项，一个都不能少'))
  assert.ok(!calls[1].prompt.includes('主标题'))
  assert.ok(statuses.includes('封面重绘 · AI 正在改写并丰富提示词后重试'))
  assert.equal(result.seed, 1)
})

test('cover retry does not call LLM when first audit passes', async () => {
  const spec = sampleSpec()
  let rewrites = 0
  let generates = 0
  const result = await runCoverGenerationAttempts(inputFor(spec), {
    generate: async ({ prompt }) => {
      generates += 1
      return { dataUrl: 'data:image/png;base64,0', prompt, seed: 0 }
    },
    audit: async () => ({ matched: true, missing: [], issues: [] }),
    rewrite: async () => {
      rewrites += 1
      return { scene: '', fixes: [] }
    },
  })
  assert.equal(generates, 1)
  assert.equal(rewrites, 0)
  assert.equal(result.audit.matched, true)
})

test('cover retry stops without second image when LLM rewrite fails or audit still fails', async () => {
  const spec = sampleSpec()
  let generates = 0
  await assert.rejects(
    () =>
      runCoverGenerationAttempts(inputFor(spec), {
        generate: async ({ prompt }) => {
          generates += 1
          return { dataUrl: 'data:image/png;base64,0', prompt, seed: 0 }
        },
        audit: async () => ({ matched: false, missing: ['缺少元素 1'], issues: [] }),
        rewrite: async () => {
          throw new Error('未配置文本模型，无法改写重试提示词')
        },
      }),
    /未配置文本模型/,
  )
  assert.equal(generates, 1)

  generates = 0
  let rewrites = 0
  await assert.rejects(
    () =>
      runCoverGenerationAttempts(inputFor(spec), {
        generate: async ({ prompt }) => {
          generates += 1
          return { dataUrl: 'data:image/png;base64,0', prompt, seed: 0 }
        },
        audit: async () => ({ matched: false, missing: ['缺少元素 1'], issues: [] }),
        rewrite: async () => {
          rewrites += 1
          return { scene: '丰富后的画面', fixes: ['补齐元素 1'] }
        },
      }),
    /已重试 1 次仍存在/,
  )
  assert.equal(generates, 2)
  assert.equal(rewrites, 1)
})
