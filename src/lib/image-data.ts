import { AppError } from './errors.ts'

/** data URL 转 Blob，供 multipart /images/edits 使用。 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl)
  if (!match) {
    throw new AppError({ kind: 'validation', message: '参考图不是合法的 data URL' })
  }

  const mimeType = match[1] || 'image/png'
  const data = match[3] ?? ''
  if (!match[2]) {
    return new Blob([decodeURIComponent(data)], { type: mimeType })
  }

  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Blob([bytes], { type: mimeType })
}

/** Blob 转 data URL，用于把角色卡里的 reference Blob 带进生图请求。 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new AppError({ kind: 'unknown', message: '读取图片失败' }))
    }
    reader.onerror = () => reject(new AppError({ kind: 'unknown', message: '读取图片失败' }))
    reader.readAsDataURL(blob)
  })
}

/** 计算把源图裁成目标宽高比时的源区域：保持完整宽度或高度，居中裁切。 */
export function aspectCropRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): { x: number; y: number; width: number; height: number } {
  if (sourceWidth <= 0 || sourceHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    return { x: 0, y: 0, width: Math.max(1, sourceWidth), height: Math.max(1, sourceHeight) }
  }
  const targetAspect = targetWidth / targetHeight
  const sourceAspect = sourceWidth / sourceHeight
  if (sourceAspect > targetAspect) {
    const width = Math.max(1, Math.round(sourceHeight * targetAspect))
    return {
      x: Math.max(0, Math.floor((sourceWidth - width) / 2)),
      y: 0,
      width: Math.min(width, sourceWidth),
      height: sourceHeight,
    }
  }
  const height = Math.max(1, Math.round(sourceWidth / targetAspect))
  return {
    x: 0,
    y: Math.max(0, Math.floor((sourceHeight - height) / 2)),
    width: sourceWidth,
    height: Math.min(height, sourceHeight),
  }
}

/** 把生成图居中裁切并缩放到指定宽高，输出 PNG data URL（浏览器侧使用）。 */
export async function normalizeImageDataUrlToSize(src: string, width: number, height: number): Promise<string> {
  try {
    const response = await fetch(src)
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) return src
    const bitmap = await createImageBitmap(blob)
    try {
      const crop = aspectCropRect(bitmap.width, bitmap.height, width, height)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return src
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
      return canvas.toDataURL('image/png')
    } finally {
      bitmap.close()
    }
  } catch {
    return src
  }
}

/** 一致性评分前把图缩小，控制视觉模型 token；失败时退回原图。 */
export async function resizeDataUrl(src: string, maxEdge = 640, quality = 0.8): Promise<string> {
  try {
    const response = await fetch(src)
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) return src
    const bitmap = await createImageBitmap(blob)
    try {
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return src
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      context.drawImage(bitmap, 0, 0, width, height)
      return canvas.toDataURL('image/jpeg', quality)
    } finally {
      bitmap.close()
    }
  } catch {
    return src
  }
}
