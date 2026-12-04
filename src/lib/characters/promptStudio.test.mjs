import assert from 'node:assert/strict'
import test from 'node:test'
import { SHEET_REQUIREMENTS } from './prompt.ts'
import { buildPromptStudioDraft, PROMPT_STUDIO_GENERATION } from './promptStudio.ts'
import { validateDraft } from './validate.ts'

test('提示词生图草稿使用 full 镜头并保留完整提示词和参数', () => {
  const prompt = '3D cartoon avatar, black cap, gold M, red hoodie'
  const draft = buildPromptStudioDraft({
    name: '  我的头像  ',
    prompt: `  ${prompt}  `,
    negativePrompt: '  letter A, blurry  ',
    size: '1024x1024',
    seed: 42,
    referenceIds: ['ref-1', 'ref-2'],
  })

  assert.equal(draft.name, '我的头像')
  assert.deepEqual(draft.tags, ['头像'])
  assert.equal(draft.shots.length, 4)
  assert.equal(draft.threeViewsInitialized, true)

  const shot = draft.shots[0]
  assert.equal(shot.prompt, prompt)
  assert.equal(shot.promptMode, 'full')
  assert.equal(shot.negativePrompt, 'letter A, blurry')
  assert.equal(shot.size, '1024x1024')
  assert.equal(shot.seed, 42)
  assert.equal(shot.role, 'cover')
  assert.deepEqual(shot.referenceIds, ['ref-1', 'ref-2'])
  assert.equal(shot.candidateCount, 1)
  assert.ok(!shot.prompt.includes(SHEET_REQUIREMENTS))

  const views = draft.shots.slice(1)
  assert.deepEqual(
    views.map((view) => view.view),
    ['front', 'side', 'back'],
  )
  for (const view of views) {
    assert.equal(view.promptMode, 'full')
    assert.equal(view.size, '1024x1536')
    assert.equal(view.role, 'reference')
    assert.ok(view.negativePrompt)
    assert.deepEqual(view.referenceIds, [])
  }

  assert.deepEqual(draft.generation, PROMPT_STUDIO_GENERATION)
  assert.deepEqual(validateDraft(draft, 0), [])
})

test('提示词生图没有名称时默认 IP 头像，尺寸为空时回退 1024x1024', () => {
  const draft = buildPromptStudioDraft({
    name: '   ',
    prompt: 'avatar prompt',
    negativePrompt: '',
    size: '   ',
    seed: null,
    referenceIds: [],
  })

  assert.equal(draft.name, 'IP 头像')
  assert.equal(draft.shots[0].size, '1024x1024')
  assert.equal(draft.shots[0].negativePrompt, '')
  assert.equal(draft.shots[0].seed, null)
  assert.deepEqual(draft.shots[0].referenceIds, [])
  assert.deepEqual(validateDraft(draft, 0), [])
})
