/** 链接拆解生成图仓储：样图和批量结果都以 Blob 存在这里，草稿只留 id。 */
import { AppError, messageOf } from '../errors.ts'
import { dataUrlToBlob } from '../image-data.ts'
import { getDB } from './core.ts'
import type { LinkImageKind, LinkImageRecord } from './types'

export async function putLinkImage(record: LinkImageRecord): Promise<void> {
  const db = await getDB()
  await db.put('linkImages', record)
}

/** 同一 draftId + index + kind 只保留一条记录：删旧和写新在同一个事务里。 */
export async function replaceLinkImage(record: LinkImageRecord): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('linkImages', 'readwrite')
  const rows = await tx.store.index('by-draft').getAll(record.draftId)
  for (const row of rows) {
    if (row.index === record.index && row.kind === record.kind) await tx.store.delete(row.id)
  }
  await tx.store.put(record)
  await tx.done
}

/** 把生成结果的 data URL 落库；失败抛错，由调用方把 plan 标成 error。 */
export async function putLinkImageDataUrl(input: {
  draftId: string
  index: number
  kind: LinkImageKind
  dataUrl: string
  prompt?: string
  seed?: number | null
}): Promise<LinkImageRecord> {
  if (!input.dataUrl.startsWith('data:image/')) {
    throw new AppError({ kind: 'validation', message: '生成结果不是图片数据' })
  }
  try {
    const blob = dataUrlToBlob(input.dataUrl)
    let width = 0
    let height = 0
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(blob)
        width = bitmap.width
        height = bitmap.height
        bitmap.close()
      } catch {
        /* 宽高只用于展示，取不到不影响落库 */
      }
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
    await replaceLinkImage(record)
    return record
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({ kind: 'storage', message: `生成图保存失败：${messageOf(error)}` })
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

export async function deleteLinkImagesBySlot(input: {
  draftId: string
  index: number
  kind: LinkImageKind
}): Promise<void> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('linkImages', 'by-draft', input.draftId)
  const targets = rows.filter((row) => row.index === input.index && row.kind === input.kind)
  if (targets.length === 0) return
  const tx = db.transaction('linkImages', 'readwrite')
  for (const row of targets) await tx.store.delete(row.id)
  await tx.done
}

export async function deleteLinkImagesByKinds(draftId: string, kinds: LinkImageKind[]): Promise<void> {
  const allowed = new Set(kinds)
  if (allowed.size === 0) return
  const db = await getDB()
  const rows = await db.getAllFromIndex('linkImages', 'by-draft', draftId)
  const targets = rows.filter((row) => allowed.has(row.kind))
  if (targets.length === 0) return
  const tx = db.transaction('linkImages', 'readwrite')
  for (const row of targets) await tx.store.delete(row.id)
  await tx.done
}

export async function deleteLinkImagesByDraft(draftId: string): Promise<void> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('linkImages', 'by-draft', draftId)
  const tx = db.transaction('linkImages', 'readwrite')
  for (const row of rows) await tx.store.delete(row.id)
  await tx.done
}

export async function deleteLinkImagesByDrafts(draftIds: string[]): Promise<void> {
  const unique = [...new Set(draftIds)]
  if (unique.length === 0) return
  const db = await getDB()
  const imageIds: string[] = []
  for (const draftId of unique) {
    const rows = await db.getAllFromIndex('linkImages', 'by-draft', draftId)
    for (const row of rows) imageIds.push(row.id)
  }
  if (imageIds.length === 0) return
  const tx = db.transaction('linkImages', 'readwrite')
  for (const id of imageIds) await tx.store.delete(id)
  await tx.done
}
