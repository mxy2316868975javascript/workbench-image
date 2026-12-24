import { Handle, Position } from '@xyflow/react'
import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { WORKFLOW_STAGE_LABEL, type WorkflowStage } from './WorkflowStage'
import { WorkflowStatusChip } from './WorkflowStatus'
import './workflow-stage.css'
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
  stage: WorkflowStage
  status: WorkflowNodeVisualStatus
  statusLabel: string
  summary: string
  error?: string | null
  selected?: boolean
  hint?: string
  footerLeft?: string | null
  footerRight?: ReactNode
  footerAction?: ReactNode
  progress?: { done: number; total: number } | null
  targetHandles?: NodePortSpec[]
  sourceHandles?: NodePortSpec[]
  onActivate?: () => void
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
 * 阶段色负责身份（图标、左轨、阶段名），状态色负责进度（chip、进度条、异常描边）。
 */
export function WorkflowNodeCard({
  nodeId,
  index,
  title,
  icon: Icon,
  stage,
  status,
  statusLabel,
  summary,
  error,
  selected = false,
  hint,
  footerLeft,
  footerRight,
  footerAction,
  progress,
  targetHandles,
  sourceHandles,
  onActivate,
  className,
  style,
}: WorkflowNodeCardProps) {
  const percent =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null

  return (
    // biome-ignore lint/a11y/useSemanticElements: 节点卡需要承载块级内容，作为 React Flow 节点容器保留 button 语义
    <div
      data-node-id={nodeId}
      data-stage={stage}
      data-status={status}
      data-selected={selected ? 'true' : undefined}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Step ${index} ${title} ${statusLabel}`}
      className={cn('wf-node', className)}
      style={style}
      title={error ?? hint}
      onClick={(event) => {
        event.stopPropagation()
        onActivate?.()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onActivate?.()
      }}
    >
      <Ports specs={targetHandles} kind="target" />
      <Ports specs={sourceHandles} kind="source" />

      <div className="flex items-start gap-2.5">
        <span className="wf-node__icon">
          <Icon className="h-4 w-4" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14px] font-semibold leading-5 text-ink">{title}</h3>
          <p className="mt-px flex items-center gap-1.5 font-mono text-[9.5px] leading-3 tracking-[0.16em] text-ink-3">
            <span className="wf-node__stage font-sans text-[10px] font-medium normal-case tracking-[0.02em]">
              {WORKFLOW_STAGE_LABEL[stage]}
            </span>
            <span aria-hidden="true" className="h-2 w-px shrink-0 bg-line" />
            <span className="uppercase">Step {String(index).padStart(2, '0')}</span>
          </p>
        </div>
        <WorkflowStatusChip status={status} label={statusLabel} />
      </div>

      <p className={cn('wf-node__summary', (error || status === 'error') && 'is-error')}>{error ?? summary}</p>

      <div className="wf-node__meta">
        <span className="min-w-0 flex-1 truncate">{footerLeft}</span>
        {footerRight != null ? <span className="shrink-0 font-mono tabular-nums">{footerRight}</span> : null}
        {footerAction ? <div className="wf-node__action">{footerAction}</div> : null}
      </div>

      {percent !== null ? (
        <span className="wf-node__progress" aria-hidden="true">
          <span className="wf-node__progress-fill" style={{ width: `${percent}%` }} />
        </span>
      ) : null}
    </div>
  )
}
