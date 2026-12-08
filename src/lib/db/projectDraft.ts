/** 项目草稿仓储：草稿只含 JSON 和图片 id，不再写入 data URL。 */
import { type ComicDraft, firstSelectedImageId, sanitizeComicDraft } from '../comic'
import { getDB } from './core'
import type { ComicPosition, ProjectDraftRecord } from './types'

export type { ComicPosition } from './types'

function sanitizePosition(raw: unknown, fallbackPageId: string): ComicPosition {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { tab: 'flow', pageId: fallbackPageId }
  }
  const record = raw as Record<string, unknown>
  const tab = record.tab === 'flow' || record.tab === 'canvas' || record.tab === 'publish' ? record.tab : 'flow'
  const pageId = typeof record.pageId === 'string' && record.pageId ? record.pageId : fallbackPageId
  return { tab, pageId }
}

export async function loadProjectDraft(projectId: string): Promise<ComicDraft | null> {
  const raw = await (await getDB()).get('projectDrafts', projectId)
  if (!raw) return null
  const draft = sanitizeComicDraft(raw.draft)
  if (!draft) throw new Error('草稿格式无法识别，原稿未改动')
  return draft
}

export async function loadProjectWorkspace(
  projectId: string,
): Promise<{ draft: ComicDraft | null; position: ComicPosition | null; updatedAt: number | null }> {
  const raw = await (await getDB()).get('projectDrafts', projectId)
  if (!raw) return { draft: null, position: null, updatedAt: null }
  const draft = sanitizeComicDraft(raw.draft)
  if (!draft) throw new Error('草稿格式无法识别，原稿未改动')
  const fallbackPageId = draft.pages[0]?.id ?? 'page-1'
  return {
    draft,
    position: sanitizePosition(raw.position, fallbackPageId),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : null,
  }
}

export async function saveProjectDraft(projectId: string, draft: ComicDraft, position: ComicPosition): Promise<void> {
  const now = Date.now()
  const db = await getDB()
  const tx = db.transaction(['projectDrafts', 'projects'], 'readwrite')
  const drafts = tx.objectStore('projectDrafts')
  const projects = tx.objectStore('projects')

  const record: ProjectDraftRecord = { projectId, draft, position, updatedAt: now }
  await drafts.put(record)

  const project = await projects.get(projectId)
  if (!project) {
    await tx.done
    throw new Error('项目不存在，草稿未保存')
  }

  const selectedIds = new Set(
    draft.pages.flatMap((page) =>
      page.panels.map((panel) => panel.selectedImageId).filter((id): id is string => Boolean(id)),
    ),
  )
  const coverImageId =
    draft.publish.coverImageId ??
    (project.coverImageId && selectedIds.has(project.coverImageId) ? project.coverImageId : firstSelectedImageId(draft))

  await projects.put({
    ...project,
    coverImageId,
    updatedAt: now,
  })
  await tx.done
}

export async function clearProjectDraft(projectId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('projectDrafts', 'readwrite')
  await tx.store.delete(projectId)
  await tx.done
}
