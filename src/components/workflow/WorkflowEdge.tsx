import { BaseEdge, type EdgeProps, getSmoothStepPath, Position } from '@xyflow/react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { type WorkflowEdgeTone, workflowEdgeVisual } from './edgeVisual'
import './workflow-edge.css'

const HANDOFF_MS = 800
/** 端口半径 4.5px；箭头尖正好落在端口外沿，线不再停在半空。 */
const ARROW_GAP = 4.5

export interface WorkflowEdgeData extends Record<string, unknown> {
  tone: WorkflowEdgeTone
  /** 由画布按语义决定，组件不再自己判断状态。 */
  animated?: boolean
  entranceKey?: number
  entranceDelay?: number
  handoffAt?: number | null
}

/**
 * 三套工作流共用的连线：
 * - 圆角转折 + 细线，箭头用开放 V 形；
 * - 运行中的边在实线上叠一段低速流动的虚线，而不是整条线闪烁；
 * - 节点开始运行时，光点沿路径走一次，交代“接力”这件事。
 */
export function WorkflowEdge({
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
  const edge = data as WorkflowEdgeData | undefined
  const tone = edge?.tone ?? 'idle'
  const visual = workflowEdgeVisual(tone)
  const reduced = useReducedMotion() === true
  const animated = Boolean(edge?.animated) && !reduced
  const entranceKey = edge?.entranceKey ?? 0
  const entranceDelay = edge?.entranceDelay ?? 0
  const handoffAt = edge?.handoffAt ?? null
  const [handoffVisible, setHandoffVisible] = useState(() => Boolean(handoffAt && Date.now() - handoffAt < HANDOFF_MS))
  const pathTargetX =
    targetX + (targetPosition === Position.Left ? -ARROW_GAP : targetPosition === Position.Right ? ARROW_GAP : 0)
  const pathTargetY =
    targetY + (targetPosition === Position.Top ? -ARROW_GAP : targetPosition === Position.Bottom ? ARROW_GAP : 0)
  const [edgePath] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX: pathTargetX,
    targetY: pathTargetY,
    targetPosition,
    borderRadius: 12,
    offset: 16,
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
      transition={{ duration: 0.24, delay: entranceDelay, ease: [0.22, 1, 0.36, 1] }}
    >
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        interactionWidth={18}
        style={{
          ...style,
          stroke: visual.stroke,
          strokeWidth: visual.width,
          opacity: animated ? 0.55 : undefined,
        }}
      />
      {animated ? <path className="workflow-edge-flow" d={edgePath} style={{ stroke: visual.stroke }} /> : null}
      {handoffVisible && handoffAt ? (
        <circle key={handoffAt} r={2.4} fill={visual.stroke} className="workflow-edge-dot">
          <animateMotion dur="0.7s" path={edgePath} fill="freeze" />
        </circle>
      ) : null}
    </motion.g>
  )
}
