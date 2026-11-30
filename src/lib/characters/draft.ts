import type { CharacterCard, CharacterDraft } from './types'

const DEFAULT_FLEXIBLE = '表情、姿势、手里道具'

export function emptyCharacterDraft(): CharacterDraft {
  return {
    name: '',
    species: '',
    proportion: '',
    face: '',
    palette: [{ id: crypto.randomUUID(), name: '主体', hex: '#F5F2EA' }],
    outfit: '',
    markers: '',
    lineStyle: '',
    style: '',
    locks: [],
    flexible: DEFAULT_FLEXIBLE,
    notes: '',
    tags: [],
  }
}

export function draftFromCard(card: CharacterCard | null): CharacterDraft {
  if (!card) return emptyCharacterDraft()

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
  }
}
