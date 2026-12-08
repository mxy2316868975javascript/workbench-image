import { type EdgeMarker, MarkerType } from '@xyflow/react'

/**
 * 工作流连线只有五种语义色，状态到颜色的映射放在画布侧，组件只认 tone。
 * 待开始的灰不能太暗：它要在 #0f1115 画布上仍然看得出“这里有一条路径”。
 */
export type WorkflowEdgeTone = 'idle' | 'active' | 'done' | 'warn' | 'error'

export interface WorkflowEdgeVisual {
  stroke: string
  width: number
  arrow: string
  animated: boolean
}

const VISUALS: Record<WorkflowEdgeTone, WorkflowEdgeVisual> = {
  idle: { stroke: '#3d4757', width: 1.25, arrow: '#4a5568', animated: false },
  active: { stroke: 'var(--info)', width: 1.8, arrow: 'var(--info)', animated: true },
  done: { stroke: '#3e7f68', width: 1.3, arrow: '#4b9279', animated: false },
  warn: { stroke: 'var(--warn)', width: 1.5, arrow: 'var(--warn)', animated: false },
  error: { stroke: 'var(--danger)', width: 1.5, arrow: 'var(--danger)', animated: false },
}

export function workflowEdgeVisual(tone: WorkflowEdgeTone): WorkflowEdgeVisual {
  return VISUALS[tone]
}

/** 开放箭头比实心三角轻，1.25px 的线配 13px 箭头比例更稳。 */
export function workflowEdgeMarker(tone: WorkflowEdgeTone): EdgeMarker {
  const visual = VISUALS[tone]
  return {
    type: MarkerType.Arrow,
    color: visual.arrow,
    width: 13,
    height: 13,
    strokeWidth: 1.15,
  }
}

export function workflowEdgeStyle(tone: WorkflowEdgeTone): { stroke: string; strokeWidth: number } {
  const visual = VISUALS[tone]
  return { stroke: visual.stroke, strokeWidth: visual.width }
}
