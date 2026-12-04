import { Handle, type Node, type NodeProps, Position } from '@xyflow/react'
import type { LucideIcon } from 'lucide-react'
import { memo } from 'react'
import { Badge } from '@/components/ui'
import { cn } from '@/lib/cn'
import { Elapsed } from './Elapsed'
import type { LabNodeId, LabNodeStatus } from './model'
import { LAB_STATUS_META } from './status'

export type LabNodeHandle = 'top' | 'left' | 'bottom' | 'right'

export interface LabNodeData extends Record<string, unknown> {
  nodeId: LabNodeId
  index: number
  title: string
  hint: string
  icon: LucideIcon
  status: LabNodeStatus
  summary: string
  substep: { label: string; done: number | null; total: number | null } | null
  startedAt: number | null
  error: string | null
  targetHandle: LabNodeHandle | null
  sourceHandle: LabNodeHandle | null
}

export type LabFlowNode = Node<LabNodeData, 'lab'>

const STATUS = LAB_STATUS_META

function handlePosition(handle: LabNodeHandle): Position {
  switch (handle) {
    case 'top':
      return Position.Top
    case 'left':
      return Position.Left
    case 'bottom':
      return Position.Bottom
    case 'right':
      return Position.Right
  }
}

function WorkflowNodeComponent({ data, selected }: NodeProps<LabFlowNode>) {
  const status = STATUS[data.status]
  const Icon = data.icon
  const total = data.substep?.total ?? null
  const done = data.substep?.done ?? null
  const percent = total && total > 0 && done !== null ? Math.min(100, Math.round((done / total) * 100)) : null

  return (
    <div
      data-node-id={data.nodeId}
      title={data.hint}
      className={cn(
        'relative w-[280px] rounded-2xl border bg-panel px-3.5 py-3 text-left transition-colors',
        status.border,
        selected && 'border-accent ring-2 ring-accent/40',
      )}
    >
      {data.targetHandle ? (
        <Handle
          id={data.targetHandle}
          type="target"
          position={handlePosition(data.targetHandle)}
          isConnectable={false}
          className="lab-handle"
        />
      ) : null}
      {data.sourceHandle ? (
        <Handle
          id={data.sourceHandle}
          type="source"
          position={handlePosition(data.sourceHandle)}
          isConnectable={false}
          className="lab-handle"
        />
      ) : null}

      <div className="flex items-start gap-2.5">
        <span
          className={cn(
            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle',
            data.status === 'running' ? 'text-accent' : data.status === 'error' ? 'text-danger' : 'text-ink-3',
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="font-mono text-[11px] text-ink-3">{String(data.index).padStart(2, '0')}</span>
              <h3 className="truncate text-[15px] font-semibold leading-5 text-ink">{data.title}</h3>
            </div>
            <Badge tone={status.tone} className="shrink-0 text-[12px]">
              <span className={cn('mr-1 h-1.5 w-1.5 rounded-full', status.dot)} />
              {status.label}
            </Badge>
          </div>
        </div>
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-10 text-[13px] leading-5 text-ink-2">{data.summary}</p>

      {data.status === 'running' && data.substep ? (
        <div className="mt-1.5 rounded-lg border border-line bg-subtle/70 px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-ink-2">
            <span className="truncate">{data.substep.label}</span>
            <span className="shrink-0 font-mono text-ink-3">
              {total && total > 0 && done !== null ? `${done}/${total}` : null}
              {total && total > 0 && done !== null ? ' · ' : null}
              <Elapsed startedAt={data.startedAt} />
            </span>
          </div>
          <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-panel">
            <span
              className={cn(
                'block h-full rounded-full bg-accent transition-[width]',
                percent === null && 'w-1/3 animate-pulse',
              )}
              style={percent === null ? undefined : { width: `${percent}%` }}
            />
          </span>
        </div>
      ) : null}

      {data.error ? (
        <p className="mt-1.5 line-clamp-2 rounded-lg border border-danger/30 bg-danger-soft px-2 py-1 text-[11px] leading-4 text-danger">
          {data.error}
        </p>
      ) : null}
    </div>
  )
}

export const WorkflowNode = memo(WorkflowNodeComponent)
