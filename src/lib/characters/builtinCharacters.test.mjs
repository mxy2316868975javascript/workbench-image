import assert from 'node:assert/strict'
import test from 'node:test'
import { PROMPT_PRESETS } from '../promptPresets.ts'
import {
  buildProfessionalAdvisorDraft,
  buildProfessionalLeadDraft,
  buildProfessionalSpecialistDraft,
  buildTwinTailsDraft,
  PROFESSIONAL_ADVISOR_PRESET_ID,
  PROFESSIONAL_LEAD_PRESET_ID,
  PROFESSIONAL_SPECIALIST_PRESET_ID,
  TWIN_TAILS_PRESET_ID,
} from './builtinCharacters.ts'
import { validateDraft } from './validate.ts'

test('内置双马尾角色使用 full 镜头和双马尾预设', () => {
  const preset = PROMPT_PRESETS.find((item) => item.id === TWIN_TAILS_PRESET_ID)
  assert.ok(preset)

  const draft = buildTwinTailsDraft()
  assert.equal(draft.name, '双马尾')
  assert.equal(draft.notes, '内置示例：2D 双马尾')
  assert.deepEqual(draft.tags, ['头像', '女性', '2D', '双马尾'])
  assert.equal(draft.shots.length, 4)
  assert.equal(draft.threeViewsInitialized, true)

  const shot = draft.shots[0]
  assert.equal(shot.prompt, preset.prompt)
  assert.equal(shot.negativePrompt, preset.negativePrompt)
  assert.equal(shot.promptMode, 'full')
  assert.equal(shot.role, 'cover')
  assert.equal(shot.size, '1024x1024')

  assert.deepEqual(
    draft.shots.slice(1).map((view) => view.view),
    ['front', 'side', 'back'],
  )
  assert.deepEqual(validateDraft(draft, 0), [])
})

test('内置专业角色各自使用对应预设，并带三视图槽位', () => {
  const cases = [
    {
      presetId: PROFESSIONAL_ADVISOR_PRESET_ID,
      name: '知性顾问',
      notes: '内置示例：专业头像 · 知性顾问',
      build: buildProfessionalAdvisorDraft,
    },
    {
      presetId: PROFESSIONAL_LEAD_PRESET_ID,
      name: '干练主理人',
      notes: '内置示例：专业头像 · 干练主理人',
      build: buildProfessionalLeadDraft,
    },
    {
      presetId: PROFESSIONAL_SPECIALIST_PRESET_ID,
      name: '温柔专家',
      notes: '内置示例：专业头像 · 温柔专家',
      build: buildProfessionalSpecialistDraft,
    },
  ]

  for (const item of cases) {
    const preset = PROMPT_PRESETS.find((entry) => entry.id === item.presetId)
    assert.ok(preset)
    const draft = item.build()
    assert.equal(draft.name, item.name)
    assert.equal(draft.notes, item.notes)
    assert.deepEqual(draft.tags, ['头像', '女性', '专业'])
    assert.equal(draft.shots.length, 4)
    assert.equal(draft.shots[0].prompt, preset.prompt)
    assert.equal(draft.shots[0].negativePrompt, preset.negativePrompt)
    assert.equal(draft.shots[0].role, 'cover')
    assert.deepEqual(
      draft.shots.slice(1).map((view) => view.view),
      ['front', 'side', 'back'],
    )
    assert.deepEqual(validateDraft(draft, 0), [])
  }
})
