import type { PreparedImage } from './characters/types'
import { AppError } from './errors'

const MAX_EDGE = 1024
export const REFERENCE_MAX_EDGE = 1536
const MAX_INPUT_BYTES = 12 * 1024 * 1024
const MAX_GENERATED_BYTES = 25 * 1024 * 1024

export interface PrepareImageOptions {
  /** 长边上限；参考图/封面用 1536 保留身份细节 */
  maxEdge?: number
  /** WebP 质量，0-1 */
  quality?: number
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const image = new Image()

    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new AppError({ kind: 'validation', message: '图片解码失败，换一张试试' }))
    }

    image.src = url
  })
}

function encodeCanvas(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    // 浏览器不支持 WebP 时会回退成 PNG，blob.type 会跟着变
    canvas.toBlob(resolve, 'image/webp', quality)
  })
}

/**
 * 压缩到指定长边，转成 WebP。
 * 必须在 IndexedDB 事务外调用，避免事务因等待非 IDB Promise 提前提交。
 */
export async function prepareImageBlob(
  blob: Blob,
  maxBytes = MAX_GENERATED_BYTES,
  options: PrepareImageOptions = {},
): Promise<PreparedImage> {
  if (!blob.type.startsWith('image/')) {
    throw new AppError({ kind: 'validation', message: '只能选择图片文件' })
  }
  if (blob.size > maxBytes) {
    throw new AppError({ kind: 'validation', message: `图片不能超过 ${Math.round(maxBytes / 1024 / 1024)}MB` })
  }

  const image = await loadImage(blob)
  const sourceWidth = image.naturalWidth
  const sourceHeight = image.naturalHeight
  if (sourceWidth === 0 || sourceHeight === 0) {
    throw new AppError({ kind: 'validation', message: '图片尺寸无效' })
  }

  const maxEdge = options.maxEdge ?? MAX_EDGE
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (!context) {
    throw new AppError({ kind: 'unknown', message: '当前浏览器不支持 Canvas' })
  }

  context.drawImage(image, 0, 0, width, height)
  const encoded = await encodeCanvas(canvas, options.quality ?? 0.85)
  if (!encoded) {
    throw new AppError({ kind: 'unknown', message: '图片压缩失败' })
  }

  return {
    id: crypto.randomUUID(),
    blob: encoded,
    mime: encoded.type || 'image/webp',
    width,
    height,
  }
}

export async function prepareImageFile(file: File, options: PrepareImageOptions = {}): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) {
    throw new AppError({ kind: 'validation', message: '只能选择图片文件' })
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new AppError({ kind: 'validation', message: '图片不能超过 12MB' })
  }

  return prepareImageBlob(file, MAX_INPUT_BYTES, options)
}
