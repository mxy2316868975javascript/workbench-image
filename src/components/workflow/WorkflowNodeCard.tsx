import { Handle, Position } from '@xyflow/react'
import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { WorkflowStatusChip } from './WorkflowStatus'
import './workflow-node.css'

export type WorkflowNodeVisualStatus =
  | 'idle'
  | 'ready'
  | 'waiting_human'
  | 'running'
  | 'success'
  | 'warning'
  | 'error'
  | 'skipped'

export type NodePortSide = 'top' | 'right' | 'bottom' | 'left'

export interface NodePortSpec {
  id: string | null
  side: NodePortSide
}

export interface WorkflowNodeCardProps {
  nodeId: string
  index: number
  title: string
  icon: LucideIcon
  status: WorkflowNodeVisualStatus
  statusLabel: string
  summary: string
  error?: string | null
  selected?: boolean
  hint?: string
  footerLeft?: string | null
  footerRight?: ReactNode
  progress?: { done: number; total: number } | null
  indeterminate?: boolean
  targetHandles?: NodePortSpec[]
  sourceHandles?: NodePortSpec[]
  /** 运行脉冲、完成回弹等一次性光效，绝对定位覆盖在卡片上。 */
  overlay?: ReactNode
  className?: string
  style?: CSSProperties
}

const HANDLE_POSITION: Record<NodePortSide, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
}

function Ports({ specs, kind }: { specs: NodePortSpec[] | undefined; kind: 'target' | 'source' }) {
  if (!specs?.length) return null
  return (
    <>
      {specs.map((spec) => (
        <Handle
          key={`${kind}-${spec.id ?? 'default'}-${spec.side}`}
          id={spec.id ?? undefined}
          type={kind}
          position={HANDLE_POSITION[spec.side]}
          isConnectable={false}
          className="wf-port"
        />
      ))}
    </>
  )
}

/**
 * 三套工作流共用的节点卡：固定「标题行 / 摘要 / 页脚」三段，高度不随进度或错误变化。
 * 状态只由一条语义色贯穿：图标底色、状态点、边框和底部进度条。
 */
export function WorkflowNodeCard({
  nodeId,
  index,
  title,
  icon: Icon,
  status,
  statusLabel,
  summary,
  error,
  selected = false,
  hint,
  footerLeft,
  footerRight,
  progress,
  indeterminate = false,
  targetHandles,
  sourceHandles,
  overlay,
  className,
  style,
}: WorkflowNodeCardProps) {
  const percent =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null
  const hasProgress = percent !== null || indeterminate

  return (
    <div
      data-node-id={nodeId}
      data-status={status}
      data-selected={selected ? 'true' : undefined}
      className={cn('wf-node', className)}
      style={style}
      title={hint}
    >
      <Ports specs={targetHandles} kind="target" />
      <Ports specs={sourceHandles} kind="source" />
      {overlay}

      <div className="flex items-start gap-2.5">
        <span className="wf-node__icon">
          <Icon className="h-4 w-4" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14px] font-semibold leading-5 text-ink">{title}</h3>
          <p className="mt-px font-mono text-[9.5px] uppercase leading-3 tracking-[0.16em] text-ink-3">
            Step {String(index).padStart(2, '0')}
          </p>
        </div>
        <WorkflowStatusChip status={status} label={statusLabel} />
      </div>

      <p className={cn('wf-node__summary', (error || status === 'error') && 'is-error')}>{error ?? summary}</p>

      <div className="wf-node__meta">
        <span className="truncate">{footerLeft}</span>
        <span className="shrink-0 font-mono tabular-nums">{footerRight}</span>
      </div>

      {hasProgress ? (
        <span className="wf-node__progress" aria-hidden="true">
          <span
            className={cn('wf-node__progress-fill', indeterminate && 'is-indeterminate')}
            style={indeterminate ? undefined : { width: `${percent ?? 0}%` }}
          />
        </span>
      ) : null}
    </div>
  )
}
