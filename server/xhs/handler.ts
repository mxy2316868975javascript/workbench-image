import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  extractXhsNoteId,
  extractXhsShareUrl,
  isXhsNoteImageUrl,
  normalizeXhsImageUrl,
  type XhsNoteResponse,
} from '../../src/lib/xhs'
import { isLocalRelayRequest } from '../relay-guard'
import { XhsImportError, EgoNotFoundError } from './errors'
import { toNote } from './note-mapper'
import { createXhsRuntimeCache, type XhsRuntimeCache } from './cache'
import { fetchXhsImage, type FetchedImage } from './image-fetcher'
import { runEgoExtract, type EgoRunnerOptions } from './ego-runner'
import type { EgoRawResult } from './ego-script'

const MAX_SHARE_TEXT_LENGTH = 4096

export interface XhsImportOptions extends EgoRunnerOptions {
  logger?: Pick<Console, 'warn' | 'error'>
  runEgo?: (shareUrl: string) => Promise<EgoRawResult>
  fetchImage?: (url: string) => Promise<FetchedImage>
}

function sendJson(res: ServerResponse, status: number, payload: XhsNoteResponse): void {
  if (res.headersSent) {
    res.end()
    return
  }
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function publicError(err: unknown): XhsImportError {
  if (err instanceof XhsImportError) return err
  if (err instanceof EgoNotFoundError) {
    return new XhsImportError('ego_missing', '未找到 ego-browser 命令。请确认 ego lite 已安装并完成初始化，然后在终端运行 `ego-browser skill` 检查。', 503)
  }
  if (err instanceof Error && err.name === 'TimeoutError') {
    return new XhsImportError('ego_timeout', '解析超时，请稍后重试。', 504)
  }
  const detail = err instanceof Error ? err.message : String(err)
  return new XhsImportError('internal', '解析服务内部错误，请查看终端日志。', 500, detail)
}

async function handleNote(
  res: ServerResponse,
  url: URL,
  options: XhsImportOptions,
  runEgo: (shareUrl: string) => Promise<EgoRawResult>,
  cache: XhsRuntimeCache,
): Promise<void> {
  const rawText = url.searchParams.get('url') ?? ''
  if (!rawText.trim()) {
    sendJson(res, 400, { ok: false, code: 'bad_request', error: '请先粘贴小红书链接或分享文案。' })
    return
  }
  if (rawText.length > MAX_SHARE_TEXT_LENGTH) {
    sendJson(res, 400, { ok: false, code: 'bad_request', error: `分享文案过长（上限 ${MAX_SHARE_TEXT_LENGTH} 字符）。` })
    return
  }
  const shareUrl = extractXhsShareUrl(rawText)
  if (!shareUrl) {
    sendJson(res, 400, { ok: false, code: 'not_xhs_link', error: '没有识别到小红书链接，请粘贴 xhslink.cn 或 xiaohongshu.com 的分享链接。' })
    return
  }

  const cacheKey = extractXhsNoteId(shareUrl) || shareUrl
  const cached = cache.get(cacheKey)
  if (cached) {
    sendJson(res, 200, { ok: true, note: cached.note, warning: cached.warning })
    return
  }

  try {
    const raw = await cache.runSerialized(() => runEgo(shareUrl))
    const { note, warning } = toNote(raw, shareUrl)
    cache.set(cacheKey, note, warning)
    if (note.id && note.id !== cacheKey) cache.set(note.id, note, warning)
    sendJson(res, 200, { ok: true, note, warning })
  } catch (err) {
    const mapped = publicError(err)
    const logLine = `[xhs] 解析失败（${mapped.code}）：${mapped.detail ?? mapped.message}`
    if (mapped.status >= 500) options.logger?.error?.(logLine)
    else options.logger?.warn?.(logLine)
    sendJson(res, mapped.status, { ok: false, code: mapped.code, error: mapped.message })
  }
}

async function handleImage(
  res: ServerResponse,
  url: URL,
  options: XhsImportOptions,
  fetchImage: (url: string) => Promise<FetchedImage>,
): Promise<void> {
  const rawUrl = url.searchParams.get('url') ?? ''
  const normalized = normalizeXhsImageUrl(rawUrl)
  if (!normalized || !isXhsNoteImageUrl(normalized)) {
    sendJson(res, 400, { ok: false, code: 'image_not_allowed', error: '图片地址不在允许的小红书 CDN 范围内。' })
    return
  }
  try {
    const image = await fetchImage(normalized)
    res.writeHead(200, {
      'content-type': image.contentType,
      'content-length': image.body.length,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    })
    res.end(image.body)
  } catch (err) {
    const mapped = publicError(err)
    options.logger?.warn?.(`[xhs] 图片代理失败（${mapped.code}）：${mapped.detail ?? mapped.message}`)
    sendJson(res, mapped.status, { ok: false, code: mapped.code, error: mapped.message })
  }
}

export function createXhsHandler(
  options: XhsImportOptions = {},
  cache: XhsRuntimeCache = createXhsRuntimeCache(),
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const runEgo = options.runEgo ?? ((shareUrl: string) => runEgoExtract(shareUrl, options))
  const fetchImage = options.fetchImage ?? fetchXhsImage
  return async (req, res) => {
    if (!isLocalRelayRequest(req)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('xhs import only accepts local requests')
      return
    }
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, code: 'bad_request', error: '仅支持 GET 请求。' })
      return
    }
    let parsed: URL
    try {
      parsed = new URL(req.url ?? '/', 'http://localhost')
    } catch {
      sendJson(res, 400, { ok: false, code: 'bad_request', error: '请求地址无效。' })
      return
    }
    if (parsed.pathname === '/note') {
      await handleNote(res, parsed, options, runEgo, cache)
      return
    }
    if (parsed.pathname === '/image') {
      await handleImage(res, parsed, options, fetchImage)
      return
    }
    sendJson(res, 404, { ok: false, code: 'bad_request', error: '接口不存在。' })
  }
}

export { sendJson }
