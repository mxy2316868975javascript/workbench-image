/**
 * 图文工作流只读图的视觉映射：状态文案、Badge tone、边框和边颜色。
 * 只依赖类型，保持纯函数，方便 node --test 直接验证。
 */

import type { BadgeTone } from '@/components/ui'
import type { WorkflowNodeStatus, WorkflowNodeType, WorkflowRun } from '@/lib/content/types'

export interface WorkflowStatusMeta {
  label: string
  tone: BadgeTone
  border: string
  dot: string
}

export const CONTENT_NODE_STATUS_META: Record<WorkflowNodeStatus, WorkflowStatusMeta> = {
  idle: { label: '未开始', tone: 'muted', border: 'border-line', dot: 'bg-ink-3' },
  running: { label: '进行中', tone: 'accent', border: 'border-accent/70', dot: 'animate-pulse bg-accent' },
  waiting_human: { label: '待确认', tone: 'warn', border: 'border-warn/55', dot: 'bg-warn' },
  success: { label: '已完成', tone: 'success', border: 'border-success/45', dot: 'bg-success' },
  warning: { label: '有警告', tone: 'warn', border: 'border-warn/55', dot: 'bg-warn' },
  error: { label: '失败', tone: 'danger', border: 'border-danger/60', dot: 'bg-danger' },
  skipped: { label: '已跳过', tone: 'muted', border: 'border-dashed border-line', dot: 'bg-ink-3' },
}

export const CONTENT_RUN_STATUS_META: Record<WorkflowRun['status'], { label: string; tone: BadgeTone; dot: string }> = {
  idle: { label: '未运行', tone: 'muted', dot: 'bg-ink-3' },
  running: { label: '运行中', tone: 'accent', dot: 'animate-pulse bg-accent' },
  waiting_human: { label: '待确认', tone: 'warn', dot: 'bg-warn' },
  success: { label: '已完成', tone: 'success', dot: 'bg-success' },
  error: { label: '运行失败', tone: 'danger', dot: 'bg-danger' },
  canceled: { label: '已取消', tone: 'muted', dot: 'bg-ink-3' },
}

export const CONTENT_NODE_TYPE_LABEL: Record<WorkflowNodeType, string> = {
  start: '开始',
  end: '完成',
  llm: '模型',
  image: '画面',
  human: '人工',
  tool: '工具',
  condition: '条件',
  iteration: '迭代',
  code: '代码',
}

/** MiniMap 只能吃颜色值，用语义 token 而不是 Tailwind class。 */
export const CONTENT_NODE_MINI_COLOR: Record<WorkflowNodeStatus, string> = {
  idle: 'var(--text-3)',
  running: 'var(--accent)',
  waiting_human: 'var(--warn)',
  success: 'var(--success)',
  warning: 'var(--warn)',
  error: 'var(--danger)',
  skipped: 'var(--text-3)',
}

export interface WorkflowEdgeVisual {
  stroke: string
  width: number
  animated: boolean
}

const PROGRESSED_STATUSES: ReadonlySet<WorkflowNodeStatus> = new Set<WorkflowNodeStatus>([
  'success',
  'warning',
  'skipped',
])

/**
 * 边主要跟随下游节点状态：进入 running 节点的边流动，进入失败节点的边标红。
 * 上游已完成且下游也已完成时，整段路径标绿，便于快速扫出已走过的链路。
 */
export function edgeVisual(source: WorkflowNodeStatus, target: WorkflowNodeStatus): WorkflowEdgeVisual {
  if (target === 'running') return { stroke: 'var(--accent)', width: 1.8, animated: true }
  if (target === 'error') return { stroke: 'var(--danger)', width: 1.8, animated: false }
  if (target === 'waiting_human') return { stroke: 'var(--warn)', width: 1.6, animated: false }
  if (target === 'warning') return { stroke: 'var(--warn)', width: 1.5, animated: false }
  if (PROGRESSED_STATUSES.has(source) && PROGRESSED_STATUSES.has(target)) {
    return { stroke: 'var(--success)', width: 1.5, animated: false }
  }
  return { stroke: 'var(--border)', width: 1.2, animated: false }
}

export function isRetryableStatus(status: WorkflowNodeStatus): boolean {
  return status === 'error' || status === 'warning'
}

/** 返回 12s、1m4s 这类紧凑耗时；未开始返回 null。 */
export function formatDuration(
  startedAt: number | null,
  finishedAt: number | null,
  now: number = Date.now(),
): string | null {
  if (startedAt === null) return null
  const end = finishedAt ?? now
  const seconds = Math.max(0, Math.round((end - startedAt) / 1000))
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m${seconds % 60}s`
}

/** 节点输出/配置可能是任意 JSON，转成可读文本并限制长度，避免撑爆检查器。 */
export function formatDetail(value: unknown, maxLength = 1600): string | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'string') {
    if (value.trim() === '') return null
    return value.length > maxLength ? `${value.slice(0, maxLength)}…` : value
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    const text = JSON.stringify(value, null, 2)
    if (!text) return null
    return text.length > maxLength ? `${text.slice(0, maxLength)}\n…` : text
  } catch {
    const text = String(value)
    return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
  }
}
