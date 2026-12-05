import { Handle, type Node, type NodeProps, Position } from '@xyflow/react'
import type { LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { memo } from 'react'
import { Badge } from '@/components/ui'
import { cn } from '@/lib/cn'
import { Elapsed } from './Elapsed'
import type { LabNodeId, LabNodeStatus } from './model'
import { useNodeMotion } from './motion'
import { EASE_OUT, MOTION } from './motionModel'
import { StatusDot } from './StatusDot'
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
  const motionState = useNodeMotion(data.status)
  const total = data.substep?.total ?? null
  const done = data.substep?.done ?? null
  const percent = total && total > 0 && done !== null ? Math.min(100, Math.round((done / total) * 100)) : null
  const running = data.status === 'running'
  const entering = data.entranceKey > 0

  return (
    <motion.div
      key={data.entranceKey}
      data-node-id={data.nodeId}
      title={data.hint}
      className={cn(
        'relative w-[280px] rounded-2xl border bg-panel px-3.5 py-3 text-left transition-colors',
        status.border,
        selected && 'border-accent ring-2 ring-accent/40',
      )}
      initial={entering ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0, x: motionState.shake ? [0, -3, 3, -2, 0] : 0 }}
      transition={{
        opacity: { duration: MOTION.enter, delay: data.entranceDelay, ease: EASE_OUT },
        y: { duration: MOTION.enter, delay: data.entranceDelay, ease: EASE_OUT },
        x: { duration: 0.22, ease: 'easeInOut' },
      }}
    >
      {running ? (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-2xl border border-accent/35"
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
          className="pointer-events-none absolute -inset-1 rounded-[18px] border border-accent/50"
          initial={{ opacity: 0.5, scale: 0.98 }}
          animate={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        />
      ) : null}

      {!motionState.reduce && data.status === 'success' && motionState.settle > 0 ? (
        <motion.span
          key={`settle-${motionState.settle}`}
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-2xl border border-success/60"
          initial={{ opacity: 0.55, scale: 0.97 }}
          animate={{ opacity: 0, scale: 1.04 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      ) : null}

      {!motionState.reduce && data.status === 'error' && motionState.fail > 0 ? (
        <motion.span
          key={`fail-${motionState.fail}`}
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-2xl border border-danger/70"
          initial={{ opacity: 0.6, scale: 0.98 }}
          animate={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        />
      ) : null}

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
              <StatusDot status={data.status} className="mr-1" />
              <motion.span
                key={status.label}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.12 }}
              >
                {status.label}
              </motion.span>
            </Badge>
          </div>
        </div>
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-10 text-[13px] leading-5 text-ink-2">{data.summary}</p>

      <AnimatePresence initial={false}>
        {running && data.substep ? (
          <motion.div
            key="running-substep"
            initial={{ opacity: 0, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -2 }}
            transition={{ duration: MOTION.fast, ease: EASE_OUT }}
            className="mt-1.5 rounded-lg border border-line bg-subtle/70 px-2.5 py-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-ink-2">
              <span className="truncate">{data.substep.label}</span>
              <span className="shrink-0 font-mono tabular-nums text-ink-3">
                {total && total > 0 && done !== null ? `${done}/${total}` : null}
                {total && total > 0 && done !== null ? ' · ' : null}
                <Elapsed startedAt={data.startedAt} />
              </span>
            </div>
            <span className="relative mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-panel">
              {percent === null ? (
                motionState.reduce ? (
                  <span className="block h-full w-2/5 rounded-full bg-accent/60" />
                ) : (
                  <motion.span
                    className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-accent/70"
                    animate={{ x: ['-120%', '320%'] }}
                    transition={{ duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: 'linear' }}
                  />
                )
              ) : (
                <motion.span
                  className="block h-full rounded-full bg-accent"
                  initial={false}
                  animate={{ width: `${percent}%` }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                />
              )}
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {data.error ? (
          <motion.p
            key="node-error"
            initial={{ opacity: 0, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -2 }}
            transition={{ duration: MOTION.fast, ease: EASE_OUT }}
            className="mt-1.5 line-clamp-2 rounded-lg border border-danger/30 bg-danger-soft px-2 py-1 text-[11px] leading-4 text-danger"
          >
            {data.error}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </motion.div>
  )
}

export const WorkflowNode = memo(WorkflowNodeComponent)
