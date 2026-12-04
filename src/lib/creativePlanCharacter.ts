/** 角色卡到漫画角色组的纯函数，方便测试，不依赖图片端点。 */

import { buildCharacterPrompt } from './characters/prompt.ts'
import type { CharacterCard } from './characters/types.ts'
import { type ComicCastMember, createComicId } from './comic.ts'

/** 封面优先，最多两张；出图时每个角色实际只取第一张。 */
export function characterReferenceIds(card: CharacterCard): string[] {
  return [card.coverImageId, ...card.referenceImageIds].filter((id): id is string => Boolean(id)).slice(0, 2)
}

export function castFromCharacterCard(card: CharacterCard, id = createComicId('cast')): ComicCastMember {
  return {
    id,
    cardId: card.id,
    name: card.name,
    description: buildCharacterPrompt(card),
    referenceIds: characterReferenceIds(card),
  }
}
