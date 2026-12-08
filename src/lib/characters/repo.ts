import { getDB } from '../db/core'
import { AppError } from '../errors'
import { remapCharacterAssetImages } from './assets'
import { normalizeDraft } from './draft'
import {
  CARD_SCHEMA_VERSION,
  type CharacterCard,
  type CharacterImageRecord,
  type PreparedImage,
  type SaveCharacterInput,
} from './types'
import { sanitizeCard, validateDraft } from './validate'

function notFound(): AppError {
  return new AppError({ kind: 'storage', message: '角色卡不存在，可能已在其他标签页删除' })
}

/** 读取全部角色卡，按更新时间倒序。 */
export async function listCharacters(): Promise<CharacterCard[]> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('characters', 'by-updated')

  const cards: CharacterCard[] = []
  for (const row of rows) {
    const card = sanitizeCard(row)
    if (card) cards.push(card)
  }

  return cards.reverse()
}

export async function getCharacter(id: string): Promise<CharacterCard | null> {
  const db = await getDB()
  return sanitizeCard(await db.get('characters', id))
}

/**
 * 新建或更新角色卡。
 * 图片压缩已在事务外完成，这里只做 IndexedDB 读写，保证卡片和图片同事务提交。
 */
export async function saveCharacter(input: SaveCharacterInput): Promise<CharacterCard> {
  const draft = normalizeDraft(input.draft)
  const db = await getDB()
  const tx = db.transaction(['characters', 'characterImages'], 'readwrite')
  const cards = tx.objectStore('characters')
  const images = tx.objectStore('characterImages')

  const existing = input.id ? await cards.get(input.id) : undefined
  if (input.id && !existing) throw notFound()

  const coverImageId = input.cover?.id ?? (input.removeCover ? null : (existing?.coverImageId ?? null))
  const removedReferenceIds = new Set(input.removeReferenceIds)
  const keptReferenceIds = (existing?.referenceImageIds ?? []).filter((id) => !removedReferenceIds.has(id))
  const referenceImageIds = [...new Set([...keptReferenceIds, ...input.addReferences.map((image) => image.id)])]
  const assetImageIds = new Set(
    [...draft.expressions, ...draft.poses].map((item) => item.imageId).filter((id): id is string => Boolean(id)),
  )

  const errors = validateDraft(draft, referenceImageIds.length)
  if (errors.length > 0) {
    throw new AppError({ kind: 'validation', message: errors.join('；') })
  }

  const cardId = existing?.id ?? crypto.randomUUID()
  const now = Date.now()

  if (input.cover) {
    await images.put({
      id: input.cover.id,
      characterId: cardId,
      kind: 'cover',
      blob: input.cover.blob,
      mime: input.cover.mime,
      width: input.cover.width,
      height: input.cover.height,
      createdAt: now,
    })
  }

  for (const image of input.addReferences) {
    await images.put({
      id: image.id,
      characterId: cardId,
      kind: 'reference',
      shotId: image.shotId ?? null,
      label: image.label ?? null,
      blob: image.blob,
      mime: image.mime,
      width: image.width,
      height: image.height,
      createdAt: now,
    })
  }

  for (const image of input.addAssets ?? []) {
    await images.put({
      id: image.id,
      characterId: cardId,
      kind: image.kind,
      assetId: image.assetId,
      label: image.label ?? null,
      blob: image.blob,
      mime: image.mime,
      width: image.width,
      height: image.height,
      createdAt: now,
    })
  }

  const removedImageIds = new Set<string>(removedReferenceIds)
  for (const id of input.removeAssetImageIds ?? []) {
    // 封面和参考图由各自字段管理；这里只删槽位私有图。
    if (id !== coverImageId && !referenceImageIds.includes(id)) removedImageIds.add(id)
  }
  if (existing?.coverImageId && (input.removeCover || input.cover)) {
    removedImageIds.add(existing.coverImageId)
  }

  for (const id of removedImageIds) {
    if (id === coverImageId || referenceImageIds.includes(id) || assetImageIds.has(id)) continue
    await images.delete(id)
  }

  const card: CharacterCard = {
    ...draft,
    id: cardId,
    nameLower: draft.name.toLowerCase(),
    coverImageId,
    referenceImageIds,
    favorite: existing?.favorite ?? false,
    archived: existing?.archived ?? 0,
    revision: (existing?.revision ?? 0) + 1,
    schemaVersion: CARD_SCHEMA_VERSION,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }

  await cards.put(card)
  await tx.done
  return card
}

