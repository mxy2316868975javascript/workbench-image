/**
 * 图文工作流的通用节点卡：只读展示，不绑定 LabNodeId 或任何具体工作流。
 * 节点 id 全部是 string，便于后续换成任意 WorkflowDefinition。
 */

import { Handle, type Node, type NodeProps, Position } from '@xyflow/react'
import {
  CheckCircle2,
  Compass,
  FileText,
  Image as ImageIcon,
  type LucideIcon,
  Play,
  RefreshCw,
  Settings2,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { memo } from 'react'
import { Badge } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { WorkflowNodeStatus, WorkflowNodeType } from '@/lib/content/types'
import { CONTENT_NODE_STATUS_META, CONTENT_NODE_TYPE_LABEL } from './status'

export type ContentHandleSide = 'top' | 'right' | 'bottom' | 'left'

export interface ContentHandleSpec {
  id: string | null
  side: ContentHandleSide
}

export interface ContentWorkflowNodeData extends Record<string, unknown> {
  nodeId: string
  index: number
  nodeType: WorkflowNodeType
  title: string
  description: string
  status: WorkflowNodeStatus
  summary: string
  error: string | null
  targetHandles: ContentHandleSpec[]
  sourceHandles: ContentHandleSpec[]
}

export type ContentFlowNode = Node<ContentWorkflowNodeData, 'content'>

const NODE_ICONS: Record<WorkflowNodeType, LucideIcon> = {
  start: Play,
  end: CheckCircle2,
  llm: Sparkles,
  image: ImageIcon,
  human: UserRound,
  tool: Settings2,
  condition: Compass,
  iteration: RefreshCw,
  code: FileText,
}

const HANDLE_POSITION: Record<ContentHandleSide, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
}

function ContentHandle({ spec, kind }: { spec: ContentHandleSpec; kind: 'target' | 'source' }) {
  return (
    <Handle
      id={spec.id ?? undefined}
      type={kind}
      position={HANDLE_POSITION[spec.side]}
      isConnectable={false}
      className="content-handle"
    />
  )
}

function ContentWorkflowNodeComponent({ data, selected }: NodeProps<ContentFlowNode>) {
  const meta = CONTENT_NODE_STATUS_META[data.status]
  const Icon = NODE_ICONS[data.nodeType]
  const running = data.status === 'running'

  return (
    <div
      data-node-id={data.nodeId}
      title={data.description}
      className={cn(
        'relative w-[268px] rounded-2xl border bg-panel px-3.5 py-3 text-left transition-colors',
        meta.border,
        selected && 'border-accent ring-2 ring-accent/35',
      )}
    >
      {data.targetHandles.map((handle) => (
        <ContentHandle key={`target-${handle.id ?? 'default'}-${handle.side}`} spec={handle} kind="target" />
      ))}
      {data.sourceHandles.map((handle) => (
        <ContentHandle key={`source-${handle.id ?? 'default'}-${handle.side}`} spec={handle} kind="source" />
      ))}

      <div className="flex items-start gap-2.5">
        <span
          className={cn(
            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle',
            data.status === 'running'
              ? 'text-accent'
              : data.status === 'error'
                ? 'text-danger'
                : data.status === 'success'
                  ? 'text-success'
                  : 'text-ink-3',
          )}
        >
          <Icon className="h-4 w-4" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="font-mono text-[11px] tabular-nums text-ink-3">
                {String(data.index).padStart(2, '0')}
              </span>
              <h3 className="truncate text-[15px] font-semibold leading-5 text-ink">{data.title}</h3>
            </div>
            <Badge tone={meta.tone} className="shrink-0">
              <span className={cn('mr-1 h-1.5 w-1.5 rounded-full', meta.dot)} />
              {meta.label}
            </Badge>
          </div>
          <p className="mt-0.5 text-[10px] text-ink-3">{CONTENT_NODE_TYPE_LABEL[data.nodeType]}</p>
        </div>
      </div>

      <p className="mt-2 line-clamp-2 min-h-9 text-[12px] leading-[18px] text-ink-2">{data.description}</p>

      {data.summary ? (
        <p className="mt-1.5 line-clamp-2 rounded-lg border-l-2 border-line bg-subtle/50 px-2 py-1 text-[11px] leading-4 text-ink-2">
          {data.summary}
        </p>
      ) : null}

      {running ? (
        <div className="mt-2" aria-hidden="true">
          <span className="block h-1 w-full overflow-hidden rounded-full bg-subtle">
            <span className="block h-full w-1/3 animate-pulse rounded-full bg-accent" />
          </span>
        </div>
      ) : null}

      {data.error ? (
        <p className="mt-1.5 line-clamp-3 rounded-lg border border-danger/30 bg-danger-soft px-2 py-1 text-[11px] leading-4 text-danger">
          {data.error}
        </p>
      ) : null}
    </div>
  )
}

export const ContentWorkflowNode = memo(ContentWorkflowNodeComponent)
