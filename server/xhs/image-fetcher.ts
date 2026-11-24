import { XhsImportError } from './errors'
import { isXhsNoteImageUrl, normalizeXhsImageUrl } from '../../src/lib/xhs'

const IMAGE_TIMEOUT_MS = 25_000
const MAX_IMAGE_BYTES = 25 * 1024 * 1024
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'])

export interface FetchedImage {
  contentType: string
  body: Buffer
}

function sniffImageMime(body: Buffer): string | null {
  if (body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return 'image/jpeg'
  if (
    body.length >= 8 && body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47 &&
    body[4] === 0x0d && body[5] === 0x0a && body[6] === 0x1a && body[7] === 0x0a
  ) return 'image/png'
  if (body.length >= 12 && body.toString('ascii', 0, 4) === 'RIFF' && body.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (body.length >= 6) {
    const header = body.toString('ascii', 0, 6)
    if (header === 'GIF87a' || header === 'GIF89a') return 'image/gif'
  }
  if (body.length >= 12 && body.toString('ascii', 4, 8) === 'ftyp') {
    const brand = body.toString('ascii', 8, 12)
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
  }
  return null
}

async function readBodyWithLimit(response: Response): Promise<Buffer> {
  if (!response.body) throw new XhsImportError('image_fetch_failed', '图片响应为空', 502)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_IMAGE_BYTES) {
      await reader.cancel().catch(() => {})
      throw new XhsImportError('image_too_large', `图片超过 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB，已跳过。`, 413)
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))
}

export async function fetchXhsImage(rawUrl: string): Promise<FetchedImage> {
  let current = normalizeXhsImageUrl(rawUrl)
  if (!current || !isXhsNoteImageUrl(current)) {
    throw new XhsImportError('image_not_allowed', '图片地址不在允许的小红书 CDN 范围内。', 400)
  }

  for (let redirect = 0; redirect <= 3; redirect++) {
    let response: Response
    try {
      response = await fetch(current, {
        redirect: 'manual',
        signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
        headers: {
          'user-agent': DESKTOP_UA,
          referer: 'https://www.xiaohongshu.com/',
          accept: 'image/webp,image/avif,image/png,image/jpeg,image/*;q=0.8',
          'accept-language': 'zh-CN,zh;q=0.9',
        },
      })
    } catch (err) {
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new XhsImportError('image_fetch_failed', '图片下载超时，请稍后重试。', 502)
      }
      const detail = err instanceof Error ? err.message : String(err)
      throw new XhsImportError('image_fetch_failed', `图片下载失败：${detail}`, 502, detail)
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new XhsImportError('image_fetch_failed', '图片重定向缺少 Location', 502)
      const next = new URL(location, current).toString()
      if (!isXhsNoteImageUrl(next)) throw new XhsImportError('image_not_allowed', '图片重定向到了非小红书 CDN。', 400)
      current = next
      continue
    }
    if (!response.ok) throw new XhsImportError('image_fetch_failed', `图片下载失败：HTTP ${response.status}`, 502)

    const declaredType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (declaredType && !ALLOWED_IMAGE_TYPES.has(declaredType)) {
      throw new XhsImportError('image_fetch_failed', `图片类型不支持：${declaredType}`, 502)
    }
    const declaredLength = Number(response.headers.get('content-length') ?? 0)
    if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
      throw new XhsImportError('image_too_large', `图片超过 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB，已跳过。`, 413)
    }
    const body = await readBodyWithLimit(response)
    if (body.length === 0) throw new XhsImportError('image_fetch_failed', '图片响应为空', 502)
    const contentType = sniffImageMime(body) ?? (ALLOWED_IMAGE_TYPES.has(declaredType) ? declaredType : null)
    if (!contentType) throw new XhsImportError('image_fetch_failed', '返回内容不是可识别的图片', 502)
    return { contentType, body }
  }
  throw new XhsImportError('image_fetch_failed', '图片重定向次数过多', 502)
}
