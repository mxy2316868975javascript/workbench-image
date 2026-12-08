import type { GenerationOptions } from '../generation/types'
import { createEmptyPersona } from './assets.ts'
import { createCharacterShot, ensureThreeViewShots } from './draft.ts'
import type { CharacterDraft } from './types'

/** 提示词生图不继承任何卡片默认值：不自动加负向词、不做一致性评分。 */
export const PROMPT_STUDIO_GENERATION: GenerationOptions = {
  negativePrompt: '',
  seedMode: 'random',
  seed: null,
  consistency: { mode: 'off', threshold: 80, maxRetries: 0 },
}

export interface PromptStudioCardInput {
  name: string
  prompt: string
  negativePrompt: string
  size: string
  seed: number | null
  referenceIds: string[]
}

/**
 * 把一次提示词生图的结果整理成角色卡草稿。
 * 镜头是 full 模式，prompt 原样保存；参考图只写 id，Blob 由 saveCharacter 的 addReferences 写入。
 */
export function buildPromptStudioDraft(input: PromptStudioCardInput): CharacterDraft {
  const shot = createCharacterShot({
    purpose: 'IP 头像',
    prompt: input.prompt.trim(),
    promptMode: 'full',
    size: input.size.trim() || '1024x1024',
    role: 'cover',
  })

  const draft: CharacterDraft = {
    name: input.name.trim() || 'IP 头像',
    species: '',
    proportion: '',
    face: '',
    palette: [],
    outfit: '',
    markers: '',
    lineStyle: '',
    style: '',
    locks: [],
    flexible: '',
    acting: '',
    notes: '',
    tags: ['头像'],
    persona: createEmptyPersona(),
    expressions: [],
    poses: [],
    shots: [
      {
        ...shot,
        negativePrompt: input.negativePrompt.trim(),
        seed: input.seed,
        referenceIds: [...input.referenceIds],
      },
    ],
    generation: {
      ...PROMPT_STUDIO_GENERATION,
      consistency: { ...PROMPT_STUDIO_GENERATION.consistency },
    },
    threeViewsInitialized: false,
  }

  return ensureThreeViewShots(draft)
}
