import { AppError, messageOf } from '../errors.ts'
import type { LinkHealth, LinkJobOptions, LinkJobResult, LinkJobSnapshot, LinkJobStatus, LinkPlatform } from './types'

const REQUEST_TIMEOUT_MS = 30_000
const POLL_INTERVAL_MS = 1_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readStatus(value: unknown): LinkJobStatus {
  return value === 'queued' ||
    value === 'running' ||
    value === 'need_login' ||
    value === 'done' ||
    value === 'error' ||
    value === 'canceled'
    ? value
    : 'error'
}

function readPlatform(value: unknown): LinkPlatform {
  if (value === 'xhs' || value === 'douyin') return value
  throw new AppError({ kind: 'validation', message: '抓取服务返回了未知平台' })
}

async function requestJson<T>(path: string, init: RequestInit, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })

  try {
    const response = await fetch(path, { ...init, signal: controller.signal })
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      throw new AppError({
        kind: 'network',
        message: '本地抓取服务不可用：需要用 pnpm dev 或 pnpm preview 启动，静态部署没有这个接口',
      })
    }
    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const message = isRecord(payload) ? readString(payload.error, 400) : ''
      throw new AppError({
        kind: 'http',
        status: response.status,
        message: message || `抓取服务返回 HTTP ${response.status}`,
      })
    }
    return payload as T
  } catch (cause) {
    if (controller.signal.aborted) {
      throw new AppError({ kind: 'aborted', message: '已停止抓取' })
    }
    if (cause instanceof AppError) throw cause
    throw new AppError({ kind: 'network', message: `连接抓取服务失败：${messageOf(cause)}` })
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}

function parseSnapshot(payload: unknown): LinkJobSnapshot {
  if (!isRecord(payload)) {
    throw new AppError({ kind: 'validation', message: '抓取服务返回了无法识别的数据' })
  }
  const id = readString(payload.id, 80)
  if (!id) throw new AppError({ kind: 'validation', message: '抓取任务缺少 id' })

  const result: LinkJobResult | null = isRecord(payload.result) ? (payload.result as unknown as LinkJobResult) : null

  return {
    id,
    platform: readPlatform(payload.platform),
    url: readString(payload.url, 800),
    status: readStatus(payload.status),
    phase: readString(payload.phase, 40),
    progress: isRecord(payload.progress)
      ? {
          done: Math.max(0, Number(payload.progress.done) || 0),
          total: Math.max(0, Number(payload.progress.total) || 0),
        }
      : null,
    message: readString(payload.message, 400),
    warnings: Array.isArray(payload.warnings)
      ? payload.warnings.filter((item): item is string => typeof item === 'string').slice(0, 20)
      : [],
    error: typeof payload.error === 'string' ? payload.error.slice(0, 600) : null,
    result,
    createdAt: Number(payload.createdAt) || 0,
    updatedAt: Number(payload.updatedAt) || 0,
  }
}

export interface CreateLinkJobResult {
  jobId: string
  status: LinkJobStatus
  reused: boolean
}

export async function createLinkJob(
  url: string,
  options?: LinkJobOptions,
  signal?: AbortSignal,
): Promise<CreateLinkJobResult> {
  const payload = await requestJson<unknown>(
    '/api/link/jobs',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url, options }),
    },
    signal,
  )
  if (!isRecord(payload) || typeof payload.jobId !== 'string' || !payload.jobId) {
    throw new AppError({ kind: 'validation', message: '抓取服务没有返回任务 id' })
  }
  return {
    jobId: payload.jobId,
    status: readStatus(payload.status),
    reused: payload.reused === true,
  }
}

export async function getLinkJob(jobId: string, signal?: AbortSignal): Promise<LinkJobSnapshot> {
  const payload = await requestJson<unknown>(`/api/link/jobs/${encodeURIComponent(jobId)}`, { method: 'GET' }, signal)
  return parseSnapshot(payload)
}

export async function cancelLinkJob(jobId: string): Promise<void> {
  try {
    await requestJson(`/api/link/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' })
  } catch {
    /* 任务可能已经结束，取消失败不阻塞 UI */
  }
}

const IMAGE_FETCH_TIMEOUT_MS = 30_000

/** 通过本地代理下载单张配图；同源请求，避开 CORS 和防盗链。 */
export async function fetchLinkImage(url: string, signal?: AbortSignal): Promise<Blob> {
  const controller = new AbortController()
  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })
  const timer = window.setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(`/api/link/image?url=${encodeURIComponent(url)}`, { signal: controller.signal })
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null)
      const message = isRecord(payload) ? readString(payload.error, 200) : ''
      throw new AppError({
        kind: 'http',
        status: response.status,
        message: message || `配图下载失败 HTTP ${response.status}`,
      })
    }
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) {
      throw new AppError({ kind: 'validation', message: '代理返回的不是图片' })
    }
    return blob
  } catch (cause) {
    if (cause instanceof AppError) throw cause
    if (signal?.aborted) throw new AppError({ kind: 'aborted', message: '已停止下载' })
    if (controller.signal.aborted) throw new AppError({ kind: 'timeout', message: '配图下载超时' })
    throw new AppError({ kind: 'network', message: `配图下载失败：${messageOf(cause)}` })
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}

export async function checkLinkHealth(signal?: AbortSignal): Promise<LinkHealth> {
  const payload = await requestJson<unknown>('/api/link/health', { method: 'GET' }, signal)
  if (!isRecord(payload)) return { ego: false, platforms: [] }
  return {
    ego: payload.ego === true,
    platforms: Array.isArray(payload.platforms)
      ? payload.platforms.filter((item): item is LinkPlatform => item === 'xhs' || item === 'douyin')
      : [],
  }
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new AppError({ kind: 'aborted', message: '已停止抓取' }))
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** 轮询任务直到 done/error/canceled；调用方用 AbortSignal 停止。 */
export async function pollLinkJob(
  jobId: string,
  input: { onSnapshot: (snapshot: LinkJobSnapshot) => void; signal?: AbortSignal; intervalMs?: number },
): Promise<LinkJobSnapshot> {
  const interval = input.intervalMs ?? POLL_INTERVAL_MS
  for (;;) {
    if (input.signal?.aborted) throw new AppError({ kind: 'aborted', message: '已停止抓取' })
    const snapshot = await getLinkJob(jobId, input.signal)
    input.onSnapshot(snapshot)
    if (snapshot.status === 'done' || snapshot.status === 'error' || snapshot.status === 'canceled') {
      return snapshot
    }
    await delay(interval, input.signal)
  }
}
