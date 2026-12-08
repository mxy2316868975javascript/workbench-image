/**
 * 图文工作流的通用节点卡：只读展示，不绑定 LabNodeId 或任何具体工作流。
 * 节点 id 全部是 string，便于后续换成任意 WorkflowDefinition。
 */

import type { Node, NodeProps } from '@xyflow/react'
import { memo } from 'react'
import { type NodePortSpec, WorkflowNodeCard } from '@/components/workflow/WorkflowNodeCard'
import type { WorkflowNodeStatus, WorkflowNodeType } from '@/lib/content/types'
import { CONTENT_NODE_ICONS } from './nodeIcons'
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

function ContentWorkflowNodeComponent({ data, selected }: NodeProps<ContentFlowNode>) {
  const meta = CONTENT_NODE_STATUS_META[data.status]
  const targetHandles: NodePortSpec[] = data.targetHandles.map((handle) => ({ id: handle.id, side: handle.side }))
  const sourceHandles: NodePortSpec[] = data.sourceHandles.map((handle) => ({ id: handle.id, side: handle.side }))

  return (
    <WorkflowNodeCard
      nodeId={data.nodeId}
      index={data.index}
      title={data.title}
      icon={CONTENT_NODE_ICONS[data.nodeType]}
      status={data.status}
      statusLabel={meta.label}
      summary={data.summary || data.description}
      error={data.error}
      selected={selected}
      hint={data.description}
      footerLeft={CONTENT_NODE_TYPE_LABEL[data.nodeType]}
      indeterminate={data.status === 'running'}
      targetHandles={targetHandles}
      sourceHandles={sourceHandles}
      className="w-[268px]"
    />
  )
}

export const ContentWorkflowNode = memo(ContentWorkflowNodeComponent)
