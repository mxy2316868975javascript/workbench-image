import { BaseEdge, type EdgeProps, getSmoothStepPath } from '@xyflow/react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { LabNodeStatus } from './model'
import { EASE_OUT, MOTION } from './motionModel'

const HANDOFF_MS = 800

export interface LabEdgeData extends Record<string, unknown> {
  sourceStatus: LabNodeStatus
  targetStatus: LabNodeStatus
  index: number
  entranceKey: number
  entranceDelay: number
  handoffAt: number | null
  stroke: string
  width: number
}

/** 目标节点开始运行时，光点沿路径走一次；其余时间边保持静态或低速虚线。 */
export function FlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  data,
}: EdgeProps) {
  const edge = data as LabEdgeData | undefined
  const targetStatus = edge?.targetStatus ?? 'idle'
  const entranceKey = edge?.entranceKey ?? 0
  const entranceDelay = edge?.entranceDelay ?? 0
  const handoffAt = edge?.handoffAt ?? null
  const reduced = useReducedMotion() === true
  const [handoffVisible, setHandoffVisible] = useState(() => Boolean(handoffAt && Date.now() - handoffAt < HANDOFF_MS))
  const [edgePath] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  })

  useEffect(() => {
    if (!handoffAt || reduced) {
      setHandoffVisible(false)
      return
    }

    const remaining = HANDOFF_MS - (Date.now() - handoffAt)
    if (remaining <= 0) {
      setHandoffVisible(false)
      return
    }

    setHandoffVisible(true)
    const timer = window.setTimeout(() => setHandoffVisible(false), remaining)
    return () => window.clearTimeout(timer)
  }, [handoffAt, reduced])

  return (
    <motion.g
      key={entranceKey}
      initial={entranceKey > 0 ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: MOTION.enter, delay: entranceDelay, ease: EASE_OUT }}
    >
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={style}
        className={targetStatus === 'running' && !reduced ? 'lab-edge-running' : undefined}
      />
      {handoffVisible && handoffAt ? (
        <circle key={handoffAt} r={2.6} fill="var(--accent)" className="lab-edge-dot">
          <animateMotion dur="0.75s" path={edgePath} fill="freeze" />
        </circle>
      ) : null}
    </motion.g>
  )
}
