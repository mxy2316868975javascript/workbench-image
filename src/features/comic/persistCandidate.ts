/** 把生成结果落成本地 comicImages Blob；data URL 和临时 URL 都要支持，失败返回可展示的原因。 */

import { putComicImage } from '../../lib/db/comicImages.ts'
import { isQuotaExceeded } from '../../lib/db/storage.ts'
import type { ComicImageKind, ComicImageRecord } from '../../lib/db/types.ts'
import { messageOf } from '../../lib/errors.ts'
import { dataUrlToBlob } from '../../lib/image-data.ts'

const REMOTE_TIMEOUT_MS = 15_000
const QUOTA_MESSAGE = '本机存储空间不足，图片未保存；请清理空间或导出项目备份后重试。'

export type PersistComicImageFailureCode = 'quota' | 'download' | 'write' | 'invalid'

export type PersistComicImageResult =
  | { ok: true; record: ComicImageRecord }
  | { ok: false; code: PersistComicImageFailureCode; message: string }

export interface PersistComicImageInput {
  projectId: string
  pageId?: string | null
  slot?: 0 | 1 | null
  kind: ComicImageKind
  /** data:image/... 或 http(s) 图片地址。 */
  source: string
  prompt?: string
  negativePrompt?: string
  seed?: number | null
  score?: number | null
}

interface PersistComicImageDeps {
  write?: (record: ComicImageRecord) => Promise<void>
  download?: (source: string) => Promise<Blob>
}

function sourceKind(source: string): 'data' | 'remote' | 'invalid' {
  const value = source.trim()
  if (value.startsWith('data:image/')) return 'data'
  if (/^https?:\/\//i.test(value)) return 'remote'
  return 'invalid'
}

function mimeFromUrl(source: string): string {
  const path = source.split('?')[0]?.toLowerCase() ?? ''
  if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg'
  if (path.endsWith('.webp')) return 'image/webp'
  if (path.endsWith('.gif')) return 'image/gif'
  return 'image/png'
}

async function downloadImage(source: string): Promise<Blob> {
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

async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap !== 'function') return { width: 0, height: 0 }
  const bitmap = await createImageBitmap(blob)
  try {
    return { width: bitmap.width, height: bitmap.height }
  } finally {
    bitmap.close()
  }
}

async function resolveBlob(
  source: string,
  download: (source: string) => Promise<Blob>,
): Promise<{ ok: true; blob: Blob } | { ok: false; code: 'download' | 'invalid'; message: string }> {
  const value = source.trim()
  const kind = sourceKind(value)
  if (kind === 'invalid') {
    return { ok: false, code: 'invalid', message: '图片来源不是 data URL 或 http(s) 地址，无法保存。' }
  }
  if (kind === 'data') {
    try {
      return { ok: true, blob: dataUrlToBlob(value) }
    } catch (error) {
      return { ok: false, code: 'invalid', message: `图片 data URL 解析失败：${messageOf(error)}` }
    }
  }
  try {
    return { ok: true, blob: await download(value) }
  } catch (error) {
    const reason = error instanceof Error && error.name === 'AbortError' ? '下载超时' : messageOf(error)
    return {
      ok: false,
      code: 'download',
      message: `图片地址无法下载到本机（${reason}）；请让图片中转返回 b64_json。`,
    }
  }
}

export async function persistComicImage(
  input: PersistComicImageInput,
  deps: PersistComicImageDeps = {},
): Promise<PersistComicImageResult> {
  const download = deps.download ?? downloadImage
  const write = deps.write ?? putComicImage
  const resolved = await resolveBlob(input.source, download)
  if (!resolved.ok) return { ok: false, code: resolved.code, message: resolved.message }

  const blob = resolved.blob
  const mime = blob.type.startsWith('image/') ? blob.type : mimeFromUrl(input.source)
  try {
    let width = 0
    let height = 0
    try {
      const size = await imageSize(blob)
      width = size.width
      height = size.height
    } catch {
      // 尺寸读不到不影响落库，后续仍可按 Blob 展示。
    }
    const record: ComicImageRecord = {
      id: crypto.randomUUID(),
      projectId: input.projectId,
      pageId: input.pageId ?? null,
      slot: input.slot ?? null,
      kind: input.kind,
      blob,
      mime,
      width,
      height,
      createdAt: Date.now(),
      prompt: input.prompt,
      negativePrompt: input.negativePrompt,
      seed: input.seed ?? null,
      score: input.score ?? null,
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await write(record)
        return { ok: true, record }
      } catch (error) {
        if (isQuotaExceeded(error)) {
          return { ok: false, code: 'quota', message: QUOTA_MESSAGE }
        }
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 150))
          continue
        }
        return {
          ok: false,
          code: 'write',
          message: `写入本机图片库失败：${messageOf(error)}`,
        }
      }
    }
    return { ok: false, code: 'write', message: '写入本机图片库失败' }
  } catch (error) {
    if (isQuotaExceeded(error)) return { ok: false, code: 'quota', message: QUOTA_MESSAGE }
    return { ok: false, code: 'write', message: `处理图片失败：${messageOf(error)}` }
  }
}
