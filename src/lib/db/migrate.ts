/** 把 v2 的单草稿迁移成 v3 项目；失败时保留旧 key，不覆盖原稿。 */
import { firstSelectedImageId, sanitizeComicDraft } from '../comic'
import { dataUrlToBlob } from '../image-data'
import { getDB } from './core'
import type { ComicImageRecord, ComicPosition, ProjectDraftRecord, ProjectRecord } from './types'

const LEGACY_DRAFT_KEY = 'comic-draft-v1'
const LEGACY_POSITION_KEY = 'comic-position-v1'
const MIGRATED_KEY = 'legacy-migrated-v3'
const ERROR_KEY = 'legacy-migration-error-v3'

const MIGRATION_PROJECT_ID = 'project-legacy'

let migration: Promise<void> | null = null

async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    try {
      return { width: bitmap.width, height: bitmap.height }
    } finally {
      bitmap.close()
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('图片解码失败'))
      element.src = url
    })
    return { width: image.naturalWidth, height: image.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function legacyImageRecord(
  projectId: string,
  pageId: string,
  slot: 0 | 1,
  dataUrl: string,
): Promise<ComicImageRecord | null> {
  try {
    const blob = dataUrlToBlob(dataUrl)
    const { width, height } = await imageSize(blob)
    return {
      id: crypto.randomUUID(),
      projectId,
      pageId,
      slot,
      kind: 'selected',
      blob,
      mime: blob.type || 'image/png',
      width,
      height,
      createdAt: Date.now(),
    }
  } catch (error) {
    console.warn('[migrate] 旧草稿图片无法转换，保留原 data URL', error)
    return null
  }
}

async function migrateOnce(): Promise<void> {
  const db = await getDB()
  const marker = await db.get('settings', MIGRATED_KEY)
  if (marker === true) return

  const rawDraft = await db.get('settings', LEGACY_DRAFT_KEY)
  if (rawDraft == null) {
    await db.put('settings', true, MIGRATED_KEY)
    return
  }

  const draft = sanitizeComicDraft(rawDraft)
  if (!draft) {
    await db.put('settings', '旧草稿结构无法识别，原稿未改动', ERROR_KEY)
    return
  }

  const rawPosition = await db.get('settings', LEGACY_POSITION_KEY)
  const position =
    typeof rawPosition === 'object' &&
    rawPosition !== null &&
    !Array.isArray(rawPosition) &&
    'tab' in rawPosition &&
    'pageId' in rawPosition &&
    (rawPosition.tab === 'script' || rawPosition.tab === 'canvas') &&
    typeof rawPosition.pageId === 'string'
      ? ({ tab: rawPosition.tab, pageId: rawPosition.pageId } as ComicPosition)
      : { tab: 'script' as const, pageId: draft.pages[0]?.id ?? 'page-1' }

  const now = Date.now()
  const projectId = MIGRATION_PROJECT_ID
  const images: ComicImageRecord[] = []
  const pendingPanels: Array<{ pageId: string; slot: 0 | 1; dataUrl: string }> = []

  // 旧版单角色参考图：先尝试转成 characterImages 之外的临时图片，挂到 cast 上。
  const legacyReference = draft.character.referenceDataUrl

  for (const page of draft.pages) {
    for (const [slot, panel] of page.panels.entries()) {
      if (panel.selectedImage?.startsWith('data:image/')) {
        pendingPanels.push({ pageId: page.id, slot: slot as 0 | 1, dataUrl: panel.selectedImage })
      }
    }
  }

  for (const pending of pendingPanels) {
    const image = await legacyImageRecord(projectId, pending.pageId, pending.slot, pending.dataUrl)
    if (!image) continue
    images.push(image)
    const page = draft.pages.find((item) => item.id === pending.pageId)
    const panel = page?.panels[pending.slot]
    if (panel) {
      panel.selectedImageId = image.id
      panel.selectedImage = null
    }
  }

  let legacyReferenceId: string | null = null
  if (legacyReference?.startsWith('data:image/')) {
    const image = await legacyImageRecord(projectId, '', 0, legacyReference)
    if (image) {
      image.pageId = null
      image.slot = null
      image.kind = 'reference'
      images.push(image)
      legacyReferenceId = image.id
    }
  }

  if (legacyReferenceId && draft.cast[0]) {
    draft.cast[0] = { ...draft.cast[0], referenceIds: [legacyReferenceId] }
  }

  const project: ProjectRecord = {
    id: projectId,
    name:
      draft.script.pagePlan
        .find((page) => page.title.trim())
        ?.title.trim()
        .slice(0, 80) ||
      draft.script.pagePlan[0]?.title.trim().slice(0, 80) ||
      '未命名项目',
    createdAt: now,
    updatedAt: now,
    coverImageId: firstSelectedImageId(draft),
    archived: 0,
    schemaVersion: 1,
  }
  const record: ProjectDraftRecord = {
    projectId,
    draft,
    position,
    updatedAt: now,
  }

  const tx = db.transaction(['settings', 'projects', 'projectDrafts', 'comicImages'], 'readwrite')
  for (const image of images) await tx.objectStore('comicImages').put(image)
  await tx.objectStore('projects').put(project)
  await tx.objectStore('projectDrafts').put(record)
  await tx.objectStore('settings').put(true, MIGRATED_KEY)
  await tx.objectStore('settings').delete(LEGACY_DRAFT_KEY)
  await tx.objectStore('settings').delete(LEGACY_POSITION_KEY)
  await tx.objectStore('settings').delete(ERROR_KEY)
  await tx.done
}

/** 启动时调用一次；失败不覆盖旧草稿，只记录错误供 UI 提示。 */
export function ensureLegacyWorkspaceMigrated(): Promise<void> {
  if (!migration) {
    migration = migrateOnce().catch(async (error) => {
      console.warn('[migrate] 旧草稿迁移失败', error)
      const db = await getDB()
      await db.put('settings', error instanceof Error ? error.message : String(error), ERROR_KEY)
    })
  }
  return migration
}

export async function getLegacyMigrationError(): Promise<string | null> {
  const value = await (await getDB()).get('settings', ERROR_KEY)
  return typeof value === 'string' ? value : null
}
