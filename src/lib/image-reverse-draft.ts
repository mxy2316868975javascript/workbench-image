/**
 * 独立「图片反推」草稿的恢复校验：损坏 Blob、非法状态、刷新中断都在这里兜底。
 * 与组图项目分开，使用独立的 IndexedDB KV，不触碰 reverse-project。
 */
import { uid } from './image-utils'
import { sanitizeAnalysis } from './reverse-analysis'
import { isBlob } from './reverse-project'
import type { ImageReverseDraft, ImageReverseItem, ImageReverseStatus } from './types'

export const MAX_IMAGE_REVERSE_ITEMS = 10

const STATUSES: ImageReverseStatus[] = ['uploaded', 'reversing', 'ready', 'failed']

function pickStatus(value: unknown): ImageReverseStatus | undefined {
  return typeof value === 'string' && (STATUSES as string[]).includes(value)
    ? (value as ImageReverseStatus)
    : undefined
}

export function sanitizeImageReverseDraft(raw: unknown): ImageReverseDraft | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.items)) return undefined

  const items: ImageReverseItem[] = []
  for (const entry of obj.items) {
    if (items.length >= MAX_IMAGE_REVERSE_ITEMS) break
    if (!entry || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    if (!isBlob(item.sourceBlob)) continue
    const interrupted = item.status === 'reversing'
    const status = interrupted ? 'failed' : pickStatus(item.status) ?? 'uploaded'
    const sourceThumb = isBlob(item.sourceThumb) ? item.sourceThumb : item.sourceBlob
    items.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id : uid('ir_'),
      sourceBlob: item.sourceBlob,
      sourceThumb,
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      analysis: sanitizeAnalysis(item.analysis),
      status,
      error: interrupted
        ? '上次反推被中断，可重试'
        : typeof item.error === 'string'
          ? item.error
          : undefined,
      warning: typeof item.warning === 'string' ? item.warning : undefined,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    })
  }

  if (items.length === 0) return undefined
  return {
    version: 1,
    items,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  }
}
