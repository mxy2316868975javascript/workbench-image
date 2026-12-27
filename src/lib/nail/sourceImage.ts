import type { NailDraft } from './types.ts'

export interface PreparedSourceImage {
  id: string
  blob: Blob
  mime: string
  width: number
  height: number
}

export interface PrepareAndSaveSourceImageInput {
  file: File
  role: 'design' | 'hand'
  projectId: string
  epoch: number
  mode: NailDraft['mode']
  isCurrent: (projectId: string, epoch: number, mode: NailDraft['mode']) => boolean
  prepare: (file: File, options: { maxEdge: number }) => Promise<PreparedSourceImage>
  toDataUrl: (blob: Blob) => Promise<string>
  save: (input: {
    id: string
    projectId: string
    role: 'design' | 'hand'
    blob: Blob
    mime: string
    width: number
    height: number
  }) => Promise<void>
  deleteImage: (id: string) => Promise<void>
}

export interface SavedSourceImage {
  id: string
  dataUrl: string
  width: number
  height: number
}

/** 准备并保存美甲源图；每个 await 后校验项目/epoch/模式，过期就清理已写入记录。 */
export async function prepareAndSaveSourceImage(
  input: PrepareAndSaveSourceImageInput,
): Promise<SavedSourceImage | null> {
  const current = (): boolean => input.isCurrent(input.projectId, input.epoch, input.mode)
  const prepared = await input.prepare(input.file, { maxEdge: 1536 })
  if (!current()) return null
  const dataUrl = await input.toDataUrl(prepared.blob)
  if (!current()) return null
  try {
    await input.save({
      id: prepared.id,
      projectId: input.projectId,
      role: input.role,
      blob: prepared.blob,
      mime: prepared.mime,
      width: prepared.width,
      height: prepared.height,
    })
  } catch (error) {
    await input.deleteImage(prepared.id).catch(() => {})
    throw error
  }
  if (!current()) {
    await input.deleteImage(prepared.id).catch(() => {})
    return null
  }
  return { id: prepared.id, dataUrl, width: prepared.width, height: prepared.height }
}
