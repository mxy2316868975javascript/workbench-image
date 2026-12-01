import type { Slide } from 'yet-another-react-lightbox'
import { AppError } from '@/lib/errors'
import type { ViewerImage, ViewerImageSource } from './types'

const MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/heic': 'heic',
}

/** 允许 http(s)、data:image、blob，以及同源/相对路径；拒绝 javascript/file 等来源。 */
export function resolveViewerSource(source: string): string {
  if (/^data:/i.test(source)) {
    if (!/^data:image\//i.test(source)) {
      throw new AppError({ kind: 'validation', message: '只支持图片类型的 data URL' })
    }
    return source
  }
  if (/^blob:/i.test(source)) return source

  try {
    const url = new URL(source, window.location.href)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol')
    return url.href
  } catch {
    throw new AppError({ kind: 'validation', message: '图片地址不合法或协议不受支持' })
  }
}

export function assertViewerSource(source: string): void {
  resolveViewerSource(source)
}

function toUrl(source: ViewerImageSource, ownedUrls: string[]): string {
  if (typeof source === 'string') {
    return resolveViewerSource(source)
  }

  if (source.type && !source.type.startsWith('image/')) {
    throw new AppError({ kind: 'validation', message: '只支持图片类型的 Blob' })
  }

  const url = URL.createObjectURL(source)
  ownedUrls.push(url)
  return url
}

/** 把业务图片转换成 YARL 能消费的 slide，Blob 会生成由查看器负责回收的 object URL。 */
export function buildSlide(image: ViewerImage, ownedUrls: string[]): Slide {
  const src = toUrl(image.src, ownedUrls)
  const thumbnail = image.thumbnail ? resolveViewerSource(image.thumbnail) : undefined

  return {
    type: 'image',
    src,
    alt: image.alt ?? image.title ?? image.id,
    width: image.width,
    height: image.height,
    thumbnail,
  }
}

export function sanitizeFilename(value: string): string {
  const cleaned = Array.from(value, (char) => {
    const code = char.charCodeAt(0)
    return code < 32 || code === 127 ? '-' : char
  })
    .join('')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 120)

  return cleaned || 'image'
}

export function extensionFor(source: string, mimeType?: string): string {
  if (mimeType && MIME_EXTENSIONS[mimeType]) return MIME_EXTENSIONS[mimeType]

  const dataMatch = /^data:image\/([a-z0-9.+-]+)/i.exec(source)
  if (dataMatch?.[1]) {
    const value = dataMatch[1].toLowerCase()
    return value === 'svg+xml' ? 'svg' : value
  }

  if (/^https?:/i.test(source)) {
    try {
      const pathname = new URL(source).pathname
      const match = /\.([a-z0-9]{2,5})$/i.exec(pathname)
      if (match?.[1]) return match[1].toLowerCase()
    } catch {
      // 地址不合法时走默认扩展名
    }
  }

  return 'png'
}

/** 下载文件名：业务指定的名字优先，缺扩展名时按 MIME/地址补。 */
export function filenameFor(image: ViewerImage, source?: string): string {
  const preferred = image.downloadName ?? image.title ?? image.id
  const name = sanitizeFilename(preferred)
  if (/\.[a-z0-9]{2,5}$/i.test(name)) return name
  const mimeType = image.mimeType ?? (image.src instanceof Blob ? image.src.type : undefined)
  return `${name}.${extensionFor(source ?? '', mimeType)}`
}

export function formatBytes(bytes: number | undefined): string | null {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return null
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatImageType(image: ViewerImage, source?: string): string {
  const mimeType = image.mimeType ?? (image.src instanceof Blob ? image.src.type : undefined)
  if (mimeType) {
    const subtype = mimeType.split('/')[1]
    if (subtype) return subtype.replace('svg+xml', 'svg').toUpperCase()
  }
  return extensionFor(source ?? '', mimeType).toUpperCase()
}
