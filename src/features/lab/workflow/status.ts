import type { BadgeTone } from '@/components/ui'
import type { LabNodeStatus } from './model'

export const LAB_STATUS_META: Record<LabNodeStatus, { label: string; tone: BadgeTone; border: string; dot: string }> = {
  idle: { label: '未开始', tone: 'muted', border: 'border-line', dot: 'bg-ink-3' },
  ready: { label: '待确认', tone: 'accent', border: 'border-accent/45', dot: 'bg-accent' },
  running: { label: '进行中', tone: 'accent', border: 'border-accent', dot: 'bg-accent animate-pulse' },
  success: { label: '已完成', tone: 'success', border: 'border-success/45', dot: 'bg-success' },
  warning: { label: '有警告', tone: 'warn', border: 'border-warn/50', dot: 'bg-warn' },
  error: { label: '失败', tone: 'danger', border: 'border-danger/55', dot: 'bg-danger' },
  skipped: { label: '已跳过', tone: 'muted', border: 'border-dashed border-line', dot: 'bg-ink-3' },
}
