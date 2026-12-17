import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  type Node,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/style.css'
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type WorkflowEdgeTone, workflowEdgeMarker, workflowEdgeStyle } from '@/components/workflow/edgeVisual'
import { WorkflowEdge } from '@/components/workflow/WorkflowEdge'
import { WorkflowMiniMap } from '@/components/workflow/WorkflowMiniMap'
import type { WorkflowStatusKey } from '@/components/workflow/WorkflowStatus'
import { type GrowthFlowNode, type GrowthNodeData, syncFlowNodes, toCanvasNodeEntry } from './canvasGraph'
import './workflow.css'
import { GrowthWorkflowNode } from './GrowthWorkflowNode'
import { GROWTH_EDGES, type GrowthNodeId, type GrowthNodeView } from './model'

const NODE_TYPES = { growth: GrowthWorkflowNode }
const EDGE_TYPES = { workflow: WorkflowEdge }
const FIT_VIEW_OPTIONS = { padding: 28, maxZoom: 1 }
const CONTROLS_FIT_OPTIONS = { padding: 28, maxZoom: 1, minZoom: 0.3 }
const PRO_OPTIONS = { hideAttribution: true }

interface GrowthWorkflowCanvasProps {
  nodes: GrowthNodeView[]
  selectedId: GrowthNodeId
  onSelect: (id: GrowthNodeId) => void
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

function miniStatusOf(node: Node) {
  return (node.data as GrowthNodeData | undefined)?.node.status ?? 'idle'
}

function miniStageOf(node: Node) {
  return (node.data as GrowthNodeData | undefined)?.node.definition.stage
}

function CanvasInner({ nodes, selectedId, onSelect }: GrowthWorkflowCanvasProps) {
  const { fitView } = useReactFlow()
  const nodesInitialized = useNodesInitialized()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const prevStatuses = useRef<Record<GrowthNodeId, WorkflowStatusKey> | null>(null)
  const fittedRef = useRef(false)
  const lastSizeRef = useRef('')
  const edgeCacheRef = useRef(new Map<string, { signature: string; edge: Edge }>())
  const previousEdgesRef = useRef<Edge[]>([])
  const [handoffAt, setHandoffAt] = useState<Record<string, number>>({})

  const entries = useMemo(() => nodes.map(toCanvasNodeEntry), [nodes])
  const initialNodesRef = useRef<GrowthFlowNode[] | null>(null)
  if (initialNodesRef.current === null) initialNodesRef.current = syncFlowNodes([], entries, selectedId)
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<GrowthFlowNode>(initialNodesRef.current)

  useEffect(() => {
    setRfNodes((previous) => syncFlowNodes(previous, entries, selectedId))
  }, [entries, selectedId, setRfNodes])

  const statuses = new Map(nodes.map((node) => [node.id, node.status]))

  useEffect(() => {
    const next = {} as Record<GrowthNodeId, WorkflowStatusKey>
    for (const node of nodes) next[node.id] = node.status
    const prev = prevStatuses.current
    prevStatuses.current = next
    if (!prev) return

    let updates: Record<string, number> | null = null
    for (const edge of GROWTH_EDGES) {
      if (prev[edge.target] !== 'running' && next[edge.target] === 'running') {
        updates ??= {}
        updates[edge.id] = Date.now()
      }
    }
    if (updates) setHandoffAt((current) => ({ ...current, ...updates }))
  }, [nodes])

  const edgeToneKey = GROWTH_EDGES.map((edge) =>
    edgeTone(statuses.get(edge.source) ?? 'idle', statuses.get(edge.target) ?? 'idle'),
  ).join('|')

  const flowEdges: Edge[] = useMemo(() => {
    const tones = edgeToneKey.split('|') as WorkflowEdgeTone[]
    const cache = edgeCacheRef.current
    let listChanged = false
    const next = GROWTH_EDGES.map((edge, index) => {
      const tone = tones[index] ?? 'idle'
      const handoff = handoffAt[edge.id] ?? null
      const signature = `${tone}:${handoff ?? ''}`
      const cached = cache.get(edge.id)
      if (cached?.signature === signature) return cached.edge
      listChanged = true
      const nextEdge: Edge = {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        targetHandle: edge.targetHandle,
        type: 'workflow',
        data: { tone, animated: tone === 'active', handoffAt: handoff },
        style: workflowEdgeStyle(tone),
        markerEnd: workflowEdgeMarker(tone),
      }
      cache.set(edge.id, { signature, edge: nextEdge })
      return nextEdge
    })
    if (!listChanged && previousEdgesRef.current.length > 0) return previousEdgesRef.current
    previousEdgesRef.current = next
    return next
  }, [edgeToneKey, handoffAt])

  const handleNodeClick = useCallback(
    (_event: MouseEvent, node: Node) => {
      onSelect(node.id as GrowthNodeId)
    },
    [onSelect],
  )

  useEffect(() => {
    const element = wrapperRef.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      const { width, height } = element.getBoundingClientRect()
      if (width <= 0 || height <= 0) return
      const sizeKey = `${Math.round(width)}x${Math.round(height)}`
      if (lastSizeRef.current === sizeKey) return
      lastSizeRef.current = sizeKey
      void fitView({ padding: 28, duration: 0, maxZoom: 1 })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [fitView])

  useEffect(() => {
    if (!nodesInitialized || fittedRef.current) return
    fittedRef.current = true
    const timer = window.setTimeout(() => {
      void fitView({ padding: 28, duration: 0, maxZoom: 1 })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [nodesInitialized, fitView])

  return (
    <div ref={wrapperRef} className="h-full w-full min-h-0">
      <ReactFlow
        nodes={rfNodes}
        edges={flowEdges}
        onNodesChange={onNodesChange}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodeClick={handleNodeClick}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
        minZoom={0.3}
        maxZoom={1.35}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable
        proOptions={PRO_OPTIONS}
        className="growth-flow h-full w-full"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#242b38" />
        <Controls position="top-right" showInteractive={false} fitViewOptions={CONTROLS_FIT_OPTIONS} />
        <WorkflowMiniMap statusOf={miniStatusOf} stageOf={miniStageOf} />
      </ReactFlow>
    </div>
  )
}

export function GrowthWorkflowCanvas(props: GrowthWorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  )
}
