import { AppError, messageOf } from './errors'
import { cleanLinkSource } from './link/publish-spec'

export interface XhsNote {
  url: string
  title: string
  desc: string
  author: string
  tags: string[]
  /** data:image/... 形式的配图，按笔记顺序，最多 18 张 */
  images: string[]
}

const REQUEST_TIMEOUT_MS = 120_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function parseNote(payload: unknown): XhsNote {
  if (!isRecord(payload)) {
    throw new AppError({ kind: 'validation', message: '本地分析服务返回了无法识别的数据' })
  }

  const images = Array.isArray(payload.images)
    ? payload.images.filter((item): item is string => typeof item === 'string' && item.startsWith('data:image/'))
    : []

  const rawTags = Array.isArray(payload.tags)
    ? payload.tags.filter((item): item is string => typeof item === 'string').slice(0, 12)
    : []
  const cleaned = cleanLinkSource({
    title: readString(payload.title, 200),
    caption: readString(payload.desc, 3000),
    tags: rawTags,
  })

  const note: XhsNote = {
    url: readString(payload.url, 800),
    title: cleaned.title,
    desc: cleaned.caption,
    author: readString(payload.author, 80),
    tags: cleaned.tags,
    images: images.slice(0, 18),
  }

  if (!note.title && note.images.length === 0) {
    throw new AppError({ kind: 'validation', message: '没有读到笔记内容，可能需要登录或链接已过期' })
  }

  return note
}

/** 请求本地 dev/preview 服务读取小红书分享页。 */
export async function extractXhsNote(url: string, signal?: AbortSignal): Promise<XhsNote> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })

  try {
    const response = await fetch('/api/xhs/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    })

    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      throw new AppError({
        kind: 'network',
        message: '本地分析服务不可用：需要用 pnpm dev 或 pnpm preview 启动，静态部署没有这个接口',
      })
    }

    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const message = isRecord(payload) ? readString(payload.error, 300) : ''
      throw new AppError({
        kind: 'http',
        status: response.status,
        message: message || `读取失败（HTTP ${response.status}）`,
      })
    }

    return parseNote(payload)
  } catch (cause) {
    if (controller.signal.aborted) {
      throw new AppError({ kind: 'aborted', message: '已停止读取' })
    }
    if (cause instanceof AppError) throw cause
    throw new AppError({ kind: 'network', message: `读取小红书失败：${messageOf(cause)}` })
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}
