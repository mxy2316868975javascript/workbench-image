/** 角色库 ZIP：所有角色卡与封面/参考图；导入时一律新建 id，重名加后缀。 */
import { strFromU8, unzipSync } from 'fflate'
import {
  type CharacterCard,
  type CharacterImageRecord,
  characterAssetImageRefs,
  remapCharacterAssetImages,
  sanitizeCard,
} from '@/lib/characters'
import { getDB } from '@/lib/db/core'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'

const FORMAT = 'workbench-characters'
const VERSION = 1

interface ManifestImage {
  id: string
  path: string
  mime: string
  width: number
  height: number
}

interface ManifestCard {
  id: string
  path: string
  name: string
  images: ManifestImage[]
}

interface CharacterManifest {
  format: typeof FORMAT
  version: number
  exportedAt: string
  cards: ManifestCard[]
}

function ext(mime: string): string {
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  if (mime.includes('webp')) return 'webp'
  return 'png'
}

export async function exportCharacterLibrary(): Promise<void> {
  const db = await getDB()
  const cards = await db.getAll('characters')
  const entries: ZipEntry[] = []
  const manifestCards: ManifestCard[] = []

  for (const card of cards) {
    const images = await db.getAllFromIndex('characterImages', 'by-character', card.id)
    const manifestImages: ManifestImage[] = []
    for (const image of images) {
      const path = `character-images/${image.id}.${ext(image.mime)}`
      entries.push({ path, data: new Uint8Array(await image.blob.arrayBuffer()) })
      manifestImages.push({
        id: image.id,
        path,
        mime: image.mime,
        width: image.width,
        height: image.height,
      })
    }
    const path = `characters/${card.id}.json`
    entries.push({ path, data: JSON.stringify(card) })
    manifestCards.push({ id: card.id, path, name: card.name, images: manifestImages })
  }

  const manifest: CharacterManifest = {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    cards: manifestCards,
  }
  entries.push({ path: 'manifest.json', data: JSON.stringify(manifest, null, 2) })
  downloadBlob(buildZip(entries), `characters-${new Date().toISOString().slice(0, 10)}.zip`)
}

export async function importCharacterLibrary(file: Blob): Promise<number> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const raw = files['manifest.json']
  if (!raw) throw new Error('角色库备份缺少 manifest.json')
  const manifest = JSON.parse(strFromU8(raw)) as CharacterManifest
  if (manifest.format !== FORMAT || manifest.version !== VERSION) {
    throw new Error('不是可识别的角色库备份，或版本不兼容')
  }

  const db = await getDB()
  const existing = await db.getAll('characters')
  const names = new Set(existing.map((card) => card.name))
  let imported = 0

  for (const item of manifest.cards) {
    const data = files[item.path]
    if (!data) continue
    const card = sanitizeCard(JSON.parse(strFromU8(data)))
    if (!card) continue
    const nextId = crypto.randomUUID()
    let name = card.name
    let suffix = 2
    while (names.has(name)) {
      name = `${card.name} 副本 ${suffix}`.slice(0, 40)
      suffix += 1
    }
    names.add(name)

    const imageIdMap = new Map<string, string>()
    const assetRefs = characterAssetImageRefs(card)
    const images: CharacterImageRecord[] = []
    for (const image of item.images) {
      const bytes = files[image.path]
      if (!bytes) continue
      const id = crypto.randomUUID()
      imageIdMap.set(image.id, id)
      const asset = assetRefs.get(image.id)
      images.push({
        id,
        characterId: nextId,
        kind: image.id === card.coverImageId ? 'cover' : (asset?.kind ?? 'reference'),
        assetId: asset?.assetId ?? null,
        blob: new Blob([bytes.buffer as ArrayBuffer], { type: image.mime }),
        mime: image.mime,
        width: image.width,
        height: image.height,
        createdAt: Date.now(),
      })
    }

    const next: CharacterCard = {
      ...card,
      id: nextId,
      name,
      nameLower: name.toLowerCase(),
      coverImageId: card.coverImageId ? (imageIdMap.get(card.coverImageId) ?? null) : null,
      referenceImageIds: card.referenceImageIds
        .map((id) => imageIdMap.get(id))
        .filter((id): id is string => Boolean(id)),
      expressions: remapCharacterAssetImages(card.expressions, imageIdMap),
      poses: remapCharacterAssetImages(card.poses, imageIdMap),
      shots: card.shots.map((shot) => ({
        ...shot,
        referenceIds: shot.referenceIds.map((id) => imageIdMap.get(id)).filter((id): id is string => Boolean(id)),
      })),
      favorite: false,
      archived: 0,
      revision: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }

    const tx = db.transaction(['characters', 'characterImages'], 'readwrite')
    await tx.objectStore('characters').put(next)
    for (const image of images) await tx.objectStore('characterImages').put(image)
    await tx.done
    imported += 1
  }

  return imported
}
