import { DEFAULT_GENERATION_OPTIONS } from '../generation/types.ts'
import { SHEET_REQUIREMENTS } from './prompt.ts'
import {
  type CharacterCard,
  type CharacterColorRole,
  type CharacterDraft,
  type CharacterShot,
  type CharacterShotPromptMode,
  type CharacterShotRole,
  type CharacterShotView,
  DEFAULT_SHOT_SIZE,
  MAX_SHOTS,
} from './types.ts'

const DEFAULT_FLEXIBLE = '表情、姿势、手里道具'

function cloneGeneration(generation: CharacterDraft['generation'] | undefined): CharacterDraft['generation'] {
  const source = generation ?? DEFAULT_GENERATION_OPTIONS
  return {
    negativePrompt: source.negativePrompt,
    seedMode: source.seedMode,
    seed: source.seed,
    consistency: { ...source.consistency },
  }
}

export function draftFromCard(card: CharacterCard): CharacterDraft {
  return {
    name: card.name,
    species: card.species,
    proportion: card.proportion,
    face: card.face,
    palette: card.palette.map((color) => ({ ...color })),
    outfit: card.outfit,
    markers: card.markers,
    lineStyle: card.lineStyle,
    style: card.style,
    locks: [...card.locks],
    flexible: card.flexible || DEFAULT_FLEXIBLE,
    acting: card.acting ?? '',
    notes: card.notes,
    tags: [...card.tags],
    persona: {
      personality: card.persona?.personality ?? '',
      voice: card.persona?.voice ?? '',
      background: card.persona?.background ?? '',
      boundaries: [...(card.persona?.boundaries ?? [])],
    },
    expressions: (card.expressions ?? []).map((item) => ({ ...item })),
    poses: (card.poses ?? []).map((item) => ({ ...item })),
    shots: card.shots.map((shot) => ({ ...shot, referenceIds: [...shot.referenceIds] })),
    generation: cloneGeneration(card.generation),
    threeViewsInitialized: card.threeViewsInitialized,
  }
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  for (const value of values) {
    if (seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }

  return result
}

export interface CharacterShotInput {
  purpose?: string
  prompt?: string
  promptMode?: CharacterShotPromptMode
  size?: string
  role?: CharacterShotRole
  view?: CharacterShotView | null
}

/** 新镜头默认 full：prompt 写什么就发什么，不再自动拼画风/角色卡/固定要求。 */
export function createCharacterShot(input: CharacterShotInput = {}): CharacterShot {
  return {
    id: crypto.randomUUID(),
    purpose: input.purpose ?? '补充设定',
    prompt: input.prompt ?? '',
    promptMode: input.promptMode ?? 'full',
    negativePrompt: null,
    size: input.size ?? DEFAULT_SHOT_SIZE,
    seed: null,
    role: input.role ?? 'reference',
    referenceIds: [],
    candidateCount: 1,
    view: input.view ?? null,
  }
}

export const THREE_VIEW_SIZE = '1024x1536'
export const THREE_VIEW_NEGATIVE =
  'text, watermark, logo, signature, front view label, side view label, back view label, extra limbs, extra fingers, deformed hands, different character, different outfit, cropped head, cropped feet, busy background, blurry, low quality'

const THREE_VIEW_PROMPTS: Record<CharacterShotView, string> = {
  front:
    'Full-body character reference, front view, standing straight in a neutral relaxed pose, arms slightly away from the body, full body from head to toe, facing the camera, same character as the reference image, same face, hairstyle, outfit, colors, accessories and body proportions, plain light gray background, soft even studio lighting, centered, no text, no watermark, no labels, no extra limbs, no other characters, 2:3 portrait',
  side: 'Full-body character reference, side profile view facing left, standing straight in a neutral relaxed pose, arms slightly away from the body, full body from head to toe, same character as the reference image, same face, hairstyle, outfit, colors, accessories and body proportions, plain light gray background, soft even studio lighting, centered, no text, no watermark, no labels, no extra limbs, no other characters, 2:3 portrait',
  back: 'Full-body character reference, back view facing away from the camera, standing straight in a neutral relaxed pose, arms slightly away from the body, full body from head to toe, same character as the reference image, same hairstyle, outfit, colors, accessories and body proportions, plain light gray background, soft even studio lighting, centered, no text, no watermark, no labels, no extra limbs, no other characters, 2:3 portrait',
}

const THREE_VIEW_LABELS: Record<CharacterShotView, string> = {
  front: '正面',
  side: '侧面',
  back: '背面',
}

export function createThreeViewShots(): CharacterShot[] {
  return (['front', 'side', 'back'] as const).map((view) => ({
    ...createCharacterShot({
      purpose: `三视图 · ${THREE_VIEW_LABELS[view]}`,
      prompt: THREE_VIEW_PROMPTS[view],
      promptMode: 'full',
      size: THREE_VIEW_SIZE,
      role: 'reference',
      view,
    }),
    negativePrompt: THREE_VIEW_NEGATIVE,
  }))
}

/**
 * 首次打开卡片时补三视图槽位。
 * flag 为 true 后不再自动补，用户删除后也不会复活；用“补三视图”手动恢复。
 */
export function ensureThreeViewShots(draft: CharacterDraft): CharacterDraft {
  if (draft.threeViewsInitialized) return draft

  const existing = new Set(
    draft.shots.map((shot) => shot.view).filter((view): view is CharacterShotView => Boolean(view)),
  )
  const missing = createThreeViewShots().filter((shot) => shot.view && !existing.has(shot.view))
  const room = Math.max(0, MAX_SHOTS - draft.shots.length)

  return {
    ...draft,
    shots: [...draft.shots, ...missing.slice(0, room)],
    threeViewsInitialized: true,
  }
}

/**
 * 只做 trim、去重、去空，不做长度截断。
 * 超限交给 validateDraft 报错，避免用户输入被静默丢弃。
 */
export function normalizeDraft(draft: CharacterDraft): CharacterDraft {
  const persona = draft.persona ?? { personality: '', voice: '', background: '', boundaries: [] }
  const normalizeAssets = (assets: CharacterDraft['expressions']) =>
    (assets ?? []).map((asset) => ({
      id: asset.id || crypto.randomUUID(),
      name: asset.name.trim(),
      description: asset.description.trim(),
      imageId: asset.imageId?.trim() || null,
    }))

  return {
    name: draft.name.trim(),
    species: draft.species.trim(),
    proportion: draft.proportion.trim(),
    face: draft.face.trim(),
    palette: draft.palette
      .map((color) => {
        const role: CharacterColorRole = color.role === 'secondary' || color.role === 'accent' ? color.role : 'primary'
        return {
          id: color.id || crypto.randomUUID(),
          name: color.name.trim(),
          role,
          hex: color.hex.trim().toLowerCase(),
        }
      })
      .filter((color) => color.name !== '' || color.hex !== ''),
    outfit: draft.outfit.trim(),
    markers: draft.markers.trim(),
    lineStyle: draft.lineStyle.trim(),
    style: draft.style.trim(),
    locks: uniqueStrings(draft.locks.map((item) => item.trim()).filter(Boolean)),
    flexible: draft.flexible.trim(),
    acting: (draft.acting ?? '').trim(),
    notes: draft.notes.trim(),
    tags: uniqueStrings(draft.tags.map((item) => item.trim()).filter(Boolean)),
    persona: {
      personality: (persona.personality ?? '').trim(),
      voice: (persona.voice ?? '').trim(),
      background: (persona.background ?? '').trim(),
      boundaries: uniqueStrings((persona.boundaries ?? []).map((item) => item.trim()).filter(Boolean)),
    },
    expressions: normalizeAssets(draft.expressions),
    poses: normalizeAssets(draft.poses),
    shots: draft.shots.map((shot) => ({
      id: shot.id || crypto.randomUUID(),
      purpose: shot.purpose.trim(),
      prompt: shot.prompt.trim(),
      promptMode: shot.promptMode === 'legacy' ? 'legacy' : 'full',
      negativePrompt: typeof shot.negativePrompt === 'string' ? shot.negativePrompt.trim() : null,
      size: shot.size.trim(),
      seed:
        typeof shot.seed === 'number' && Number.isFinite(shot.seed)
          ? Math.max(0, Math.min(2 ** 32 - 1, Math.trunc(shot.seed)))
          : null,
      role: shot.view ? 'reference' : shot.role === 'cover' ? 'cover' : 'reference',
      referenceIds: uniqueStrings(shot.referenceIds ?? []),
      candidateCount: shot.candidateCount === 2 || shot.candidateCount === 4 ? shot.candidateCount : 1,
      view: shot.view === 'front' || shot.view === 'side' || shot.view === 'back' ? shot.view : null,
    })),
    generation: cloneGeneration(draft.generation),
    threeViewsInitialized: draft.threeViewsInitialized === true,
  }
}

function withSheetRequirements(prompt: string): string {
  return `${prompt}\n\n${SHEET_REQUIREMENTS}`
}

/** 默认镜头场景；full 模式把要求作为可见文本，legacy 模式沿用旧模板拼接。 */
export function createDefaultShots(mode: CharacterShotPromptMode = 'full'): CharacterShot[] {
  const prompt = (scene: string) => (mode === 'full' ? withSheetRequirements(scene) : scene)

  return [
    createCharacterShot({
      purpose: '封面 / 多视图设定',
      prompt: prompt('同一角色的正面、侧面、背面全身，加三种半身表情，四宫格均匀排布'),
      promptMode: mode,
      size: DEFAULT_SHOT_SIZE,
      role: 'cover',
    }),
    createCharacterShot({
      purpose: '服装细节',
      prompt: prompt('上半身特写，展示服装结构、配色和标志物'),
      promptMode: mode,
      size: DEFAULT_SHOT_SIZE,
      role: 'reference',
    }),
    createCharacterShot({
      purpose: '表情参考',
      prompt: prompt('同一角色三种半身表情，横向均匀排布'),
      promptMode: mode,
      size: '1536x1024',
      role: 'reference',
    }),
  ]
}

/** 老卡没有镜头时保持旧模板，避免它的画风/角色字段被跳过。 */
export function withDefaultShots(draft: CharacterDraft): CharacterDraft {
  return draft.shots.length > 0 ? draft : { ...draft, shots: createDefaultShots('legacy') }
}
