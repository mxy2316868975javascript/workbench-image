import type { Node, NodeProps } from '@xyflow/react'
import { type NodePortSpec, WorkflowNodeCard } from '@/components/workflow/WorkflowNodeCard'
import type { ComicNodeView } from './model'
import { COMIC_STATUS_META } from './model'

export interface ComicNodeData extends Record<string, unknown> {
  node: ComicNodeView
}

export type ComicFlowNode = Node<ComicNodeData, 'comic'>

export function ComicWorkflowNode({ data, selected }: NodeProps<ComicFlowNode>) {
  const { node } = data
  const meta = COMIC_STATUS_META[node.status]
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
      status={node.status}
      statusLabel={meta.label}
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
