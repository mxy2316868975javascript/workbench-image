/** 美甲图片仓储：源图、AI 生成图和 Canvas 合成图都以 Blob 存 IndexedDB。 */

import { AppError, messageOf } from '../errors.ts'
import { dataUrlToBlob } from '../image-data.ts'
import type { NailImageKind, NailSlot } from '../nail/types.ts'
import { getDB } from './core.ts'
import type { NailImageRecord } from './types'

export async function saveNailSourceImage(input: {
  id: string
  projectId: string
  role: 'design' | 'hand'
  blob: Blob
  mime: string
  width: number
  height: number
}): Promise<NailImageRecord> {
  const record: NailImageRecord = {
    id: input.id,
    projectId: input.projectId,
    slot: input.role,
    kind: 'source',
    blob: input.blob,
    mime: input.mime || input.blob.type || 'image/webp',
    width: input.width,
    height: input.height,
  }
  await (await getDB()).put('nailImages', record)
  return record
}

/** 生成图 / 合成图：同一项目 + 槽位 + 类型覆盖旧记录。 */
export async function putNailImageDataUrl(input: {
  projectId: string
  slot: NailSlot
  kind: Extract<NailImageKind, 'generated' | 'composite'>
  dataUrl: string
  width: number
  height: number
}): Promise<NailImageRecord> {
  if (!input.dataUrl.startsWith('data:image/')) {
    throw new AppError({ kind: 'validation', message: '生成结果不是图片数据' })
  }
  try {
    const blob = dataUrlToBlob(input.dataUrl)
    const record: NailImageRecord = {
      id: `${input.projectId}:${input.kind}:${input.slot}`,
      projectId: input.projectId,
      slot: input.slot,
      kind: input.kind,
      blob,
      mime: blob.type || 'image/png',
      width: input.width,
      height: input.height,
    }
    await (await getDB()).put('nailImages', record)
    return record
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({ kind: 'storage', message: `美甲图片保存失败：${messageOf(error)}` })
  }
}

export async function listNailImages(projectId: string): Promise<NailImageRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('nailImages', 'by-project', projectId)
  return rows.filter((row) => row.blob instanceof Blob)
}

export async function deleteNailImage(id: string): Promise<void> {
  await (await getDB()).delete('nailImages', id)
}

export async function deleteNailImagesByProject(projectId: string): Promise<void> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('nailImages', 'by-project', projectId)
  if (rows.length === 0) return
  const tx = db.transaction('nailImages', 'readwrite')
  for (const row of rows) await tx.store.delete(row.id)
  await tx.done
}
