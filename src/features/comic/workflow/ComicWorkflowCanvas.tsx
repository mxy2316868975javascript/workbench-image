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
import './workflow.css'
import { type ComicNodeData, ComicWorkflowNode } from './ComicWorkflowNode'
import { COMIC_EDGES, type ComicNodeId, type ComicNodeStatus, type ComicNodeView } from './model'

const NODE_TYPES = { comic: ComicWorkflowNode }
const EDGE_TYPES = { workflow: WorkflowEdge }

interface ComicWorkflowCanvasProps {
  nodes: ComicNodeView[]
  selectedId: ComicNodeId
  onSelect: (id: ComicNodeId) => void
  active: boolean
}

const REACHED: ReadonlySet<ComicNodeStatus> = new Set<ComicNodeStatus>(['success', 'ready', 'skipped'])

/** 边的颜色只表达“走到哪了”：进入运行节点=蓝，进入错误节点=红，已走过=绿，其余=灰。 */
function edgeTone(source: ComicNodeStatus, target: ComicNodeStatus): WorkflowEdgeTone {
  if (target === 'running') return 'active'
  if (target === 'error') return 'error'
  if (target === 'warning') return 'warn'
  if (REACHED.has(source) && REACHED.has(target)) return 'done'
  return 'idle'
}

function CanvasInner({ nodes, selectedId, onSelect, active }: ComicWorkflowCanvasProps) {
  const { fitView } = useReactFlow()
  const nodesInitialized = useNodesInitialized()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const prevStatuses = useRef<Record<ComicNodeId, ComicNodeStatus> | null>(null)
  const [handoffAt, setHandoffAt] = useState<Record<string, number>>({})

  const flowNodes: Node<ComicNodeData>[] = useMemo(
    () =>
      nodes.map((node) => ({
        id: node.id,
        type: 'comic',
        position: { x: node.definition.position.x + 220, y: node.definition.position.y },
        data: { node },
        selected: node.id === selectedId,
        draggable: false,
        width: 288,
        style: { width: 288 },
      })),
    [nodes, selectedId],
  )

  // 目标节点开始运行时记一次交接时间，边只负责按剩余时长显示光点。
  useEffect(() => {
    const next = {} as Record<ComicNodeId, ComicNodeStatus>
    for (const node of nodes) next[node.id] = node.status
    const prev = prevStatuses.current
    prevStatuses.current = next
    if (!prev) return

    let updates: Record<string, number> | null = null
    for (const edge of COMIC_EDGES) {
      if (prev[edge.target] !== 'running' && next[edge.target] === 'running') {
        updates ??= {}
        updates[edge.id] = Date.now()
      }
    }
    if (updates) setHandoffAt((current) => ({ ...current, ...updates }))
  }, [nodes])

  const flowEdges: Edge[] = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node.status]))
    return COMIC_EDGES.map((edge) => {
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
        onNodeClick={(_, node) => onSelect(node.id as ComicNodeId)}
        fitView
        fitViewOptions={{ padding: 28, maxZoom: 1 }}
        minZoom={0.3}
        maxZoom={1.35}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable
        proOptions={{ hideAttribution: true }}
        className="comic-flow h-full w-full"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#242b38" />
        <Controls
          position="top-right"
          showInteractive={false}
          fitViewOptions={{ padding: 28, maxZoom: 1, minZoom: 0.3 }}
        />
        <WorkflowMiniMap statusOf={(node) => (node.data as ComicNodeData | undefined)?.node.status ?? 'idle'} />
      </ReactFlow>
    </div>
  )
}

export function ComicWorkflowCanvas(props: ComicWorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  )
}
