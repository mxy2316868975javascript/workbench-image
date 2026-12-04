import { PROMPT_PRESETS } from '../promptPresets.ts'
import { buildPromptStudioDraft } from './promptStudio.ts'
import type { CharacterDraft } from './types'

export const TWIN_TAILS_PRESET_ID = 'avatar-female-2d-twintails'
export const PROFESSIONAL_ADVISOR_PRESET_ID = 'avatar-professional-advisor'
export const PROFESSIONAL_LEAD_PRESET_ID = 'avatar-professional-lead'
export const PROFESSIONAL_SPECIALIST_PRESET_ID = 'avatar-professional-specialist'

function buildPresetDraft(presetId: string, name: string, notes: string, tags: string[]): CharacterDraft {
  const preset = PROMPT_PRESETS.find((item) => item.id === presetId)
  if (!preset) throw new Error(`缺少提示词预设：${presetId}`)

  const draft = buildPromptStudioDraft({
    name,
    prompt: preset.prompt,
    negativePrompt: preset.negativePrompt,
    size: preset.size,
    seed: null,
    referenceIds: [],
  })

  return {
    ...draft,
    notes,
    tags,
  }
}

/** 内置示例角色：2D 双马尾。图片由 features/characters/seed 写入封面。 */
export function buildTwinTailsDraft(): CharacterDraft {
  return buildPresetDraft(TWIN_TAILS_PRESET_ID, '双马尾', '内置示例：2D 双马尾', ['头像', '女性', '2D', '双马尾'])
}

/** 内置示例角色：知性顾问。 */
export function buildProfessionalAdvisorDraft(): CharacterDraft {
  return buildPresetDraft(PROFESSIONAL_ADVISOR_PRESET_ID, '知性顾问', '内置示例：专业头像 · 知性顾问', [
    '头像',
    '女性',
    '专业',
  ])
}

/** 内置示例角色：干练主理人。 */
export function buildProfessionalLeadDraft(): CharacterDraft {
  return buildPresetDraft(PROFESSIONAL_LEAD_PRESET_ID, '干练主理人', '内置示例：专业头像 · 干练主理人', [
    '头像',
    '女性',
    '专业',
  ])
}

/** 内置示例角色：温柔专家。 */
export function buildProfessionalSpecialistDraft(): CharacterDraft {
  return buildPresetDraft(PROFESSIONAL_SPECIALIST_PRESET_ID, '温柔专家', '内置示例：专业头像 · 温柔专家', [
    '头像',
    '女性',
    '专业',
  ])
}
