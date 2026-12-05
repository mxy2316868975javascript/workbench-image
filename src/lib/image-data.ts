import { AppError } from './errors.ts'

const MAX_FILE_BYTES = 15 * 1024 * 1024

export function isDataUrl(value: string): boolean {
  return /^data:[^,]+,/.test(value)
}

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

/** 本地图片压到最长边 1536 再转 data URL，避免参考图请求体过大。 */
export async function fileToDataUrl(file: File, maxEdge = 1536, quality = 0.9): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new AppError({ kind: 'validation', message: '请选择图片文件（PNG / JPEG / WebP）' })
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new AppError({ kind: 'validation', message: '图片超过 15MB，请先压缩' })
  }

  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) {
      throw new AppError({ kind: 'unknown', message: '无法创建参考图画布' })
    }

    // JPEG 不保留透明通道，先铺白底避免透明区域变黑
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', quality)
  } finally {
    bitmap.close()
  }
}

/** 上传字体文件：不压缩，直接转 data URL；只存本机。 */
export function fileToFontDataUrl(file: File, maxBytes = 8 * 1024 * 1024): Promise<string> {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) {
    throw new AppError({ kind: 'validation', message: '字体格式只支持 ttf / otf / woff / woff2' })
  }
  if (file.size > maxBytes) {
    throw new AppError({
      kind: 'validation',
      message: `字体文件不能超过 ${Math.round(maxBytes / 1024 / 1024)}MB`,
    })
  }
  return blobToDataUrl(file)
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

/** canvas 渲染前把图片加载成 HTMLImageElement；远端图片尝试 CORS。 */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    if (!src.startsWith('data:')) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new AppError({ kind: 'network', message: '图片加载失败' }))
    image.src = src
  })
}
