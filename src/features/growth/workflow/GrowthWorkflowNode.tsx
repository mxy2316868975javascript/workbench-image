import type { NodeProps } from '@xyflow/react'
import { memo } from 'react'
import {
  type NodePortSpec,
  WorkflowNodeCard,
  type WorkflowNodeVisualStatus,
} from '@/components/workflow/WorkflowNodeCard'
import type { WorkflowStatusKey } from '@/components/workflow/WorkflowStatus'
import type { GrowthFlowNode } from './canvasGraph'
import { GROWTH_STATUS_LABEL } from './model'

function visualStatus(status: WorkflowStatusKey): WorkflowNodeVisualStatus {
  if (status === 'pending') return 'idle'
  if (status === 'canceled') return 'skipped'
  return status
}

export const GrowthWorkflowNode = memo(function GrowthWorkflowNode({ data, selected }: NodeProps<GrowthFlowNode>) {
  const { node } = data
  const runningSubstep = node.runningSubstep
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
      statusLabel={GROWTH_STATUS_LABEL[node.status]}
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
})
