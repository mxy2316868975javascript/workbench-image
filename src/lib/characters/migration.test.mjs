import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createCharacterShot,
  createDefaultShots,
  draftFromCard,
  ensureThreeViewShots,
  normalizeDraft,
  withDefaultShots,
} from './draft.ts'
import { SHEET_REQUIREMENTS } from './prompt.ts'
import { CARD_SCHEMA_VERSION, SHOT_PROMPT_MAX_LENGTH } from './types.ts'
import { sanitizeCard, validateDraft } from './validate.ts'

function oldCard() {
  return {
    id: 'old-card',
    name: '旧卡',
    shots: [
      {
        id: 'old-shot',
        purpose: '封面',
        prompt: '正面、侧面、背面全身',
        size: '1024x1536',
        role: 'cover',
        referenceIds: [],
      },
    ],
    generation: {
      negativePrompt: '不要文字',
      seedMode: 'fixed',
      seed: 123,
      consistency: { mode: 'off', threshold: 80, maxRetries: 0 },
    },
  }
}

test('旧卡缺字段时按 legacy 读取，新字段给默认值', () => {
  const card = sanitizeCard(oldCard())
  assert.ok(card)
  assert.equal(card.schemaVersion, CARD_SCHEMA_VERSION)
  assert.equal(card.shots[0].promptMode, 'legacy')
  assert.equal(card.shots[0].negativePrompt, null)
  assert.equal(card.shots[0].seed, null)
  assert.equal(card.shots[0].candidateCount, 1)
  assert.equal(card.shots[0].view, null)
  assert.equal(card.threeViewsInitialized, false)
})

test('full 镜头的新字段能读回、规范化并保留', () => {
  const card = sanitizeCard({
    ...oldCard(),
    shots: [
      {
        id: 'full-shot',
        purpose: '头像',
        prompt: '3D cartoon avatar, black cap, gold M, red hoodie',
        promptMode: 'full',
        negativePrompt: '',
        size: '1024x1024',
        seed: 42,
        role: 'cover',
        referenceIds: [],
        candidateCount: 2,
      },
    ],
  })
  assert.ok(card)
  const shot = card.shots[0]
  assert.equal(shot.promptMode, 'full')
  assert.equal(shot.negativePrompt, '')
  assert.equal(shot.seed, 42)
  assert.equal(shot.candidateCount, 2)

  const normalized = normalizeDraft(draftFromCard(card))
  assert.equal(normalized.shots[0].promptMode, 'full')
  assert.equal(normalized.shots[0].negativePrompt, '')
  assert.equal(normalized.shots[0].seed, 42)
  assert.equal(normalized.shots[0].candidateCount, 2)
})

test('新镜头和默认镜头都是 full，默认提示词包含可见的设定图要求', () => {
  const shot = createCharacterShot()
  assert.equal(shot.promptMode, 'full')
  assert.equal(shot.negativePrompt, null)
  assert.equal(shot.seed, null)
  assert.equal(shot.candidateCount, 1)
  assert.equal(shot.role, 'reference')

  for (const item of createDefaultShots()) {
    assert.equal(item.promptMode, 'full')
    assert.match(item.prompt, new RegExp(SHEET_REQUIREMENTS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
})

test('旧卡补默认镜头时保持 legacy，让画风和角色字段继续生效', () => {
  const card = sanitizeCard(oldCard())
  assert.ok(card)
  const restored = withDefaultShots({ ...draftFromCard(card), shots: [] })
  for (const shot of restored.shots) {
    assert.equal(shot.promptMode, 'legacy')
    assert.ok(!shot.prompt.includes(SHEET_REQUIREMENTS))
  }
})

test('旧卡打开时补三视图槽位，重复调用不重复，删除后不复活', () => {
  const card = sanitizeCard(oldCard())
  assert.ok(card)
  const base = draftFromCard(card)
  assert.equal(base.threeViewsInitialized, false)

  const withViews = ensureThreeViewShots(base)
  assert.equal(withViews.threeViewsInitialized, true)
  assert.equal(withViews.shots.length, 4)
  assert.deepEqual(
    withViews.shots.slice(1).map((shot) => shot.view),
    ['front', 'side', 'back'],
  )

  assert.equal(ensureThreeViewShots(withViews).shots.length, 4)

  const deleted = { ...withViews, shots: withViews.shots.filter((shot) => shot.view !== 'front') }
  assert.equal(ensureThreeViewShots(deleted).shots.length, 3)
})

test('校验会拦住超长提示词、超长负向词、非法 seed 和候选数', () => {
  const card = sanitizeCard(oldCard())
  assert.ok(card)
  const errors = validateDraft(
    {
      ...card,
      shots: [
        {
          ...card.shots[0],
          prompt: 'x'.repeat(SHOT_PROMPT_MAX_LENGTH + 1),
          negativePrompt: 'y'.repeat(601),
          seed: -1,
          candidateCount: 3,
        },
      ],
    },
    0,
  )
  assert.ok(errors.some((item) => item.includes('提示词最多')))
  assert.ok(errors.some((item) => item.includes('负向词最多')))
  assert.ok(errors.some((item) => item.includes('seed 需要非负整数')))
  assert.ok(errors.some((item) => item.includes('候选数需要是 1、2 或 4')))
})

test('旧卡补齐 persona、配色角色和表情动作默认值', () => {
  const card = sanitizeCard({
    ...oldCard(),
    palette: [{ id: 'p1', name: '点缀', hex: '#A8543F' }],
  })
  assert.ok(card)

  assert.deepEqual(card.persona, { personality: '', voice: '', background: '', boundaries: [] })
  assert.equal(card.palette[0].role, 'accent')
  assert.deepEqual(card.expressions, [])
  assert.deepEqual(card.poses, [])

  const draft = normalizeDraft(draftFromCard(card))
  assert.deepEqual(draft.persona, { personality: '', voice: '', background: '', boundaries: [] })
  assert.deepEqual(draft.expressions, [])
  assert.deepEqual(validateDraft(draft, 0), [])
})

test('persona、配色角色和表情动作能读回并规范化', () => {
  const card = sanitizeCard({
    ...oldCard(),
    palette: [{ id: 'p1', name: '头发', role: 'primary', hex: '#33251F' }],
    persona: {
      personality: '  嘴硬心软  ',
      voice: '短句',
      background: '旧城小店',
      boundaries: ['不卖萌', '不卖萌', '不灌鸡汤'],
    },
    expressions: [{ id: 'expr-1', name: '无语', description: '半睁眼', imageId: 'img-1' }],
    poses: [{ id: 'pose-1', name: '趴桌', description: '脸贴手臂', imageId: null }],
  })
  assert.ok(card)

  assert.equal(card.palette[0].hex, '#33251f')
  assert.equal(card.persona.personality, '嘴硬心软')
  assert.deepEqual(card.persona.boundaries, ['不卖萌', '不灌鸡汤'])
  assert.equal(card.expressions[0].imageId, 'img-1')
  assert.equal(card.poses[0].imageId, null)

  const draft = normalizeDraft(draftFromCard(card))
  assert.equal(draft.persona.personality, '嘴硬心软')
  assert.equal(draft.expressions[0].description, '半睁眼')
  assert.deepEqual(validateDraft(draft, 0), [])
})
