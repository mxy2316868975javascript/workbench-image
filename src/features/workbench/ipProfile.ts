/** 角色卡到 IP 档案的轻量适配；M1 直接复用角色卡和三视图参考图。 */

import { type CharacterCard, getCharacter, getCharacterImage } from '@/lib/characters'
import { DEFAULT_USER_ID, DEFAULT_WORKSPACE_ID, MAX_REFERENCE_IMAGES } from '@/lib/content/constants'
import type { IPProfile } from '@/lib/content/types'
import { blobToDataUrl } from '@/lib/image-data'
import type { ReferenceImage } from '@/lib/openai/types'

export function characterReferenceIds(card: CharacterCard, max = MAX_REFERENCE_IMAGES): string[] {
  const ids = [card.coverImageId, ...card.referenceImageIds]
  const unique: string[] = []
  for (const id of ids) {
    if (!id || unique.includes(id)) continue
    unique.push(id)
    if (unique.length >= max) break
  }
  return unique
}

export function buildIPProfile(card: CharacterCard): IPProfile {
  const referenceIds = characterReferenceIds(card)
  return {
    id: `ip-${card.id}`,
    name: card.name,
    characterId: card.id,
    threeViewIds: referenceIds,
    expressions: [],
    poses: [],
    outfits: [],
    palette: card.palette.map((color) => color.hex),
    forbidden: card.locks,
    version: card.revision,
    workspaceId: DEFAULT_WORKSPACE_ID,
    createdBy: DEFAULT_USER_ID,
    updatedBy: DEFAULT_USER_ID,
    visibility: 'private',
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
  }
}

export async function loadIPProfile(characterId: string): Promise<IPProfile | null> {
  const card = await getCharacter(characterId)
  return card ? buildIPProfile(card) : null
}

export async function loadReferenceImages(ids: string[]): Promise<ReferenceImage[]> {
  const images: ReferenceImage[] = []
  for (const id of ids.slice(0, MAX_REFERENCE_IMAGES)) {
    const record = await getCharacterImage(id)
    if (!record) continue
    images.push({
      dataUrl: await blobToDataUrl(record.blob),
      name: id,
      mimeType: record.mime,
    })
  }
  return images
}

export async function loadCharacterReferenceImages(characterId: string): Promise<ReferenceImage[]> {
  const card = await getCharacter(characterId)
  if (!card) return []
  return loadReferenceImages(characterReferenceIds(card))
}
