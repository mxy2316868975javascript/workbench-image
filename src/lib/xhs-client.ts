/**
 * 小红书导入的浏览器端请求封装。
 * 解析和图片代理都由本地 Vite dev/preview 中间件提供，静态部署没有这些接口。
 */
import { makeReverseSourceBlob } from './image-utils'
import type { XhsNote, XhsNoteResponse } from './xhs'

const IMPORTABLE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

export interface ParsedXhsNote {
  note: XhsNote
  warning?: string
}

export function xhsImageProxyUrl(raw: string): string {
  return `/api/xhs/image?url=${encodeURIComponent(raw)}`
}

export async function parseXhsNote(
  text: string,
  signal?: AbortSignal,
): Promise<ParsedXhsNote> {
  let response: Response
  try {
    response = await fetch(`/api/xhs/note?url=${encodeURIComponent(text)}`, { signal })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    throw new Error('无法连接本地解析服务，请确认 npm run dev 或 npm run preview 正在运行。')
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new Error('小红书导入需要本地 dev/preview 服务；静态部署没有解析接口。')
  }

  let payload: XhsNoteResponse
  try {
    payload = (await response.json()) as XhsNoteResponse
  } catch {
    throw new Error('解析服务返回了无法识别的结果。')
  }
  if (!payload.ok || !payload.note) {
    throw new Error(payload.error || `解析失败（HTTP ${response.status}）`)
  }
  return { note: payload.note, warning: payload.warning }
}

function extensionFor(type: string): string {
  if (type === 'image/png') return 'png'
  if (type === 'image/jpeg') return 'jpg'
  return 'webp'
}

function makeFile(blob: Blob, baseName: string): File {
  return new File([blob], `${baseName}.${extensionFor(blob.type)}`, { type: blob.type })
}

/** 通过本地代理下载一张笔记图；非 png/jpeg/webp 时用 canvas 转成 WebP */
export async function fetchXhsImageFile(
  rawUrl: string,
  baseName: string,
  signal?: AbortSignal,
): Promise<File> {
  let response: Response
  try {
    response = await fetch(xhsImageProxyUrl(rawUrl), { signal })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    throw new Error('图片下载失败：无法连接本地服务。')
  }

  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null
      throw new Error(payload?.error || `图片下载失败（HTTP ${response.status}）`)
    }
    throw new Error(`图片下载失败（HTTP ${response.status}）`)
  }

  const blob = await response.blob()
  if (!blob.size) throw new Error('图片为空。')
  if (IMPORTABLE_TYPES.has(blob.type)) return makeFile(blob, baseName)

  const converted = await makeReverseSourceBlob(blob)
  if (!IMPORTABLE_TYPES.has(converted.type)) {
    throw new Error(`图片格式不支持：${blob.type || '未知'}`)
  }
  return makeFile(converted, baseName)
}
