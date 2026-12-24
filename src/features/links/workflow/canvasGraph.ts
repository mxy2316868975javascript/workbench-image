/** 画布节点投影与稳定引用：流式 detail 变化不进入签名，避免 React Flow 反复重新测量节点。 */
import type { Node } from '@xyflow/react'
import type { LinkNodeId, LinkNodeView } from './model'

export interface CanvasSubstepView {
  id: string
  label: string
}

export interface LinkCanvasNodeView {
  id: LinkNodeId
  definition: LinkNodeView['definition']
  status: LinkNodeView['status']
  summary: string
  error: string | null
  progress: LinkNodeView['progress']
  runningSubstep: CanvasSubstepView | null
  sampleConfirmable: boolean
}

export interface LinkNodeData extends Record<string, unknown> {
  node: LinkCanvasNodeView
  /** 画布可见字段签名；substeps[].detail 等高频字段不参与 */
  signature: string
}

export type LinkFlowNode = Node<LinkNodeData, 'link'>

export interface CanvasNodeEntry {
  id: LinkNodeId
  signature: string
  view: LinkCanvasNodeView
  position: { x: number; y: number }
}

export function toCanvasNodeEntry(node: LinkNodeView, options: { sampleConfirmable?: boolean } = {}): CanvasNodeEntry {
  const running = node.substeps.find((substep) => substep.status === 'running')
  const view: LinkCanvasNodeView = {
    id: node.id,
    definition: node.definition,
    status: node.status,
    summary: node.summary,
    error: node.error,
    progress: node.progress,
    runningSubstep: running ? { id: running.id, label: running.label } : null,
    sampleConfirmable: node.id === 'sample' && options.sampleConfirmable === true,
  }
  const signature = JSON.stringify([
    view.status,
    view.summary,
    view.error,
    view.progress?.done ?? null,
    view.progress?.total ?? null,
    view.runningSubstep?.id ?? '',
    view.runningSubstep?.label ?? '',
    view.sampleConfirmable,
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
  prev: LinkFlowNode[],
  entries: CanvasNodeEntry[],
  selectedId: LinkNodeId,
): LinkFlowNode[] {
  const previousById = new Map(prev.map((node) => [node.id, node]))
  let changed = prev.length !== entries.length
  const next = entries.map((entry) => {
    const selected = entry.id === selectedId
    const old = previousById.get(entry.id)
    if (
      old &&
      old.type === 'link' &&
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
      type: 'link' as const,
      position: entry.position,
      data: { node: entry.view, signature: entry.signature },
      selected,
      draggable: false,
      deletable: false,
      width: 238,
      style: { width: 238 },
    } satisfies LinkFlowNode
  })
  return changed ? next : prev
}
