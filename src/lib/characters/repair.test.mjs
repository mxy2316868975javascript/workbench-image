import assert from 'node:assert/strict'
import test from 'node:test'
import { applyRepair, buildRepairPrompt, parseRepairResult, REPAIR_TEXT_MAX } from './repair.ts'
import { MAX_LOCKS } from './types.ts'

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
      negativePrompt: '文字',
      seedMode: 'random',
      seed: null,
      consistency: { mode: 'off', threshold: 80, maxRetries: 0 },
    },
    threeViewsInitialized: false,
    ...overrides,
  }
}

test('parseRepairResult 只保留模型给出的字段', () => {
  const result = parseRepairResult(
    JSON.stringify({
      face: '圆脸，下垂眼',
      reason: '眼睛画得太圆',
      palette: [{ name: '头发', role: 'primary', hex: '#8a9a5b' }],
    }),
  )

  assert.equal(result.face, '圆脸，下垂眼')
  assert.equal(result.reason, '眼睛画得太圆')
  assert.equal(result.outfit, undefined)
  assert.equal(result.palette?.length, 1)
  assert.equal(result.palette?.[0]?.hex, '#8a9a5b')
})

test('parseRepairResult 容忍代码围栏和多余字段', () => {
  const result = parseRepairResult('```json\n{"outfit":"灰绿连衣裙，腰带","reason":"服装结构不准","extra":1}\n```')

  assert.equal(result.outfit, '灰绿连衣裙，腰带')
  assert.equal(result.reason, '服装结构不准')
  assert.equal('extra' in result, false)
})

test('parseRepairResult 丢弃非法 hex，色板为空时不输出字段', () => {
  const result = parseRepairResult(JSON.stringify({ palette: [{ name: '头发', hex: '绿色' }], reason: '配色偏了' }))

  assert.equal(result.palette, undefined)
  assert.equal(result.reason, '配色偏了')
})

test('parseRepairResult 缺少 reason 时给默认文案', () => {
  const result = parseRepairResult('{"face":"圆脸"}')

  assert.equal(result.reason, '模型没有说明改动理由')
})

test('parseRepairResult 截断超长描述并去重 locks', () => {
  const result = parseRepairResult(
    JSON.stringify({
      face: '脸'.repeat(REPAIR_TEXT_MAX + 80),
      appendLocks: ['花簪', '花簪', '', '眼角泪痣'],
      reason: 'x',
    }),
  )

  assert.equal(result.face?.length, REPAIR_TEXT_MAX)
  assert.deepEqual(result.appendLocks, ['花簪', '眼角泪痣'])
})

test('applyRepair 只覆盖非空字段并返回新对象', () => {
  const before = draft()
  const next = applyRepair(before, { face: '圆脸，下垂眼', reason: 'x' })

  assert.equal(next.face, '圆脸，下垂眼')
  assert.equal(next.outfit, before.outfit)
  assert.notEqual(next, before)
  assert.equal(before.face, '圆脸，半睁眼')
})

test('applyRepair 追加 locks 时去重', () => {
  const next = applyRepair(draft({ locks: ['圆脸'] }), { appendLocks: ['圆脸', '花簪'], reason: 'x' })

  assert.deepEqual(next.locks, ['圆脸', '花簪'])
})

test('applyRepair 不删除已有 locks，超出上限时丢弃新增项', () => {
  const locks = Array.from({ length: MAX_LOCKS }, (_, index) => `特征${index}`)
  const next = applyRepair(draft({ locks }), { appendLocks: ['新增特征'], reason: 'x' })

  assert.equal(next.locks.length, MAX_LOCKS)
  assert.equal(next.locks.includes('新增特征'), false)
  assert.deepEqual(next.locks, locks)
})

test('applyRepair 对直接构造的超长描述也做截断', () => {
  const next = applyRepair(draft(), { face: '脸'.repeat(REPAIR_TEXT_MAX + 50), reason: 'x' })

  assert.equal(next.face.length, REPAIR_TEXT_MAX)
})

test('buildRepairPrompt 带编号 issues 和当前卡字段', () => {
  const prompt = buildRepairPrompt({ draft: draft(), issues: ['配色偏冷', '缺少花簪'] })

  assert.match(prompt, /1\. 配色偏冷/)
  assert.match(prompt, /2\. 缺少花簪/)
  assert.match(prompt, /圆脸，半睁眼/)
  assert.match(prompt, /#8a9a5b/)
})

test('buildRepairPrompt 在 issues 为空时给出自查提示', () => {
  const prompt = buildRepairPrompt({ draft: draft(), issues: [] })

  assert.match(prompt, /评分没有给出具体问题/)
})
