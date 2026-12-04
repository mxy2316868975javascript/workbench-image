/** 创作台当前会话仓储：小 JSON 快照与原帖图片 Blob 分开存，文本编辑不重写图片。 */
import { blobToDataUrl, dataUrlToBlob } from '../image-data'
import { getDB } from './core'
import type { LabSessionImage, LabSessionImageRecord, LabSessionRecord } from './types'

export const LAB_SESSION_ID = 'current'

export interface LabSessionImageInput {
  /** 与 note-image-${index + 1} 对齐 */
  id: string
  index: number
  dataUrl: string
}

export interface LoadedLabSession {
  schemaVersion: number
  updatedAt: number
  snapshot: unknown
  images: LabSessionImageInput[]
}

function imageRecords(inputs: LabSessionImageInput[]): LabSessionImage[] {
  const records: LabSessionImage[] = []
  for (const input of inputs) {
    try {
      const blob = dataUrlToBlob(input.dataUrl)
      records.push({
        id: input.id,
        index: input.index,
        blob,
        mime: blob.type || 'image/jpeg',
      })
    } catch {
      // 单张图不合法时保留其余图片；加载端会按缺失图片提示。
    }
  }
  return records
}

export async function loadLabSession(): Promise<LoadedLabSession | null> {
  const db = await getDB()
  const tx = db.transaction(['labSessions', 'labSessionImages'], 'readonly')
  const [meta, bundle] = await Promise.all([
    tx.objectStore('labSessions').get(LAB_SESSION_ID),
    tx.objectStore('labSessionImages').get(LAB_SESSION_ID),
  ])
  await tx.done
  if (!meta) return null

  const images: LabSessionImageInput[] = []
  for (const image of bundle?.images ?? []) {
    try {
      images.push({
        id: image.id,
        index: image.index,
        dataUrl: await blobToDataUrl(image.blob),
      })
    } catch {
      // 图片损坏时仍恢复文字和其余图片。
    }
  }

  return {
    schemaVersion: meta.schemaVersion,
    updatedAt: meta.updatedAt,
    snapshot: meta.snapshot,
    images,
  }
}

export async function saveLabSession(
  snapshot: unknown,
  schemaVersion: number,
  images?: LabSessionImageInput[],
): Promise<void> {
  const now = Date.now()
  const record: LabSessionRecord = {
    id: LAB_SESSION_ID,
    schemaVersion,
    updatedAt: now,
    snapshot,
  }
  const records = images ? imageRecords(images) : null
  const bundle: LabSessionImageRecord | null =
    records && records.length > 0
      ? {
          sessionId: LAB_SESSION_ID,
          images: records,
          updatedAt: now,
        }
      : null

  const db = await getDB()
  const tx = db.transaction(['labSessions', 'labSessionImages'], 'readwrite')
  await tx.objectStore('labSessions').put(record)
  if (images !== undefined) {
    if (bundle) await tx.objectStore('labSessionImages').put(bundle)
    else await tx.objectStore('labSessionImages').delete(LAB_SESSION_ID)
  }
  await tx.done
}

/** 清空当前会话；已创建的项目和项目草稿不在这里删除。 */
export async function clearLabSession(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['labSessions', 'labSessionImages'], 'readwrite')
  await Promise.all([
    tx.objectStore('labSessions').delete(LAB_SESSION_ID),
    tx.objectStore('labSessionImages').delete(LAB_SESSION_ID),
  ])
  await tx.done
}
