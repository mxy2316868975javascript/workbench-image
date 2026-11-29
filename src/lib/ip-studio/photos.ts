/**
 * IP 照片上传和预览拼图。
 * 照片只在本机 IndexedDB 保存；生成时才按需发给用户配置的视觉/生图端点。
 */
import { makeReverseSourceBlob, makeThumbBlob, uid } from '../image-utils'
import { coerceRefFile, type RefReject } from '../refs'
import { computeImageFacts, readImageSizeFromBytes } from './image-facts'
import { IP_MAX_PHOTOS, IP_PHOTO_MAX_BYTES, type IpAsset, type IpPhoto, type IpPhotoRole } from './types'

export function normalizeIpPhotoFiles(
  files: FileList | File[],
  existingCount: number,
): { accepted: File[]; rejected: RefReject[] } {
  const accepted: File[] = []
  const rejected: RefReject[] = []
  let count = existingCount
  for (const file of Array.from(files as ArrayLike<File>)) {
    const name = file.name || '照片'
    if (!file.size) {
      rejected.push({ name, reason: '文件为空' })
      continue
    }
    if (file.size > IP_PHOTO_MAX_BYTES) {
      rejected.push({ name, reason: `单张不能超过 ${Math.round(IP_PHOTO_MAX_BYTES / 1024 / 1024)}MB` })
      continue
    }
    if (!coerceRefFile(file)) {
      rejected.push({ name, reason: '仅支持 PNG / JPEG / WebP' })
      continue
    }
    if (count >= IP_MAX_PHOTOS) {
      rejected.push({ name, reason: `最多 ${IP_MAX_PHOTOS} 张（一张主图 + 一张辅助图）` })
      continue
    }
    accepted.push(file)
    count += 1
  }
  return { accepted, rejected }
}

export async function prepareIpPhoto(options: {
  file: File
  projectId: string
  role: IpPhotoRole
}): Promise<IpPhoto> {
  const source = coerceRefFile(options.file)
  if (!source) throw new Error('仅支持 PNG / JPEG / WebP')
  const blob = await makeReverseSourceBlob(source)
  const thumb = (await makeThumbBlob(blob)) ?? blob
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const size = readImageSizeFromBytes(bytes) ?? [0, 0]
  let width = size[0]
  let height = size[1]
  if (!width || !height) {
    try {
      const bitmap = await createImageBitmap(blob)
      width = bitmap.width
      height = bitmap.height
      bitmap.close()
    } catch {
      width = 0
      height = 0
    }
  }
  const createdAt = Date.now()
  return {
    id: uid('ipp_'),
    projectId: options.projectId,
    blob,
    thumb,
    mime: blob.type || source.type || 'image/webp',
    width,
    height,
    role: options.role,
    usable: 'pending',
    notes: '',
    sourceRef: options.file.name,
    createdAt,
    updatedAt: createdAt,
  }
}

/** 保证只能有一张 primary_identity；设置主图时其余自动降为辅助图。 */
export function assignPhotoRole(photos: IpPhoto[], id: string, role: IpPhotoRole): IpPhoto[] {
  if (role === 'primary_identity') {
    return photos.map((photo) => {
      if (photo.id === id) return { ...photo, role, updatedAt: Date.now() }
      if (photo.role === 'primary_identity') {
        return { ...photo, role: 'optional_feature_check', updatedAt: Date.now() }
      }
      return photo
    })
  }
  return photos.map((photo) => (photo.id === id ? { ...photo, role, updatedAt: Date.now() } : photo))
}

function canvasToBlob(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob> {
  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob({ type: 'image/png' })
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('预览拼图导出失败'))
    }, 'image/png')
  })
}

/**
 * 只允许用 QA 通过的源资产拼预览图。
 * 拼图是 review_only，不替代任何 source_asset。
 */
export async function composePreviewSheet(assets: IpAsset[]): Promise<{
  blob: Blob
  thumb: Blob
  pixelSize: [number, number]
}> {
  if (assets.length === 0) throw new Error('没有可用的 QA 通过资产')
  const columns = assets.length <= 4 ? 2 : assets.length <= 9 ? 3 : 4
  const rows = Math.ceil(assets.length / columns)
  const cell = 512
  const width = columns * cell
  const height = rows * cell
  let canvas: OffscreenCanvas | HTMLCanvasElement
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(width, height)
  } else if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
  } else {
    throw new Error('当前环境没有 Canvas，无法生成预览拼图')
  }
  const context = canvas.getContext('2d') as
    | OffscreenCanvasRenderingContext2D
    | CanvasRenderingContext2D
    | null
  if (!context) throw new Error('无法创建 Canvas 2D 上下文')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index]
    const bitmap = await createImageBitmap(asset.blob)
    try {
      const scale = Math.min(cell / bitmap.width, cell / bitmap.height)
      const drawWidth = Math.max(1, Math.round(bitmap.width * scale))
      const drawHeight = Math.max(1, Math.round(bitmap.height * scale))
      const x = (index % columns) * cell + Math.round((cell - drawWidth) / 2)
      const y = Math.floor(index / columns) * cell + Math.round((cell - drawHeight) / 2)
      context.drawImage(bitmap, x, y, drawWidth, drawHeight)
    } finally {
      bitmap.close()
    }
  }

  const blob = await canvasToBlob(canvas)
  const thumb = (await makeThumbBlob(blob)) ?? blob
  const facts = await computeImageFacts(blob)
  return { blob, thumb, pixelSize: facts.pixelSize }
}
