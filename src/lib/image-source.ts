/** 图片源工具：远端下载、读取尺寸和小图缩略图；供漫画落库与独立生图共用。 */

import { dataUrlToBlob } from './image-data.ts'

const REMOTE_TIMEOUT_MS = 15_000
const THUMB_MAX_EDGE = 360
const THUMB_QUALITY = 0.72

/** 把 http(s) 图片下载成 Blob；非 2xx、空内容或非图片类型都抛错。 */
export async function downloadImageBlob(source: string): Promise<Blob> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS)
  try {
    const response = await fetch(source, { signal: controller.signal, credentials: 'omit' })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const blob = await response.blob()
    if (blob.size === 0) throw new Error('返回内容为空')
    if (blob.type.startsWith('text/') || blob.type.includes('json')) {
      throw new Error(`返回的不是图片（${blob.type || '未知类型'}）`)
    }
    return blob
  } finally {
    clearTimeout(timer)
  }
}

/** 把 data URL、blob URL 或 http(s) 图片转成 Blob；用于历史结果复用和落库。 */
export async function imageSourceToBlob(source: string): Promise<Blob> {
  const value = source.trim()
  if (value.startsWith('data:image/')) return dataUrlToBlob(value)
  if (value.startsWith('blob:')) {
    const response = await fetch(value)
    if (!response.ok) throw new Error(`读取本地图片失败（HTTP ${response.status}）`)
    const blob = await response.blob()
    if (blob.size === 0) throw new Error('本地图片为空')
    return blob
  }
  if (/^https?:\/\//i.test(value)) return downloadImageBlob(value)
  throw new Error('图片来源不是 data URL、blob URL 或 http(s) 地址')
}

/** 读取图片宽高；环境不支持或解码失败时返回 0，不影响按 Blob 展示。 */
export async function readImageSize(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap !== 'function') return { width: 0, height: 0 }
  const bitmap = await createImageBitmap(blob)
  try {
    return { width: bitmap.width, height: bitmap.height }
  } finally {
    bitmap.close()
  }
}

/** 生成历史列表用的封面缩略图；失败返回 null，由调用方回退到无封面卡片。 */
export async function createImageThumbDataUrl(
  blob: Blob,
  maxEdge = THUMB_MAX_EDGE,
  quality = THUMB_QUALITY,
): Promise<string | null> {
  if (typeof createImageBitmap !== 'function') return null
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return null

    // JPEG 不保留透明通道，先铺白底，避免透明区域变黑。
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', quality)
  } catch {
    return null
  } finally {
    bitmap?.close()
  }
}
