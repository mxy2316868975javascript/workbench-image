/** 画布节点投影与稳定引用：流式 detail 变化不进入签名，避免 React Flow 反复重新测量节点。 */
import type { Node } from '@xyflow/react'
import type { GrowthNodeId, GrowthNodeView } from './model.ts'

export interface CanvasSubstepView {
  id: string
  label: string
}

export interface GrowthCanvasNodeView {
  id: GrowthNodeId
  definition: GrowthNodeView['definition']
  status: GrowthNodeView['status']
  summary: string
  error: string | null
  progress: GrowthNodeView['progress']
  runningSubstep: CanvasSubstepView | null
}

export interface GrowthNodeData extends Record<string, unknown> {
  node: GrowthCanvasNodeView
  /** 画布可见字段签名；substeps[].detail 等高频字段不参与 */
  signature: string
}

export type GrowthFlowNode = Node<GrowthNodeData, 'growth'>

export interface GrowthCanvasNodeEntry {
  id: GrowthNodeId
  signature: string
  view: GrowthCanvasNodeView
  position: { x: number; y: number }
}

export function toCanvasNodeEntry(node: GrowthNodeView): GrowthCanvasNodeEntry {
  const running = node.substeps.find((substep) => substep.status === 'running')
  const view: GrowthCanvasNodeView = {
    id: node.id,
    definition: node.definition,
    status: node.status,
    summary: node.summary,
    error: node.error,
    progress: node.progress,
    runningSubstep: running ? { id: running.id, label: running.label } : null,
  }
  const signature = JSON.stringify([
    view.status,
    view.summary,
    view.error,
    view.progress?.done ?? null,
    view.progress?.total ?? null,
    view.runningSubstep?.id ?? '',
    view.runningSubstep?.label ?? '',
  ])
  return {
    id: node.id,
    signature,
    view,
    position: {
      x: node.definition.position.x + 220,
      y: node.definition.position.y,
    },
  }
}

export function syncFlowNodes(
  prev: GrowthFlowNode[],
  entries: GrowthCanvasNodeEntry[],
  selectedId: GrowthNodeId,
): GrowthFlowNode[] {
  const previousById = new Map(prev.map((node) => [node.id, node]))
  let changed = prev.length !== entries.length
  const next = entries.map((entry) => {
    const selected = entry.id === selectedId
    const old = previousById.get(entry.id)
    if (
      old &&
      old.type === 'growth' &&
      old.data.signature === entry.signature &&
      old.selected === selected &&
      old.position.x === entry.position.x &&
      old.position.y === entry.position.y
    ) {
      return old
    }
    changed = true
    return {
      ...(old ?? {}),
      id: entry.id,
      type: 'growth' as const,
      position: entry.position,
      data: { node: entry.view, signature: entry.signature },
      selected,
      draggable: false,
      width: 288,
      style: { width: 288 },
    } satisfies GrowthFlowNode
  })
  return changed ? next : prev
}
