import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  type Node,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/style.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type WorkflowEdgeTone, workflowEdgeMarker, workflowEdgeStyle } from '@/components/workflow/edgeVisual'
import { WorkflowEdge } from '@/components/workflow/WorkflowEdge'
import { WorkflowMiniMap } from '@/components/workflow/WorkflowMiniMap'
import type { WorkflowStatusKey } from '@/components/workflow/WorkflowStatus'
import './workflow.css'
import { type LinkNodeData, LinkWorkflowNode } from './LinkWorkflowNode'
import { LINK_EDGES, type LinkNodeId, type LinkNodeView } from './model'

const NODE_TYPES = { link: LinkWorkflowNode }
const EDGE_TYPES = { workflow: WorkflowEdge }

interface LinkWorkflowCanvasProps {
  nodes: LinkNodeView[]
  selectedId: LinkNodeId
  onSelect: (id: LinkNodeId) => void
  active: boolean
}

const REACHED: ReadonlySet<WorkflowStatusKey> = new Set<WorkflowStatusKey>(['success', 'ready', 'skipped'])

/** 边的颜色只表达“走到哪了”：运行=蓝，等待人工/警告=琥珀，错误=红，已走过=中性灰。 */
function edgeTone(source: WorkflowStatusKey, target: WorkflowStatusKey): WorkflowEdgeTone {
  if (target === 'running') return 'active'
  if (target === 'waiting_human' || target === 'warning') return 'warn'
  if (target === 'error') return 'error'
  if (REACHED.has(source) && REACHED.has(target)) return 'done'
  return 'idle'
}

function CanvasInner({ nodes, selectedId, onSelect, active }: LinkWorkflowCanvasProps) {
  const { fitView } = useReactFlow()
  const nodesInitialized = useNodesInitialized()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const prevStatuses = useRef<Record<LinkNodeId, WorkflowStatusKey> | null>(null)
  const [handoffAt, setHandoffAt] = useState<Record<string, number>>({})

  const flowNodes: Node<LinkNodeData>[] = useMemo(
    () =>
      nodes.map((node) => ({
        id: node.id,
        type: 'link',
        position: { x: node.definition.position.x + 220, y: node.definition.position.y },
        data: { node },
        selected: node.id === selectedId,
        draggable: false,
        width: 288,
        style: { width: 288 },
      })),
    [nodes, selectedId],
  )

  useEffect(() => {
    const next = {} as Record<LinkNodeId, WorkflowStatusKey>
    for (const node of nodes) next[node.id] = node.status
    const prev = prevStatuses.current
    prevStatuses.current = next
    if (!prev) return

    let updates: Record<string, number> | null = null
    for (const edge of LINK_EDGES) {
      if (prev[edge.target] !== 'running' && next[edge.target] === 'running') {
        updates ??= {}
        updates[edge.id] = Date.now()
      }
    }
    if (updates) setHandoffAt((current) => ({ ...current, ...updates }))
  }, [nodes])

  const flowEdges: Edge[] = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node.status]))
    return LINK_EDGES.map((edge) => {
      const tone = edgeTone(byId.get(edge.source) ?? 'idle', byId.get(edge.target) ?? 'idle')
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        targetHandle: edge.targetHandle,
        type: 'workflow',
        data: { tone, animated: tone === 'active', handoffAt: handoffAt[edge.id] ?? null },
        style: workflowEdgeStyle(tone),
        markerEnd: workflowEdgeMarker(tone),
      }
    })
  }, [nodes, handoffAt])

  useEffect(() => {
    const element = wrapperRef.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      const { width, height } = element.getBoundingClientRect()
      if (width <= 0 || height <= 0) return
      void fitView({ padding: 28, duration: 0, maxZoom: 1 })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [fitView])

  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => {
      void fitView({ padding: 28, duration: 0, maxZoom: 1 })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [active, fitView])

  useEffect(() => {
    if (!nodesInitialized) return
    const timer = window.setTimeout(() => {
      void fitView({ padding: 28, duration: 0, maxZoom: 1 })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [nodesInitialized, fitView])

  return (
    <div ref={wrapperRef} className="h-full min-h-0 w-full">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodeClick={(_, node) => onSelect(node.id as LinkNodeId)}
        fitView
        fitViewOptions={{ padding: 28, maxZoom: 1 }}
        minZoom={0.3}
        maxZoom={1.35}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable
        proOptions={{ hideAttribution: true }}
        className="link-flow h-full w-full"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#242b38" />
        <Controls
          position="top-right"
          showInteractive={false}
          fitViewOptions={{ padding: 28, maxZoom: 1, minZoom: 0.3 }}
        />
        <WorkflowMiniMap
          statusOf={(node) => (node.data as LinkNodeData | undefined)?.node.status ?? 'idle'}
          stageOf={(node) => (node.data as LinkNodeData | undefined)?.node.definition.stage}
        />
      </ReactFlow>
    </div>
  )
}

export function LinkWorkflowCanvas(props: LinkWorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  )
}
