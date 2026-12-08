/** 项目 ZIP 备份：草稿只存 id，图片和角色卡作为二进制条目一起带走。 */
import { strFromU8, unzipSync } from 'fflate'
import {
  type CharacterCard,
  type CharacterImageRecord,
  characterAssetImageRefs,
  remapCharacterAssetImages,
  sanitizeCard,
} from '@/lib/characters'
import { type ComicDraft, firstSelectedImageId, sanitizeComicDraft } from '@/lib/comic'
import { listComicImages } from '@/lib/db/comicImages'
import { getDB } from '@/lib/db/core'
import { loadProjectDraft } from '@/lib/db/projectDraft'
import { getProject } from '@/lib/db/projects'
import type { ComicImageRecord, ProjectRecord } from '@/lib/db/types'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'

const FORMAT = 'workbench-project'
const VERSION = 1

interface ManifestImage {
  id: string
  path: string
  mime: string
  width: number
  height: number
}

interface ManifestCharacter {
  id: string
  path: string
  images: ManifestImage[]
}

interface ProjectManifest {
  format: typeof FORMAT
  version: number
  exportedAt: string
  project: { name: string; createdAt: number; updatedAt: number }
  draft: ComicDraft
  images: ManifestImage[]
  characters: ManifestCharacter[]
}

function extensionFor(mime: string): string {
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  if (mime.includes('webp')) return 'webp'
  return 'png'
}

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}

function imageEntry(id: string, path: string, mime: string, data: Uint8Array): ZipEntry {
  return { path: `${path}/${id}.${extensionFor(mime)}`, data }
}

export async function exportProject(projectId: string): Promise<void> {
  const project = await getProject(projectId)
  const draft = await loadProjectDraft(projectId)
  if (!project || !draft) throw new Error('项目不存在或草稿未保存')

  const projectImages = (await listComicImages(projectId)).filter(
    (image) => image.kind === 'selected' || image.kind === 'reference',
  )
  const characterIds = [...new Set(draft.cast.map((member) => member.cardId).filter((id): id is string => Boolean(id)))]

  const entries: ZipEntry[] = []
  const manifestImages: ManifestImage[] = []
  for (const image of projectImages) {
    const entry = imageEntry(image.id, 'images', image.mime, await bytesOf(image.blob))
    manifestImages.push({
      id: image.id,
      path: entry.path,
      mime: image.mime,
      width: image.width,
      height: image.height,
    })
    entries.push(entry)
  }

  const db = await getDB()
  const manifestCharacters: ManifestCharacter[] = []
  for (const cardId of characterIds) {
    const card = await db.get('characters', cardId)
    if (!card) continue
    const images = await db.getAllFromIndex('characterImages', 'by-character', cardId)
    const manifestImagesForCard: ManifestImage[] = []
    for (const image of images) {
      const path = imageEntry(image.id, 'character-images', image.mime, await bytesOf(image.blob))
      entries.push(path)
      manifestImagesForCard.push({
        id: image.id,
        path: path.path,
        mime: image.mime,
        width: image.width,
        height: image.height,
      })
    }
    const cardPath = `characters/${cardId}.json`
    entries.push({ path: cardPath, data: JSON.stringify(card) })
    manifestCharacters.push({ id: cardId, path: cardPath, images: manifestImagesForCard })
  }

  const manifest: ProjectManifest = {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    project: { name: project.name, createdAt: project.createdAt, updatedAt: project.updatedAt },
    draft,
    images: manifestImages,
    characters: manifestCharacters,
  }
  entries.push({ path: 'manifest.json', data: JSON.stringify(manifest, null, 2) })
  entries.push({ path: 'draft.json', data: JSON.stringify(draft, null, 2) })

  const safeName = project.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 40) || 'project'
  downloadBlob(buildZip(entries), `${safeName}-${new Date().toISOString().slice(0, 10)}.zip`)
}

function readJson<T>(files: Record<string, Uint8Array>, path: string): T {
  const data = files[path]
  if (!data) throw new Error(`备份缺少 ${path}`)
  try {
    return JSON.parse(strFromU8(data)) as T
  } catch {
    throw new Error(`备份里的 ${path} 不是合法 JSON`)
  }
}

function safePath(path: string): boolean {
  return Boolean(path) && !path.startsWith('/') && !path.includes('..') && !path.includes('\\')
}

