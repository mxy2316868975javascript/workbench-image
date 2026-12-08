import type { Node, NodeProps } from '@xyflow/react'
import type { LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { memo } from 'react'
import { Elapsed } from '@/components/workflow/Elapsed'
import { type NodePortSpec, WorkflowNodeCard } from '@/components/workflow/WorkflowNodeCard'
import type { LabNodeId, LabNodeStatus } from './model'
import { useNodeMotion } from './motion'
import { EASE_OUT, MOTION } from './motionModel'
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
  entranceKey: number
  entranceDelay: number
}

export type LabFlowNode = Node<LabNodeData, 'lab'>

function WorkflowNodeComponent({ data, selected }: NodeProps<LabFlowNode>) {
  const status = LAB_STATUS_META[data.status]
  const motionState = useNodeMotion(data.status)
  const total = data.substep?.total ?? null
  const done = data.substep?.done ?? null
  const progress = total !== null && total > 0 && done !== null ? { done, total } : null
  const running = data.status === 'running'
  const entering = data.entranceKey > 0
  const targetHandles: NodePortSpec[] = data.targetHandle ? [{ id: data.targetHandle, side: data.targetHandle }] : []
  const sourceHandles: NodePortSpec[] = data.sourceHandle ? [{ id: data.sourceHandle, side: data.sourceHandle }] : []

  const overlay = (
    <>
      {running ? (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-[15px] border border-info/35"
          animate={motionState.reduce ? { opacity: 0.24 } : { opacity: [0.12, 0.32, 0.12] }}
          transition={
            motionState.reduce ? undefined : { duration: 3.2, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }
          }
        />
      ) : null}

      {!motionState.reduce && running && motionState.activate > 0 ? (
        <motion.span
          key={`activate-${motionState.activate}`}
          aria-hidden
          className="pointer-events-none absolute -inset-1 rounded-[16px] border border-info/50"
          initial={{ opacity: 0.5, scale: 0.98 }}
          animate={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        />
      ) : null}

      {!motionState.reduce && data.status === 'success' && motionState.settle > 0 ? (
        <motion.span
          key={`settle-${motionState.settle}`}
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-[15px] border border-success/60"
          initial={{ opacity: 0.55, scale: 0.97 }}
          animate={{ opacity: 0, scale: 1.04 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      ) : null}

      {!motionState.reduce && data.status === 'error' && motionState.fail > 0 ? (
        <motion.span
          key={`fail-${motionState.fail}`}
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-[15px] border border-danger/70"
          initial={{ opacity: 0.6, scale: 0.98 }}
          animate={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        />
      ) : null}
    </>
  )

  return (
    <motion.div
      key={data.entranceKey}
      initial={entering ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0, x: motionState.shake ? [0, -3, 3, -2, 0] : 0 }}
      transition={{
        opacity: { duration: MOTION.enter, delay: data.entranceDelay, ease: EASE_OUT },
        y: { duration: MOTION.enter, delay: data.entranceDelay, ease: EASE_OUT },
        x: { duration: 0.22, ease: 'easeInOut' },
      }}
    >
      <WorkflowNodeCard
        nodeId={data.nodeId}
        index={data.index}
        title={data.title}
        icon={data.icon}
        status={data.status}
        statusLabel={status.label}
        summary={data.summary}
        error={data.error}
        selected={selected}
        hint={data.hint}
        footerLeft={running && data.substep ? data.substep.label : data.hint}
        footerRight={
          running && data.substep ? (
            <span className="inline-flex items-center gap-1">
              {progress ? <span>{`${progress.done}/${progress.total}`}</span> : null}
              {progress && data.startedAt !== null ? <span className="text-ink-3/70">·</span> : null}
              <Elapsed startedAt={data.startedAt} />
            </span>
          ) : null
        }
        progress={running ? progress : null}
        indeterminate={running && Boolean(data.substep) && !progress}
        targetHandles={targetHandles}
        sourceHandles={sourceHandles}
        overlay={overlay}
        className="w-[280px]"
      />
    </motion.div>
  )
}

export const WorkflowNode = memo(WorkflowNodeComponent)
