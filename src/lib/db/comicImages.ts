/** 项目图片仓储：已选图、候选、参考图和蒙版都以 Blob 存在这里，草稿只留 id。 */
import { dataUrlToBlob } from '../image-data.ts'
import { getDB } from './core.ts'
import type { ComicImageKind, ComicImageRecord } from './types'

export async function putComicImage(record: ComicImageRecord): Promise<void> {
  const db = await getDB()
  await db.put('comicImages', record)
}

/** 把笔记原图等 data URL 直接存成项目图片，返回带 id 的记录。 */
export async function putComicImageDataUrl(input: {
  projectId: string
  kind: ComicImageKind
  dataUrl: string
}): Promise<ComicImageRecord | null> {
  if (!input.dataUrl.startsWith('data:image/')) return null
  try {
    const blob = dataUrlToBlob(input.dataUrl)
    let width = 0
    let height = 0
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob)
      width = bitmap.width
      height = bitmap.height
      bitmap.close()
    }
    const record: ComicImageRecord = {
      id: crypto.randomUUID(),
      projectId: input.projectId,
      pageId: null,
      slot: null,
      kind: input.kind,
      blob,
      mime: blob.type || 'image/png',
      width,
      height,
      createdAt: Date.now(),
      seed: null,
      score: null,
    }
    await putComicImage(record)
    return record
  } catch (error) {
    console.warn('[comic] 笔记参考图落库失败', error)
    return null
  }
}

export async function getComicImage(id: string): Promise<ComicImageRecord | null> {
  const record = await (await getDB()).get('comicImages', id)
  return record && record.blob instanceof Blob ? record : null
}

export async function listComicImages(projectId: string): Promise<ComicImageRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('comicImages', 'by-project', projectId)
  return rows.filter((row) => row.blob instanceof Blob)
}

export async function listSelectedComicImages(projectId: string): Promise<ComicImageRecord[]> {
  return (await listComicImages(projectId)).filter((image) => image.kind === 'selected')
}

export async function deleteComicImage(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('comicImages', id)
}

export async function deleteComicImagesByProject(projectId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('comicImages', 'readwrite')
  const index = tx.store.index('by-project')
  let cursor = await index.openCursor(IDBKeyRange.only(projectId))
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }
  await tx.done
}

/** 只更新元数据（例如候选被选中），不复制 Blob。 */
export async function updateComicImageKind(id: string, kind: ComicImageKind): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('comicImages', 'readwrite')
  const store = tx.objectStore('comicImages')
  const existing = await store.get(id)
  if (existing) await store.put({ ...existing, kind })
  await tx.done
}
