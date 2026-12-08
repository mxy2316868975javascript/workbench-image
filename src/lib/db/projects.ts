/** 项目元数据与项目草稿的仓储；删除项目时级联清掉图片、历史和任务。 */
import { type ComicDraft, createDefaultComicDraft, firstSelectedImageId } from '../comic'
import { getDB } from './core'
import type { ComicImageRecord, ComicPosition, ProjectDraftRecord, ProjectRecord } from './types'

const PROJECT_SCHEMA_VERSION = 1

function projectId(): string {
  return `project-${crypto.randomUUID()}`
}

function sanitizeProject(raw: unknown): ProjectRecord | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id : ''
  const name = typeof record.name === 'string' ? record.name.trim().slice(0, 80) : ''
  if (!id || !name) return null
  const createdAt = typeof record.createdAt === 'number' ? record.createdAt : Date.now()
  const updatedAt = typeof record.updatedAt === 'number' ? record.updatedAt : createdAt
  return {
    id,
    name,
    createdAt,
    updatedAt,
    coverImageId: typeof record.coverImageId === 'string' ? record.coverImageId : null,
    archived: record.archived === 1 ? 1 : 0,
    schemaVersion: PROJECT_SCHEMA_VERSION,
  }
}

export async function listProjects(): Promise<ProjectRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('projects', 'by-updated')
  return rows
    .map(sanitizeProject)
    .filter((project): project is ProjectRecord => project !== null)
    .reverse()
}

export async function getProject(id: string): Promise<ProjectRecord | null> {
  return sanitizeProject(await (await getDB()).get('projects', id))
}

export async function createProject(
  name = '未命名项目',
  draft?: ComicDraft,
  position?: ComicPosition,
): Promise<ProjectRecord> {
  const now = Date.now()
  const id = projectId()
  const projectDraft = draft ?? createDefaultComicDraft()
  const firstPageId = projectDraft.pages[0]?.id ?? 'page-1'
  const project: ProjectRecord = {
    id,
    name: name.trim().slice(0, 80) || '未命名项目',
    createdAt: now,
    updatedAt: now,
    coverImageId: projectDraft.publish.coverImageId ?? firstSelectedImageId(projectDraft),
    archived: 0,
    schemaVersion: PROJECT_SCHEMA_VERSION,
  }
  const record: ProjectDraftRecord = {
    projectId: id,
    draft: projectDraft,
    position: position ?? { tab: 'flow', pageId: firstPageId },
    updatedAt: now,
  }

  const db = await getDB()
  const tx = db.transaction(['projects', 'projectDrafts'], 'readwrite')
  await Promise.all([tx.objectStore('projects').put(project), tx.objectStore('projectDrafts').put(record), tx.done])
  return project
}

export async function renameProject(id: string, name: string): Promise<ProjectRecord> {
  const db = await getDB()
  const tx = db.transaction('projects', 'readwrite')
  const store = tx.objectStore('projects')
  const existing = await store.get(id)
  if (!existing) {
    await tx.done
    throw new Error('项目不存在')
  }
  const next: ProjectRecord = {
    ...existing,
    name: name.trim().slice(0, 80) || existing.name,
    updatedAt: Date.now(),
  }
  await store.put(next)
  await tx.done
  return next
}

export async function setProjectCover(id: string, coverImageId: string | null): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('projects', 'readwrite')
  const store = tx.objectStore('projects')
  const existing = await store.get(id)
  if (!existing) {
    await tx.done
    return
  }
  await store.put({ ...existing, coverImageId, updatedAt: Date.now() })
  await tx.done
}

/** 删除项目及其图片、历史、任务；角色卡是全局资产，不在这里删。 */
export async function deleteProject(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['projects', 'projectDrafts', 'comicImages', 'generationHistory', 'jobs'], 'readwrite')

  let imageCursor = await tx.objectStore('comicImages').index('by-project').openCursor(IDBKeyRange.only(id))
  while (imageCursor) {
    await imageCursor.delete()
    imageCursor = await imageCursor.continue()
  }

  let historyCursor = await tx.objectStore('generationHistory').index('by-project').openCursor(IDBKeyRange.only(id))
  while (historyCursor) {
    await historyCursor.delete()
    historyCursor = await historyCursor.continue()
  }

  let jobCursor = await tx.objectStore('jobs').index('by-project').openCursor(IDBKeyRange.only(id))
  while (jobCursor) {
    await jobCursor.delete()
    jobCursor = await jobCursor.continue()
  }

  await tx.objectStore('projectDrafts').delete(id)
  await tx.objectStore('projects').delete(id)
  await tx.done
}

/** 复制一份草稿；已选图和额外参考图复制 Blob，候选图不复制。 */
export async function duplicateProject(id: string): Promise<ProjectRecord> {
  const db = await getDB()
  const tx = db.transaction(['projects', 'projectDrafts', 'comicImages'], 'readwrite')
  const projects = tx.objectStore('projects')
  const drafts = tx.objectStore('projectDrafts')
  const images = tx.objectStore('comicImages')

  const source = await projects.get(id)
  const record = await drafts.get(id)
  if (!source || !record) {
    await tx.done
    throw new Error('项目不存在')
  }

  const now = Date.now()
  const nextId = projectId()
  const nextDraft: ComicDraft = structuredClone(record.draft)
  const imageMap = new Map<string, string>()
  const sourceImages = (await images.index('by-project').getAll(id)).filter(
    (image) => image.kind === 'selected' || image.kind === 'reference',
  )

  for (const image of sourceImages) {
    const nextImageId = crypto.randomUUID()
    imageMap.set(image.id, nextImageId)
    const copy: ComicImageRecord = {
      ...image,
      id: nextImageId,
      projectId: nextId,
      createdAt: now,
    }
    await images.put(copy)
  }

  const remap = (imageId: string | null): string | null => (imageId ? (imageMap.get(imageId) ?? imageId) : null)

  for (const page of nextDraft.pages) {
    for (const panel of page.panels) {
      panel.selectedImageId = remap(panel.selectedImageId)
      panel.referenceIds = panel.referenceIds.map((imageId) => remap(imageId) ?? imageId)
    }
  }

  const project: ProjectRecord = {
    ...source,
    id: nextId,
    name: `${source.name} 副本`.slice(0, 80),
    createdAt: now,
    updatedAt: now,
    coverImageId: remap(source.coverImageId),
    archived: 0,
  }
  const nextRecord: ProjectDraftRecord = {
    ...record,
    projectId: nextId,
    draft: nextDraft,
    updatedAt: now,
  }

  await Promise.all([projects.put(project), drafts.put(nextRecord), tx.done])
  return project
}

export async function touchProject(id: string, at = Date.now()): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('projects', 'readwrite')
  const store = tx.objectStore('projects')
  const existing = await store.get(id)
  if (existing) await store.put({ ...existing, updatedAt: at })
  await tx.done
}

export async function loadProjectPosition(id: string): Promise<ComicPosition | null> {
  const record = await (await getDB()).get('projectDrafts', id)
  return record?.position ?? null
}