/** 删除角色卡，同时清掉它名下的图片，避免孤儿 Blob。 */
export async function deleteCharacter(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['characters', 'characterImages'], 'readwrite')
  const cards = tx.objectStore('characters')
  const images = tx.objectStore('characterImages')

  const existing = await cards.get(id)
  if (!existing) {
    await tx.done
    return
  }

  let cursor = await images.index('by-character').openCursor(IDBKeyRange.only(id))
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }

  await cards.delete(id)
  await tx.done
}

/** 复制一张角色卡，图片 Blob 一并复制到新 id。 */
export async function duplicateCharacter(id: string): Promise<CharacterCard> {
  const db = await getDB()
  const tx = db.transaction(['characters', 'characterImages'], 'readwrite')
  const cards = tx.objectStore('characters')
  const images = tx.objectStore('characterImages')

  const existing = await cards.get(id)
  if (!existing) throw notFound()

  const now = Date.now()
  const nextId = crypto.randomUUID()
  const name = `${existing.name} 副本`.slice(0, 40)
  const imageIdMap = new Map<string, string>()

  const sourceImages = await images.index('by-character').getAll(id)
  for (const image of sourceImages) {
    const nextImageId = crypto.randomUUID()
    imageIdMap.set(image.id, nextImageId)
    await images.put({ ...image, id: nextImageId, characterId: nextId, createdAt: now })
  }

  const coverImageId = existing.coverImageId ? (imageIdMap.get(existing.coverImageId) ?? null) : null
  const referenceImageIds = existing.referenceImageIds
    .map((imageId) => imageIdMap.get(imageId))
    .filter((imageId): imageId is string => Boolean(imageId))

  const copy: CharacterCard = {
    ...existing,
    id: nextId,
    name,
    nameLower: name.toLowerCase(),
    coverImageId,
    referenceImageIds,
    expressions: remapCharacterAssetImages(existing.expressions ?? [], imageIdMap),
    poses: remapCharacterAssetImages(existing.poses ?? [], imageIdMap),
    shots: (existing.shots ?? []).map((shot) => ({
      ...shot,
      referenceIds: shot.referenceIds.map((id) => imageIdMap.get(id)).filter((id): id is string => Boolean(id)),
    })),
    favorite: false,
    archived: 0,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  }

  await cards.put(copy)
  await tx.done
  return copy
}

/** 只改收藏/归档标记，不动内容字段。 */
export async function setCharacterFlags(
  id: string,
  patch: { favorite?: boolean; archived?: 0 | 1 },
): Promise<CharacterCard> {
  const db = await getDB()
  const tx = db.transaction('characters', 'readwrite')
  const cards = tx.objectStore('characters')

  const existing = await cards.get(id)
  if (!existing) throw notFound()

  const next: CharacterCard = {
    ...existing,
    ...patch,
    revision: existing.revision + 1,
    updatedAt: Date.now(),
  }

  await cards.put(next)
  await tx.done
  return next
}

export async function getCharacterImage(id: string): Promise<CharacterImageRecord | null> {
  const db = await getDB()
  const record = await db.get('characterImages', id)
  if (!record || !(record.blob instanceof Blob)) return null
  return record
}

/** 生成结果先以 generated 入库，未保存离开时可以只清理这一类。 */
export async function saveGeneratedImage(
  characterId: string,
  image: PreparedImage,
  shotId: string,
  label: string,
  sessionId?: string,
): Promise<void> {
  const db = await getDB()
  await db.put('characterImages', {
    id: image.id,
    characterId,
    kind: 'generated',
    shotId,
    label,
    sessionId: sessionId ?? null,
    blob: image.blob,
    mime: image.mime,
    width: image.width,
    height: image.height,
    createdAt: Date.now(),
  })
}

/** 只删生成结果，保留封面和参考图；传 sessionId 时只清理本次会话。 */
export async function deleteGeneratedImages(characterId: string, sessionId?: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('characterImages', 'readwrite')
  const index = tx.store.index('by-character')
  let cursor = await index.openCursor(IDBKeyRange.only(characterId))
  while (cursor) {
    const row = cursor.value
    if (row.kind === 'generated' && (!sessionId || row.sessionId === sessionId)) await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}

/** 新卡保存后，把草稿会话里的生成图挂到正式角色 id。 */
export async function reassignCharacterImages(fromId: string, toId: string): Promise<void> {
  if (fromId === toId) return
  const db = await getDB()
  const tx = db.transaction('characterImages', 'readwrite')
  const index = tx.store.index('by-character')
  const rows = await index.getAll(IDBKeyRange.only(fromId))
  for (const row of rows) {
    await tx.store.put({ ...row, characterId: toId })
  }
  await tx.done
}