export async function importProject(file: Blob, nameSuffix = '（导入）'): Promise<ProjectRecord> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const manifest = readJson<ProjectManifest>(files, 'manifest.json')
  if (manifest.format !== FORMAT || manifest.version !== VERSION) {
    throw new Error('不是可识别的项目备份，或版本不兼容')
  }
  for (const path of Object.keys(files)) {
    if (!safePath(path)) throw new Error(`备份包含不安全路径：${path}`)
  }

  const draft = sanitizeComicDraft(manifest.draft)
  if (!draft) throw new Error('备份里的草稿结构无法识别')

  const imageIdMap = new Map<string, string>()
  const projectImageRecords: ComicImageRecord[] = []
  for (const item of manifest.images) {
    const data = files[item.path]
    if (!data) continue
    const id = crypto.randomUUID()
    imageIdMap.set(item.id, id)
    projectImageRecords.push({
      id,
      projectId: '',
      pageId: null,
      slot: null,
      kind: 'selected',
      blob: new Blob([data.buffer as ArrayBuffer], { type: item.mime }),
      mime: item.mime,
      width: item.width,
      height: item.height,
      createdAt: Date.now(),
    })
  }

  const characterImageMap = new Map<string, string>()
  const cardIdMap = new Map<string, string>()
  const characterRecords: Array<{ card: CharacterCard; images: CharacterImageRecord[] }> = []
  for (const item of manifest.characters) {
    if (!safePath(item.path)) continue
    const card = sanitizeCard(readJson<unknown>(files, item.path))
    if (!card) continue
    const nextCardId = crypto.randomUUID()
    cardIdMap.set(card.id, nextCardId)
    const assetRefs = characterAssetImageRefs(card)
    const images: CharacterImageRecord[] = []
    for (const image of item.images) {
      const data = files[image.path]
      if (!data) continue
      const id = crypto.randomUUID()
      characterImageMap.set(image.id, id)
      const asset = assetRefs.get(image.id)
      images.push({
        id,
        characterId: nextCardId,
        kind: image.id === card.coverImageId ? 'cover' : (asset?.kind ?? 'reference'),
        assetId: asset?.assetId ?? null,
        blob: new Blob([data.buffer as ArrayBuffer], { type: image.mime }),
        mime: image.mime,
        width: image.width,
        height: image.height,
        createdAt: Date.now(),
      })
    }
    const coverImageId = card.coverImageId ? (characterImageMap.get(card.coverImageId) ?? null) : null
    const referenceImageIds = card.referenceImageIds
      .map((id) => characterImageMap.get(id))
      .filter((id): id is string => Boolean(id))
    characterRecords.push({
      card: {
        ...card,
        id: nextCardId,
        coverImageId,
        referenceImageIds,
        expressions: remapCharacterAssetImages(card.expressions, characterImageMap),
        poses: remapCharacterAssetImages(card.poses, characterImageMap),
        shots: card.shots.map((shot) => ({
          ...shot,
          referenceIds: shot.referenceIds
            .map((id) => characterImageMap.get(id))
            .filter((id): id is string => Boolean(id)),
        })),
      },
      images,
    })
  }

  const projectId = `project-${crypto.randomUUID()}`
  const now = Date.now()
  const project: ProjectRecord = {
    id: projectId,
    name: `${manifest.project.name || '未命名项目'}${nameSuffix}`.slice(0, 80),
    createdAt: now,
    updatedAt: now,
    coverImageId: manifest.images[0] ? (imageIdMap.get(manifest.images[0].id) ?? null) : null,
    archived: 0,
    schemaVersion: 1,
  }

  for (const image of projectImageRecords) image.projectId = projectId
  const mapProjectImage = (id: string | null): string | null => (id ? (imageIdMap.get(id) ?? null) : null)
  for (const page of draft.pages) {
    for (const panel of page.panels) {
      panel.selectedImageId = mapProjectImage(panel.selectedImageId)
      panel.referenceIds = panel.referenceIds
        .map((id) => imageIdMap.get(id) ?? characterImageMap.get(id))
        .filter((id): id is string => Boolean(id))
    }
  }
  for (const member of draft.cast) {
    member.cardId = member.cardId ? (cardIdMap.get(member.cardId) ?? null) : null
    member.referenceIds = member.referenceIds
      .map((id) => characterImageMap.get(id) ?? imageIdMap.get(id))
      .filter((id): id is string => Boolean(id))
  }

  project.coverImageId = firstSelectedImageId(draft)

  const db = await getDB()
  const tx = db.transaction(['projects', 'projectDrafts', 'comicImages', 'characters', 'characterImages'], 'readwrite')
  await tx.objectStore('projects').put(project)
  await tx.objectStore('projectDrafts').put({
    projectId,
    draft,
    position: { tab: 'script', pageId: draft.pages[0]?.id ?? 'page-1' },
    updatedAt: now,
  })
  for (const image of projectImageRecords) await tx.objectStore('comicImages').put(image)
  for (const item of characterRecords) {
    await tx.objectStore('characters').put(item.card)
    for (const image of item.images) await tx.objectStore('characterImages').put(image)
  }
  await tx.done
  return project
}
