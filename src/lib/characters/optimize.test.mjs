import assert from 'node:assert/strict'
import test from 'node:test'
import { buildOptimizePatch, buildOptimizePrompt, parseOptimizeResult } from './optimize.ts'
import { MAX_EXPRESSIONS } from './types.ts'

function draft(overrides = {}) {
  return {
    name: '阿团',
    species: '人类',
    proportion: '2.5 头身',
    face: '圆脸，半睁眼',
    palette: [],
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
      negativePrompt: '',
      seedMode: 'random',
      seed: null,
      consistency: { mode: 'off', threshold: 80, maxRetries: 0 },
    },
    threeViewsInitialized: false,
    ...overrides,
  }
}

function result(overrides = {}) {
  return {
    persona: {
      personality: '嘴硬心软',
      voice: '短句，口头禅是「随你」',
      background: '旧城小店店主',
      boundaries: ['不卖萌'],
    },
    palette: [{ id: 'proposed', name: '头发', role: 'accent', hex: '#111111' }],
    expressions: [{ id: 'proposed-expr', name: '无语', description: '半睁眼', imageId: null }],
    poses: [{ id: 'proposed-pose', name: '趴桌', description: '脸贴手臂', imageId: null }],
    suggestions: ['补充服装变体'],
    ...overrides,
  }
}

test('只补空缺：保留已有 persona 字段，只填空白项', () => {
  const base = draft({
    persona: { personality: '已有性格', voice: '', background: '', boundaries: [] },
  })
  const patch = buildOptimizePatch(base, result(), false)

  assert.equal(patch.persona?.personality, '已有性格')
  assert.equal(patch.persona?.voice, '短句，口头禅是「随你」')
  assert.equal(patch.persona?.background, '旧城小店店主')
  assert.deepEqual(patch.persona?.boundaries, ['不卖萌'])
})

test('只补空缺：色板非空时只更新 role，保留原 id、部位和 hex', () => {
  const base = draft({
    palette: [{ id: 'p1', name: '头发', role: 'primary', hex: '#111111' }],
  })
  const patch = buildOptimizePatch(base, result(), false)

  assert.equal(patch.palette?.length, 1)
  assert.deepEqual(patch.palette?.[0], { id: 'p1', name: '头发', role: 'accent', hex: '#111111' })
})

test('只补空缺：色板为空时采用模型配色', () => {
  const patch = buildOptimizePatch(draft(), result(), false)

  assert.equal(patch.palette?.length, 1)
  assert.equal(patch.palette?.[0].role, 'accent')
  assert.equal(patch.palette?.[0].hex, '#111111')
})

test('只补空缺：表情/动作非空时整块跳过，为空时采用并生成新 id', () => {
  const base = draft({
    poses: [{ id: 'old-pose', name: '旧动作', description: '', imageId: null }],
  })
  const patch = buildOptimizePatch(base, result(), false)

  assert.equal(patch.expressions?.length, 1)
  assert.notEqual(patch.expressions?.[0].id, 'proposed-expr')
  assert.equal(patch.poses, undefined)
})

test('覆盖重写：persona、配色、表情和动作都替换', () => {
  const base = draft({
    persona: { personality: '旧性格', voice: '旧语气', background: '', boundaries: [] },
    expressions: [{ id: 'old', name: '旧表情', description: '', imageId: null }],
  })
  const patch = buildOptimizePatch(base, result(), true)

  assert.equal(patch.persona?.personality, '嘴硬心软')
  assert.equal(patch.palette?.length, 1)
  assert.equal(patch.expressions?.length, 1)
  assert.equal(patch.poses?.length, 1)
})

test('没有实际改动时返回空 patch', () => {
  const value = result()
  const base = draft({
    persona: value.persona,
    palette: [{ id: 'p1', name: '头发', role: 'accent', hex: '#111111' }],
    expressions: [{ id: 'e1', name: '无语', description: '', imageId: null }],
    poses: [{ id: 'p1', name: '趴桌', description: '', imageId: null }],
  })

  assert.deepEqual(buildOptimizePatch(base, value, false), {})
})

test('解析模型结果：容忍代码围栏，丢弃非法配色和重复边界，限制数量', () => {
  const raw = `\`\`\`json
${JSON.stringify({
  persona: { personality: '  嘴硬心软  ', voice: '', background: '', boundaries: ['不卖萌', '不卖萌'] },
  palette: [
    { name: '头发', role: 'primary', hex: '#AABBCC' },
    { name: '坏颜色', hex: 'red' },
  ],
  expressions: Array.from({ length: MAX_EXPRESSIONS + 3 }, (_, index) => ({
    name: `表情${index + 1}`,
    description: '描述',
  })),
  poses: [{ name: '', description: '没有名字' }],
  suggestions: [' 补充服装变体 ', 42, '再加一个表情'],
})}
\`\`\``

  const parsed = parseOptimizeResult(raw)
  assert.equal(parsed.persona?.personality, '嘴硬心软')
  assert.deepEqual(parsed.persona?.boundaries, ['不卖萌'])
  assert.equal(parsed.palette?.length, 1)
  assert.equal(parsed.palette?.[0].hex, '#aabbcc')
  assert.equal(parsed.expressions?.length, MAX_EXPRESSIONS)
  assert.deepEqual(parsed.poses, [])
  assert.deepEqual(parsed.suggestions, ['补充服装变体', '再加一个表情'])
})

test('优化提示词区分只补空缺和覆盖重写', () => {
  assert.match(buildOptimizePrompt({ draft: draft(), overwrite: false }), /只补空缺/)
  assert.match(buildOptimizePrompt({ draft: draft(), overwrite: true }), /覆盖重写/)
})
