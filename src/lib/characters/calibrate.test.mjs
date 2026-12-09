import assert from 'node:assert/strict'
import test from 'node:test'
import { calibrateCharacter, DEFAULT_CALIBRATE_THRESHOLD, TRIAL_SHOT_PROMPT } from './calibrate.ts'

function draft(overrides = {}) {
  return {
    name: '阿团',
    species: '人类',
    proportion: '2.5 头身',
    face: '圆脸，半睁眼',
    palette: [{ id: 'p1', name: '头发', role: 'primary', hex: '#8a9a5b' }],
    outfit: '灰绿衣裙',
    markers: '花簪',
    lineStyle: '细软线稿',
    style: '手绘',
    locks: ['圆脸'],
    flexible: '表情、姿势',
    acting: '脸保持丧萌',
    notes: '',
    tags: [],
    persona: { personality: '', voice: '', background: '', boundaries: [] },
    expressions: [],
    poses: [],
    shots: [],
    generation: {
      negativePrompt: '文字、水印',
      seedMode: 'random',
      seed: null,
      consistency: { mode: 'off', threshold: 80, maxRetries: 0 },
    },
    threeViewsInitialized: false,
    ...overrides,
  }
}

function setup(overrides = {}) {
  const calls = { generate: [], score: [], repair: [] }
  const deps = {
    generate: async (input) => {
      calls.generate.push(input)
      return `data:image/png;base64,round-${calls.generate.length}`
    },
    score: async (input) => {
      calls.score.push(input)
      return { score: 90, issues: [] }
    },
    repair: async (input) => {
      calls.repair.push(input)
      return { reason: '眼睛改下垂', face: '圆脸，下垂眼' }
    },
    ...overrides,
  }
  return { deps, calls }
}

test('首轮达标就停，不调用修卡', async () => {
  const { deps, calls } = setup()

  const result = await calibrateCharacter({ draft: draft(), referenceImages: ['data:image/png;base64,ref'] }, deps)

  assert.equal(result.accepted, true)
  assert.equal(result.rounds.length, 1)
  assert.equal(result.best.round, 1)
  assert.equal(calls.generate.length, 1)
  assert.equal(calls.repair.length, 0)
})

test('提示词走 legacy 拼接，包含角色卡、参考段和试拍指令', async () => {
  const { deps, calls } = setup()

  await calibrateCharacter({ draft: draft(), referenceImages: ['data:image/png;base64,ref'] }, deps)
  const prompt = calls.generate[0].prompt

  assert.match(prompt, /\[画风\]/)
  assert.match(prompt, /\[角色卡\]/)
  assert.match(prompt, /\[画面\]/)
  assert.match(prompt, /\[参考\]/)
  assert.match(prompt, /圆脸，半睁眼/)
  assert.match(prompt, new RegExp(TRIAL_SHOT_PROMPT.slice(0, 6)))
  assert.equal(calls.generate[0].negativePrompt, '文字、水印')
})

test('次轮达标时，第二轮用的是修过的卡', async () => {
  let scored = 0
  const { deps, calls } = setup({
    score: async () => {
      scored += 1
      return scored === 1 ? { score: 58, issues: ['眼睛太圆'] } : { score: 88, issues: [] }
    },
  })

  const result = await calibrateCharacter({ draft: draft(), referenceImages: ['data:image/png;base64,ref'] }, deps)

  assert.equal(result.accepted, true)
  assert.equal(result.rounds.length, 2)
  assert.equal(calls.repair.length, 1)
  assert.deepEqual(calls.repair[0].issues, ['眼睛太圆'])
  assert.equal(result.rounds[1].draft.face, '圆脸，下垂眼')
  assert.equal(result.rounds[1].reason, '眼睛改下垂')
  assert.equal(result.rounds[0].reason, null)
})

test('全程不达标返回最高分那轮', async () => {
  const scores = [55, 70, 62]
  let index = 0
  const { deps } = setup({
    score: async () => ({ score: scores[index++], issues: ['不一致'] }),
  })

  const result = await calibrateCharacter(
    { draft: draft(), referenceImages: ['data:image/png;base64,ref'], threshold: 80, maxRounds: 3 },
    deps,
  )

  assert.equal(result.accepted, false)
  assert.equal(result.rounds.length, 3)
  assert.equal(result.best.score, 70)
  assert.equal(result.best.round, 2)
})

test('分数相同时保留较早的一轮', async () => {
  const { deps } = setup({ score: async () => ({ score: 60, issues: ['x'] }) })

  const result = await calibrateCharacter(
    { draft: draft(), referenceImages: ['data:image/png;base64,ref'], maxRounds: 2 },
    deps,
  )

  assert.equal(result.best.round, 1)
})

test('没有参考图直接抛错', async () => {
  const { deps, calls } = setup()

  await assert.rejects(
    () => calibrateCharacter({ draft: draft(), referenceImages: ['  ', ''] }, deps),
    /至少需要一张参考图/,
  )
  assert.equal(calls.generate.length, 0)
})

test('评分不可用时抛错，不静默当作未达标', async () => {
  const { deps } = setup({ score: async () => null })

  await assert.rejects(
    () => calibrateCharacter({ draft: draft(), referenceImages: ['data:image/png;base64,ref'] }, deps),
    /一致性评分不可用/,
  )
})

test('出图返回空字符串时抛错', async () => {
  const { deps } = setup({ generate: async () => '  ' })

  await assert.rejects(
    () => calibrateCharacter({ draft: draft(), referenceImages: ['data:image/png;base64,ref'] }, deps),
    /没有拿到图片/,
  )
})

test('abort 后不再继续下一轮', async () => {
  const controller = new AbortController()
  const { deps, calls } = setup({
    score: async () => {
      controller.abort()
      return { score: 50, issues: ['x'] }
    },
  })

  await assert.rejects(
    () =>
      calibrateCharacter(
        {
          draft: draft(),
          referenceImages: ['data:image/png;base64,ref'],
          maxRounds: 3,
          signal: controller.signal,
        },
        deps,
      ),
    /校准已取消/,
  )
  assert.equal(calls.generate.length, 1)
  assert.equal(calls.repair.length, 0)
})

test('onRound 每轮回调一次', async () => {
  const seen = []
  let scored = 0
  const { deps } = setup({
    score: async () => {
      scored += 1
      return { score: scored === 1 ? 50 : 90, issues: [] }
    },
  })

  await calibrateCharacter(
    {
      draft: draft(),
      referenceImages: ['data:image/png;base64,ref'],
      onRound: (trial) => seen.push(trial.round),
    },
    deps,
  )

  assert.deepEqual(seen, [1, 2])
})

test('threshold 夹到 0-100，maxRounds 夹到 1-6', async () => {
  const { deps } = setup({ score: async () => ({ score: 100, issues: [] }) })

  const result = await calibrateCharacter(
    { draft: draft(), referenceImages: ['data:image/png;base64,ref'], threshold: 500, maxRounds: 99 },
    deps,
  )

  assert.equal(result.accepted, true)
  assert.equal(result.rounds.length, 1)
})

test('默认阈值是 80', () => {
  assert.equal(DEFAULT_CALIBRATE_THRESHOLD, 80)
})
