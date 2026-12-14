import type { Node, NodeProps } from '@xyflow/react'
import {
  type NodePortSpec,
  WorkflowNodeCard,
  type WorkflowNodeVisualStatus,
} from '@/components/workflow/WorkflowNodeCard'
import type { WorkflowStatusKey } from '@/components/workflow/WorkflowStatus'
import { LINK_STATUS_LABEL, type LinkNodeView } from './model'

export interface LinkNodeData extends Record<string, unknown> {
  node: LinkNodeView
}

export type LinkFlowNode = Node<LinkNodeData, 'link'>

function visualStatus(status: WorkflowStatusKey): WorkflowNodeVisualStatus {
  if (status === 'pending') return 'idle'
  // 取消不是警告：沿用 skipped 的中性虚线，避免和真正的异常抢注意力
  if (status === 'canceled') return 'skipped'
  return status
}

export function LinkWorkflowNode({ data, selected }: NodeProps<LinkFlowNode>) {
  const { node } = data
  const runningSubstep = node.substeps.find((substep) => substep.status === 'running')
  const { target, source } = node.definition.handles
  const targetHandles: NodePortSpec[] = target ? [{ id: target, side: target }] : []
  const sourceHandles: NodePortSpec[] = source ? [{ id: source, side: source }] : []

  return (
    <WorkflowNodeCard
      nodeId={node.id}
      index={node.definition.index}
      title={node.definition.title}
      icon={node.definition.icon}
      stage={node.definition.stage}
      status={visualStatus(node.status)}
      statusLabel={LINK_STATUS_LABEL[node.status]}
      summary={node.summary}
      error={node.error}
      selected={selected}
      hint={node.definition.hint}
      footerLeft={runningSubstep?.label ?? node.definition.hint}
      footerRight={runningSubstep && node.progress ? `${node.progress.done}/${node.progress.total}` : null}
      progress={node.progress}
      targetHandles={targetHandles}
      sourceHandles={sourceHandles}
      className="w-[288px]"
    />
  )
}
