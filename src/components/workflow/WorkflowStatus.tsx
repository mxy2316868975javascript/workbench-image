import { Ban, Check, Circle, Loader2, type LucideIcon, Minus, Play, TriangleAlert, UserRound, X } from 'lucide-react'
import { cn } from '@/lib/cn'

/**
 * 工作流状态的唯一视觉出口：颜色、图标、是否旋转都在这里定义。
 * 三套画布和三个检查器都从这里取，避免“橙=可运行还是选中”这类歧义。
 */
export type WorkflowStatusKey =
  | 'idle'
  | 'pending'
  | 'ready'
  | 'waiting_human'
  | 'running'
  | 'success'
  | 'warning'
  | 'error'
  | 'skipped'
  | 'canceled'

export type WorkflowTone = 'neutral' | 'accent' | 'info' | 'success' | 'warn' | 'danger'

export interface WorkflowStatusVisual {
  tone: WorkflowTone
  icon: LucideIcon
  spin: boolean
}

const VISUALS: Record<WorkflowStatusKey, WorkflowStatusVisual> = {
  idle: { tone: 'neutral', icon: Circle, spin: false },
  pending: { tone: 'neutral', icon: Circle, spin: false },
  ready: { tone: 'accent', icon: Play, spin: false },
  waiting_human: { tone: 'warn', icon: UserRound, spin: false },
  running: { tone: 'info', icon: Loader2, spin: true },
  success: { tone: 'success', icon: Check, spin: false },
  warning: { tone: 'warn', icon: TriangleAlert, spin: false },
  error: { tone: 'danger', icon: X, spin: false },
  skipped: { tone: 'neutral', icon: Minus, spin: false },
  canceled: { tone: 'neutral', icon: Ban, spin: false },
}

export function workflowStatusVisual(status: WorkflowStatusKey): WorkflowStatusVisual {
  return VISUALS[status]
}

/** 状态 chip：浅色底 + 同色边框 + 图标，颜色不再是唯一线索。 */
export const WORKFLOW_TONE_CHIP: Record<WorkflowTone, string> = {
  neutral: 'border-line bg-subtle/55 text-ink-2',
  accent: 'border-accent/30 bg-accent-soft text-accent',
  info: 'border-info/30 bg-info-soft text-info',
  success: 'border-success/30 bg-success-soft text-success',
  warn: 'border-warn/30 bg-warn-soft text-warn',
  danger: 'border-danger/30 bg-danger-soft text-danger',
}

/** 检查器头部和节点卡的图标底：同一状态同一底色。 */
export const WORKFLOW_TONE_SURFACE: Record<WorkflowTone, string> = {
  neutral: 'border-line bg-subtle text-ink-2',
  accent: 'border-accent/25 bg-accent-soft text-accent',
  info: 'border-info/25 bg-info-soft text-info',
  success: 'border-success/25 bg-success-soft text-success',
  warn: 'border-warn/25 bg-warn-soft text-warn',
  danger: 'border-danger/25 bg-danger-soft text-danger',
}

/** 子步骤时间线的节点圆点。 */
export const WORKFLOW_TONE_MARKER: Record<WorkflowTone, string> = {
  neutral: 'border-line bg-panel text-ink-3',
  accent: 'border-accent/35 bg-accent-soft text-accent',
  info: 'border-info/40 bg-info-soft text-info',
  success: 'border-success/35 bg-success-soft text-success',
  warn: 'border-warn/40 bg-warn-soft text-warn',
  danger: 'border-danger/40 bg-danger-soft text-danger',
}

export const WORKFLOW_TONE_FILL: Record<WorkflowTone, string> = {
  neutral: 'bg-ink-3',
  accent: 'bg-accent',
  info: 'bg-info',
  success: 'bg-success',
  warn: 'bg-warn',
  danger: 'bg-danger',
}

export function WorkflowStatusChip({
  status,
  label,
  size = 'sm',
  className,
}: {
  status: WorkflowStatusKey
  label: string
  size?: 'sm' | 'md'
  className?: string
}) {
  const visual = workflowStatusVisual(status)
  const Icon = visual.icon

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md border font-medium leading-none',
        size === 'md' ? 'h-6 px-2 text-[11px]' : 'h-5 px-1.5 text-[10px]',
        WORKFLOW_TONE_CHIP[visual.tone],
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3', visual.spin && 'animate-spin')}
        strokeWidth={2.1}
      />
      {label}
    </span>
  )
}
