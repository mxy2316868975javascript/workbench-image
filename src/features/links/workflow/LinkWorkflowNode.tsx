import type { NodeProps } from '@xyflow/react'
import { createContext, memo, useContext } from 'react'
import { Button } from '@/components/ui'
import {
  type NodePortSpec,
  WorkflowNodeCard,
  type WorkflowNodeVisualStatus,
} from '@/components/workflow/WorkflowNodeCard'
import type { WorkflowStatusKey } from '@/components/workflow/WorkflowStatus'
import type { LinkFlowNode } from './canvasGraph'
import { LINK_STATUS_LABEL, type LinkNodeId } from './model'

export interface LinkNodeActionContextValue {
  onConfirmSample: () => void
  busy: boolean
}

export const LinkNodeSelectContext = createContext<(id: LinkNodeId) => void>(() => {})
export const LinkNodeActionContext = createContext<LinkNodeActionContextValue>({
  onConfirmSample: () => {},
  busy: false,
})

function visualStatus(status: WorkflowStatusKey): WorkflowNodeVisualStatus {
  if (status === 'pending') return 'idle'
  // 取消不是警告：沿用 skipped 的中性虚线，避免和真正的异常抢注意力
  if (status === 'canceled') return 'skipped'
  return status
}

export const LinkWorkflowNode = memo(function LinkWorkflowNode({ data, selected }: NodeProps<LinkFlowNode>) {
  const { node } = data
  const onSelect = useContext(LinkNodeSelectContext)
  const { onConfirmSample, busy } = useContext(LinkNodeActionContext)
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
      statusLabel={LINK_STATUS_LABEL[node.status]}
      summary={node.summary}
      error={node.error}
      selected={selected}
      hint={node.definition.hint}
      footerLeft={runningSubstep?.label ?? node.definition.hint}
      footerRight={runningSubstep && node.progress ? `${node.progress.done}/${node.progress.total}` : null}
      footerAction={
        node.sampleConfirmable && !busy ? (
          <Button
            size="sm"
            variant="primary"
            className="group h-8 min-w-11 gap-0 bg-transparent px-0 shadow-none hover:bg-transparent"
            title="确认样图后自动继续批量生成"
            onClick={(event) => {
              event.stopPropagation()
              onConfirmSample()
            }}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <span className="inline-flex h-6 items-center justify-center rounded-md bg-accent px-2 text-[11px] font-semibold leading-none text-on-accent transition-colors group-hover:bg-accent-strong">
              继续
            </span>
          </Button>
        ) : null
      }
      progress={node.progress}
      targetHandles={targetHandles}
      sourceHandles={sourceHandles}
      onActivate={() => onSelect(node.id)}
      className="w-[238px]"
    />
  )
})
