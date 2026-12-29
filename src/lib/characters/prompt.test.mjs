import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCharacterPrompt, buildImagePrompt, buildShotPrompt, SHEET_REQUIREMENTS } from './prompt.ts'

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

test('配色按主色/辅色/点缀输出部位', () => {
  const withRoles = {
    ...card,
    palette: [
      { id: 'p1', name: '头发', role: 'primary', hex: '#33251f' },
      { id: 'p2', name: '皮肤', role: 'secondary', hex: '#f7dcc6' },
      { id: 'p3', name: '花簪', role: 'accent', hex: '#a8543f' },
    ],
  }
  const prompt = buildCharacterPrompt(withRoles)

  assert.match(prompt, /主色·头发 #33251f/)
  assert.match(prompt, /辅色·皮肤 #f7dcc6/)
  assert.match(prompt, /点缀·花簪 #a8543f/)
})

test('persona 不进入图片提示词', () => {
  const withPersona = {
    ...card,
    persona: {
      personality: '嘴硬心软',
      voice: '短句，口头禅是「随你」',
      background: '旧城小店店主',
      boundaries: ['不卖萌', '不灌鸡汤'],
    },
  }

  const image = buildImagePrompt(withPersona, '正面')
  assert.ok(!image.includes('嘴硬心软'))
  assert.ok(!image.includes('内容边界'))
})

test('buildCharacterPrompt 支持排除线条字段，供双格工作流统一画风', () => {
  const withStyle = buildCharacterPrompt(card)
  assert.match(withStyle, /线条：3D 卡通/)
  const identityOnly = buildCharacterPrompt(card, { includeLineStyle: false })
  assert.ok(!identityOnly.includes('线条：'))
  assert.ok(!identityOnly.includes('3D 卡通'))
  assert.match(identityOnly, /服装：红色卫衣/)
  assert.match(identityOnly, /禁改：黑帽、金色 M/)
})
