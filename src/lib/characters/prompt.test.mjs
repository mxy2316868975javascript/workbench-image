import assert from 'node:assert/strict'
import test from 'node:test'
import { buildImagePrompt, buildShotPrompt, SHEET_REQUIREMENTS } from './prompt.ts'

const card = {
  name: 'M 女孩',
  species: '人类',
  proportion: '七头身',
  face: '圆脸，黑框眼镜',
  palette: [{ id: 'p1', name: '主色', hex: '#a31621' }],
  outfit: '红色卫衣',
  markers: '黑帽，金色 M',
  lineStyle: '3D 卡通',
  style: '3D 卡通，金色 M',
  locks: ['黑帽', '金色 M'],
  flexible: '表情、姿势',
  notes: '',
  tags: [],
  shots: [],
  generation: {
    negativePrompt: '',
    seedMode: 'random',
    seed: null,
    consistency: { mode: 'off', threshold: 80, maxRetries: 0 },
  },
}

function shot(overrides) {
  return {
    id: 'shot-1',
    purpose: '头像',
    prompt: '',
    promptMode: 'full',
    negativePrompt: null,
    size: '1024x1024',
    seed: null,
    role: 'cover',
    referenceIds: [],
    candidateCount: 1,
    ...overrides,
  }
}

test('full 模式原样返回提示词，不追加画风、角色卡或固定要求', () => {
  const prompt = '3D cartoon avatar, black cap, gold M, red hoodie'
  const result = buildShotPrompt(card, shot({ prompt }))
  assert.equal(result, prompt)
  assert.ok(!result.includes('[画风]'))
  assert.ok(!result.includes('[角色卡]'))
  assert.ok(!result.includes(SHEET_REQUIREMENTS))
  assert.ok(!result.includes('不要出现任何文字'))
})

test('legacy 模式与旧 buildImagePrompt 输出一致', () => {
  const scene = '正面、侧面、背面全身，四宫格排布'
  const legacy = shot({ prompt: scene, promptMode: 'legacy', size: '1024x1536' })
  assert.equal(buildShotPrompt(card, legacy), buildImagePrompt(card, scene))
  assert.match(buildShotPrompt(card, legacy), /\[要求\]/)
  assert.match(buildShotPrompt(card, legacy), /同一角色设定图/)
})

test('legacy 模式带参考图时追加参考段，full 模式不追加', () => {
  const scene = '正面托腮'
  const legacy = shot({ prompt: scene, promptMode: 'legacy' })
  assert.match(buildShotPrompt(card, legacy, { referenceCount: 1 }), /\[参考\]/)

  const full = shot({ prompt: scene, referenceIds: ['ref-1'] })
  assert.equal(buildShotPrompt(card, full, { referenceCount: 1 }), scene)
})

test('空提示词在 full 模式下返回空串，交给上层校验', () => {
  assert.equal(buildShotPrompt(card, shot({ prompt: '   ' })), '')
})
