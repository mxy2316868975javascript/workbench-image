/**
 * 浏览器端图片事实检测：格式、真实像素尺寸、透明通道、SHA-256。
 * 对应 validate_delivery.py 中 Pillow 的职责。
 */
import type { IpImageFacts } from './types'

export function sniffImageFormat(bytes: Uint8Array): IpImageFacts['format'] {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'PNG'
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'JPEG'
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'WEBP'
  }
  return 'UNKNOWN'
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1]
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  )
}

function pngSize(bytes: Uint8Array): [number, number] | undefined {
  if (bytes.length < 24) return undefined
  return [readUint32BE(bytes, 16), readUint32BE(bytes, 20)]
}

function jpegSize(bytes: Uint8Array): [number, number] | undefined {
  let offset = 2
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    let marker = bytes[offset + 1]
    offset += 2
    while (marker === 0xff) {
      marker = bytes[offset]
      offset += 1
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 2 > bytes.length) return undefined
    const length = readUint16BE(bytes, offset)
    if (length < 2) return undefined
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (offset + 7 > bytes.length) return undefined
      const height = readUint16BE(bytes, offset + 3)
      const width = readUint16BE(bytes, offset + 5)
      return [width, height]
    }
    offset += length
  }
  return undefined
}

function webpSize(bytes: Uint8Array): [number, number] | undefined {
  if (bytes.length < 30) return undefined
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15])
  if (chunk === 'VP8X') {
    const width = readUint24LE(bytes, 24) + 1
    const height = readUint24LE(bytes, 27) + 1
    return [width, height]
  }
  if (chunk === 'VP8 ') {
    const start = 20
    if (bytes.length < start + 10) return undefined
    const width = readUint16LE(bytes, start + 6) & 0x3fff
    const height = readUint16LE(bytes, start + 8) & 0x3fff
    return [width, height]
  }
  if (chunk === 'VP8L') {
    if (bytes.length < 25) return undefined
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)
    const width = (bits & 0x3fff) + 1
    const height = ((bits >>> 14) & 0x3fff) + 1
    return [width, height]
  }
  return undefined
}

export function readImageSizeFromBytes(bytes: Uint8Array): [number, number] | undefined {
  const format = sniffImageFormat(bytes)
  if (format === 'PNG') return pngSize(bytes)
  if (format === 'JPEG') return jpegSize(bytes)
  if (format === 'WEBP') return webpSize(bytes)
  return undefined
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  const bytes = new Uint8Array(digest)
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

async function canvasHasAlpha(blob: Blob): Promise<boolean> {
  if (typeof createImageBitmap === 'undefined') {
    throw new Error('当前环境不支持 createImageBitmap，无法检测透明通道')
  }
  const bitmap = await createImageBitmap(blob)
  try {
    const width = bitmap.width
    const height = bitmap.height
    let context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(width, height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('无法创建 OffscreenCanvas 2D 上下文')
      context = ctx
    } else if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('无法创建 Canvas 2D 上下文')
      context = ctx
    } else {
      throw new Error('当前环境没有 Canvas，无法检测透明通道')
    }
    context.drawImage(bitmap, 0, 0)
    const data = context.getImageData(0, 0, width, height).data
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] < 255) return true
    }
    return false
  } finally {
    bitmap.close()
  }
}

export async function computeImageFacts(blob: Blob): Promise<IpImageFacts> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const format = sniffImageFormat(bytes)
  const size = readImageSizeFromBytes(bytes) ?? [0, 0]
  let hasAlpha = false
  if (format === 'PNG' || format === 'WEBP') {
    hasAlpha = await canvasHasAlpha(blob)
  }
  return {
    format,
    pixelSize: size,
    hasAlpha,
    sha256: await sha256Hex(blob),
  }
}

/** 从已经测得的字段组装事实，供单测和非浏览器环境使用。 */
export function imageFactsFrom(options: {
  format: IpImageFacts['format']
  width: number
  height: number
  hasAlpha?: boolean
  sha256?: string
}): IpImageFacts {
  return {
    format: options.format,
    pixelSize: [options.width, options.height],
    hasAlpha: options.hasAlpha ?? false,
    sha256: options.sha256 ?? '',
  }
}
