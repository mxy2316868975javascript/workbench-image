import { type CharacterCard, type CharacterDraft, type CharacterShot, DEFAULT_SHOT_SIZE } from './types'

const DEFAULT_FLEXIBLE = '表情、姿势、手里道具'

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
    notes: card.notes,
    tags: [...card.tags],
    shots: card.shots.map((shot) => ({ ...shot })),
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

/**
 * 只做 trim、去重、去空，不做长度截断。
 * 超限交给 validateDraft 报错，避免用户输入被静默丢弃。
 */
export function normalizeDraft(draft: CharacterDraft): CharacterDraft {
  return {
    name: draft.name.trim(),
    species: draft.species.trim(),
    proportion: draft.proportion.trim(),
    face: draft.face.trim(),
    palette: draft.palette
      .map((color) => ({
        id: color.id || crypto.randomUUID(),
        name: color.name.trim(),
        hex: color.hex.trim().toLowerCase(),
      }))
      .filter((color) => color.name !== '' || color.hex !== ''),
    outfit: draft.outfit.trim(),
    markers: draft.markers.trim(),
    lineStyle: draft.lineStyle.trim(),
    style: draft.style.trim(),
    locks: uniqueStrings(draft.locks.map((item) => item.trim()).filter(Boolean)),
    flexible: draft.flexible.trim(),
    notes: draft.notes.trim(),
    tags: uniqueStrings(draft.tags.map((item) => item.trim()).filter(Boolean)),
    shots: draft.shots.map((shot) => ({
      id: shot.id || crypto.randomUUID(),
      purpose: shot.purpose.trim(),
      prompt: shot.prompt.trim(),
      size: shot.size.trim(),
      role: shot.role === 'cover' ? 'cover' : 'reference',
    })),
  }
}

/** 老卡片没有镜头时，编辑页用这套默认镜头重新生成。 */
export function createDefaultShots(): CharacterShot[] {
  return [
    {
      id: crypto.randomUUID(),
      purpose: '封面 / 多视图设定',
      prompt: '同一角色的正面、侧面、背面全身，加三种半身表情，四宫格均匀排布',
      size: DEFAULT_SHOT_SIZE,
      role: 'cover',
    },
    {
      id: crypto.randomUUID(),
      purpose: '服装细节',
      prompt: '上半身特写，展示服装结构、配色和标志物',
      size: DEFAULT_SHOT_SIZE,
      role: 'reference',
    },
    {
      id: crypto.randomUUID(),
      purpose: '表情参考',
      prompt: '同一角色三种半身表情，横向均匀排布',
      size: '1536x1024',
      role: 'reference',
    },
  ]
}

export function withDefaultShots(draft: CharacterDraft): CharacterDraft {
  return draft.shots.length > 0 ? draft : { ...draft, shots: createDefaultShots() }
}
