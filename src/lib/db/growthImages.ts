/** 内容增长生成图仓储：logo 和帖子配图都以 Blob 存在这里，草稿只留 id。 */
import { AppError, messageOf } from '../errors.ts'
import { dataUrlToBlob } from '../image-data.ts'
import { getDB } from './core.ts'
import type { GrowthImageKind, GrowthImageRecord } from './types.ts'

/** 同一 projectId + kind + postId 只保留一条记录：删旧和写新在同一个事务里。 */
export async function replaceGrowthImage(record: GrowthImageRecord): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('growthImages', 'readwrite')
  const rows = await tx.store.index('by-project').getAll(record.projectId)
  for (const row of rows) {
    if (row.kind === record.kind && row.postId === record.postId) await tx.store.delete(row.id)
  }
  await tx.store.put(record)
  await tx.done
}

/** 把生成结果的 data URL 落库；失败抛错，由调用方把对应的生成状态标成 error。 */
export async function putGrowthImageDataUrl(input: {
  projectId: string
  kind: GrowthImageKind
  postId: string | null
  dataUrl: string
}): Promise<GrowthImageRecord> {
  if (!input.dataUrl.startsWith('data:image/')) {
    throw new AppError({ kind: 'validation', message: '生成结果不是图片数据' })
  }
  try {
    const blob = dataUrlToBlob(input.dataUrl)
    const record: GrowthImageRecord = {
      id: crypto.randomUUID(),
      projectId: input.projectId,
      kind: input.kind,
      postId: input.kind === 'logo' ? null : input.postId,
      blob,
      mime: blob.type || 'image/png',
    }
    await replaceGrowthImage(record)
    return record
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({ kind: 'storage', message: `生成图保存失败：${messageOf(error)}` })
  }
}

export async function listGrowthImages(projectId: string): Promise<GrowthImageRecord[]> {
  const rows = await (await getDB()).getAllFromIndex('growthImages', 'by-project', projectId)
  return rows.filter((row) => row.blob instanceof Blob)
}

export async function deleteGrowthImagesByProject(projectId: string): Promise<void> {
  const db = await getDB()
  const rows = await db.getAllFromIndex('growthImages', 'by-project', projectId)
  if (rows.length === 0) return
  const tx = db.transaction('growthImages', 'readwrite')
  for (const row of rows) await tx.store.delete(row.id)
  await tx.done
}

export async function deleteGrowthImagesByProjects(projectIds: string[]): Promise<void> {
  for (const id of [...new Set(projectIds)]) await deleteGrowthImagesByProject(id)
}
