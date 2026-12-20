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

export interface ImageRect {
  x: number
  y: number
  width: number
  height: number
}

/** 把完整源图等比放入目标画布的区域（不裁切内容）。 */
export function containImageRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): ImageRect {
  if (sourceWidth <= 0 || sourceHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    return { x: 0, y: 0, width: Math.max(1, targetWidth), height: Math.max(1, targetHeight) }
  }
  const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight)
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  return {
    x: Math.floor((targetWidth - width) / 2),
    y: Math.floor((targetHeight - height) / 2),
    width,
    height,
  }
}

/** 铺满目标画布并居中裁切源图的区域，只用于生成模糊背景层。 */
export function coverImageRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): ImageRect {
  if (sourceWidth <= 0 || sourceHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    return { x: 0, y: 0, width: Math.max(1, targetWidth), height: Math.max(1, targetHeight) }
  }
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight)
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  return {
    x: Math.round((targetWidth - width) / 2),
    y: Math.round((targetHeight - height) / 2),
    width,
    height,
  }
}

/**
 * 把生成图完整适配到目标尺寸：保持内容不裁切，富余区域用原图模糊放大的背景补齐。
 * 例：1024x1536（2:3）→ 1080x1440（3:4）时内容为 960x1440，左右各补 60px 背景。
 */
export async function fitImageDataUrlToSize(src: string, width: number, height: number): Promise<string> {
  try {
    const response = await fetch(src)
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) {
      throw new AppError({ kind: 'validation', message: '生成图不是有效图片' })
    }
    const bitmap = await createImageBitmap(blob)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) {
        throw new AppError({ kind: 'validation', message: '浏览器无法创建图片画布' })
      }
      const fit = containImageRect(bitmap.width, bitmap.height, width, height)
      const backdrop = coverImageRect(bitmap.width, bitmap.height, width, height)
      const inset = Math.round(Math.max(width, height) * 0.04)
      const blur = Math.max(12, Math.round(Math.min(width, height) * 0.022))
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.fillStyle = '#efe9df'
      context.fillRect(0, 0, width, height)
      context.save()
      context.filter = `blur(${blur}px)`
      context.drawImage(
        bitmap,
        backdrop.x - inset,
        backdrop.y - inset,
        backdrop.width + inset * 2,
        backdrop.height + inset * 2,
      )
      context.restore()
      context.drawImage(bitmap, fit.x, fit.y, fit.width, fit.height)
      return canvas.toDataURL('image/png')
    } finally {
      bitmap.close()
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError({
      kind: 'validation',
      message: '生成图适配目标尺寸失败，请重新生成',
      cause: error,
    })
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
