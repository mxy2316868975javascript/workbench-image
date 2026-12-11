/** 链接拆解生成图仓储：样图和批量结果都以 Blob 存在这里，草稿只留 id。 */
import { dataUrlToBlob } from '../image-data.ts'
import { getDB } from './core.ts'
import type { LinkImageKind, LinkImageRecord } from './types'

export async function putLinkImage(record: LinkImageRecord): Promise<void> {
  const db = await getDB()
  await db.put('linkImages', record)
}

/** 把生成结果的 data URL 落库，返回带 id 的记录；失败返回 null。 */
export async function putLinkImageDataUrl(input: {
  draftId: string
  index: number
  kind: LinkImageKind
  dataUrl: string
  prompt?: string
  seed?: number | null
}): Promise<LinkImageRecord | null> {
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
    const record: LinkImageRecord = {
      id: crypto.randomUUID(),
      draftId: input.draftId,
      index: input.index,
      kind: input.kind,
      blob,
      mime: blob.type || 'image/png',
      width,
      height,
      prompt: input.prompt,
      seed: input.seed ?? null,
      createdAt: Date.now(),
    }
    await putLinkImage(record)
    return record
  } catch (error) {
    console.warn('[link] 生成图落库失败', error)
    return null
  }
}

export async function getLinkImage(id: string): Promise<LinkImageRecord | null> {
  const record = await (await getDB()).get('linkImages', id)
  return record && record.blob instanceof Blob ? record : null
}

export async function listLinkImages(draftId: string): Promise<LinkImageRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('linkImages', 'by-draft', draftId)
  return rows.filter((row) => row.blob instanceof Blob).sort((a, b) => a.index - b.index)
}

export async function deleteLinkImagesByDraft(draftId: string): Promise<void> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('linkImages', 'by-draft', draftId)
  const tx = db.transaction('linkImages', 'readwrite')
  for (const row of rows) await tx.store.delete(row.id)
  await tx.done
}
