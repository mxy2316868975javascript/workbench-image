import type { Badge } from '../ui'
import type { OperationKind, OperationStatus, OperationWorkspace } from '../../lib/operation-log'
import { logTime } from '../../lib/image-utils'

type Tone = Parameters<typeof Badge>[0]['tone']

export const WORKSPACE_LABELS: Record<OperationWorkspace, string> = {
  image: '生图',
  manga: '正文配图',
  reverse: '反推重绘',
  'image-reverse': '图片反推',
  ip: 'IP 库',
  garment: '服装拆解',
  settings: '设置',
  system: '系统',
}

export const KIND_LABELS: Record<OperationKind, string> = {
  'image.generate': '文生图',
  'image.edit': '图生图',
  'vision.single': '单图反推',
  'vision.group': '整组反推',
  'text.article': '文章生成',
  'text.visuals': '画面方案',
  'text.script': '剧本创作',
  'text.storyboard': '分镜切分',
  'text.plan': '配图策略',
  'text.composition': '画面构图',
  'text.comic': '条漫分镜',
  'vision.qa': '配图质检',
  'vision.garment': '服装拆解',
  'text.garment': '仿制方案',
  'text.chat': '文本请求',
  'probe.models': '端点探测',
}

export const STATUS_LABELS: Record<OperationStatus, string> = {
  queued: '排队中',
  running: '进行中',
  success: '成功',
  error: '失败',
  cancelled: '已取消',
  interrupted: '已中断',
}

export const STATUS_TONES: Record<OperationStatus, Tone> = {
  queued: 'muted',
  running: 'accent',
  success: 'success',
  error: 'danger',
  cancelled: 'muted',
  interrupted: 'warn',
}

export const LEVEL_LABELS = {
  debug: '调试',
  info: '信息',
  success: '成功',
  warn: '警告',
  error: '错误',
} as const

export function formatDuration(ms: number | undefined): string | undefined {
  if (ms === undefined || !Number.isFinite(ms)) return undefined
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes}m${seconds}s`
}

export function formatTime(t: number): string {
  return logTime(t)
}

export function formatTokens(usage: { total_tokens?: number } | undefined): string | undefined {
  if (!usage || typeof usage.total_tokens !== 'number') return undefined
  return `${usage.total_tokens} tokens`
}

export function shortId(id: string): string {
  return id.length > 10 ? id.slice(-8) : id
}
