import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  type NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type XYPosition,
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { nodeSummary, useLabFlowStore } from '../useLabFlowStore'
import { isLabNodeId, LAB_EDGES, LAB_NODE_DEFINITIONS, LAB_NODE_LIST } from './definitions'
import { LAB_NODE_IDS, type LabNodeId, type LabNodeStatus } from './model'
import type { LabFlowNode, LabNodeData } from './WorkflowNode'
import { WorkflowNode } from './WorkflowNode'

const LAYOUT_KEY = 'workbench-lab-flow-layout-v2'

const NODE_TYPES = { lab: WorkflowNode }

function defaultPositions(): Record<LabNodeId, XYPosition> {
  return Object.fromEntries(LAB_NODE_LIST.map((definition) => [definition.id, { ...definition.position }])) as Record<
    LabNodeId,
    XYPosition
  >
}

function isPosition(value: unknown): value is XYPosition {
  if (!value || typeof value !== 'object') return false
  const point = value as { x?: unknown; y?: unknown }
  return (
    typeof point.x === 'number' && typeof point.y === 'number' && Number.isFinite(point.x) && Number.isFinite(point.y)
  )
}

function loadPositions(): Record<LabNodeId, XYPosition> {
  const positions = defaultPositions()
  try {
    const raw = window.localStorage.getItem(LAYOUT_KEY)
    if (!raw) return positions
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return positions
    const record = parsed as Record<string, unknown>
    for (const id of Object.keys(LAB_NODE_DEFINITIONS) as LabNodeId[]) {
      const point = record[id]
      if (isPosition(point)) positions[id] = { x: point.x, y: point.y }
    }
  } catch {
    // 布局损坏时回退默认值，不阻塞页面。
  }
  return positions
}

function savePositions(positions: Record<LabNodeId, XYPosition>): void {
  try {
    window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(positions))
  } catch {
    // 隐私模式下 localStorage 可能不可写，画布仍可正常使用。
  }
}

const STATUS_MINI_COLOR: Record<LabNodeStatus, string> = {
  idle: 'var(--text-3)',
  ready: 'var(--accent)',
  running: 'var(--accent)',
  success: 'var(--success)',
  warning: 'var(--warn)',
  error: 'var(--danger)',
  skipped: 'var(--text-3)',
}

function edgeVisual(sourceStatus: LabNodeStatus, targetStatus: LabNodeStatus) {
  if (targetStatus === 'running') {
    return { stroke: 'var(--accent)', width: 1.6, animated: true }
  }
  if (targetStatus === 'error') {
    return { stroke: 'var(--danger)', width: 1.6, animated: false }
  }
  if (targetStatus === 'warning') {
    return { stroke: 'var(--warn)', width: 1.5, animated: false }
  }
  const progressed = new Set<LabNodeStatus>(['success', 'ready', 'warning', 'skipped'])
  if (progressed.has(sourceStatus) && progressed.has(targetStatus)) {
    return { stroke: 'var(--success)', width: 1.5, animated: false }
  }
  return { stroke: 'var(--border)', width: 1.2, animated: false }
}

function FlowFocus({ nodeId }: { nodeId: LabNodeId | null }) {
  const { fitView } = useReactFlow()
  const last = useRef<LabNodeId | null>(null)

  useEffect(() => {
    if (!nodeId) {
      last.current = null
      return
    }
    if (last.current === nodeId) return
    last.current = nodeId
    const timer = window.setTimeout(() => {
      void fitView({
        nodes: [{ id: nodeId }],
        duration: 320,
        padding: 32,
        maxZoom: 1.05,
      })
    }, 50)
    return () => window.clearTimeout(timer)
  }, [nodeId, fitView])

  return null
}

/**
 * 不用 fitView 的内部画布尺寸：懒加载或检查器布局未稳定时会拿到旧宽高。
 * 直接按容器和节点实际尺寸计算视口，容器尺寸变化时重新适配。
 */
function WorkflowCanvasInner() {
  const state = useLabFlowStore()
  const [positions, setPositions] = useState<Record<LabNodeId, XYPosition>>(loadPositions)
  const positionsRef = useRef(positions)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const { setViewport } = useReactFlow()
  const setViewportRef = useRef(setViewport)
  setViewportRef.current = setViewport
  // 小屏不强行全图 fitView（会被压到 0.4 倍以下），先让用户看清前几个节点。
  const isDesktop = useMemo(() => window.matchMedia('(min-width: 1024px)').matches, [])

  useEffect(() => {
    if (!isDesktop) return
    const element = containerRef.current
    if (!element) return
    let timer: number | null = null
    let attempts = 0

    const fit = () => {
      const cards = [...element.querySelectorAll<HTMLElement>('[data-node-id]')]
      if (cards.length < LAB_NODE_IDS.length) {
        if (attempts < 10) {
          attempts += 1
          timer = window.setTimeout(fit, 80)
        }
        return
      }
      let minX = Number.POSITIVE_INFINITY
      let minY = Number.POSITIVE_INFINITY
      let maxX = Number.NEGATIVE_INFINITY
      let maxY = Number.NEGATIVE_INFINITY
      for (const card of cards) {
        const id = card.getAttribute('data-node-id')
        if (!id || !isLabNodeId(id)) continue
        const point = positionsRef.current[id]
        if (!point) continue
        minX = Math.min(minX, point.x)
        minY = Math.min(minY, point.y)
        maxX = Math.max(maxX, point.x + card.offsetWidth)
        maxY = Math.max(maxY, point.y + card.offsetHeight)
      }
      const width = element.clientWidth
      const height = element.clientHeight
      const boundsWidth = maxX - minX
      const boundsHeight = maxY - minY
      if (width <= 0 || height <= 0 || boundsWidth <= 0 || boundsHeight <= 0) return
      const zoom = Math.max(0.3, Math.min((width - 48) / boundsWidth, (height - 48) / boundsHeight, 1.1))
      setViewportRef.current({
        x: (width - boundsWidth * zoom) / 2 - minX * zoom,
        y: (height - boundsHeight * zoom) / 2 - minY * zoom,
        zoom,
      })
    }

    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer)
      attempts = 0
      timer = window.setTimeout(fit, 80)
    }

    const observer = new ResizeObserver(schedule)
    observer.observe(element)
    window.addEventListener('resize', schedule)
    schedule()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [isDesktop])

  const handleNodesChange = useCallback((changes: NodeChangeset<LabFlowNode>) => {
    let next: Record<LabNodeId, XYPosition> | null = null
    for (const change of changes.toArray()) {
      if (change.type !== 'position' || !change.position || !isLabNodeId(change.id)) continue
      next ??= { ...positionsRef.current }
      next[change.id] = change.position
    }
    if (next) {
      positionsRef.current = next
      setPositions(next)
    }
  }, [])

  const handleDragStop = useCallback((_: unknown, node: LabFlowNode) => {
    if (!isLabNodeId(node.id)) return
    const next = { ...positionsRef.current, [node.id]: node.position }
    positionsRef.current = next
    savePositions(next)
  }, [])

  const nodes = useMemo<LabFlowNode[]>(
    () =>
      LAB_NODE_LIST.map((definition) => {
        const node = state.flow.nodes[definition.id]
        const active = node.substeps.find((substep) => substep.status === 'running') ?? null
        const data: LabNodeData = {
          nodeId: definition.id,
          index: definition.index,
          title: definition.title,
          hint: definition.hint,
          icon: definition.icon,
          status: node.status,
          summary: nodeSummary(state, definition.id),
          substep: active ? { label: active.label, done: active.done, total: active.total } : null,
          startedAt: node.startedAt,
          error: node.error,
          targetHandle: definition.handles.target,
          sourceHandle: definition.handles.source,
        }
        return {
          id: definition.id,
          type: 'lab',
          position: positions[definition.id] ?? definition.position,
          selected: state.flow.selected === definition.id,
          data,
        }
      }),
    [state, positions],
  )

  const edges = useMemo(
    () =>
      LAB_EDGES.map((edge) => {
        const visual = edgeVisual(state.flow.nodes[edge.source].status, state.flow.nodes[edge.target].status)
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          type: 'smoothstep',
          animated: visual.animated,
          style: { stroke: visual.stroke, strokeWidth: visual.width },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 16,
            height: 16,
            color: visual.stroke,
          },
        }
      }),
    [state.flow.nodes],
  )

  return (
    <div ref={containerRef} className="h-full w-full">
      <ReactFlow<LabFlowNode>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={handleNodesChange}
        onNodeDragStop={handleDragStop}
        onNodeClick={(_, node) => {
          if (isLabNodeId(node.id)) state.selectNode(node.id)
        }}
        nodesConnectable={false}
        edgesReconnectable={false}
        deleteKeyCode={null}
        multiSelectionKeyCode={null}
        defaultViewport={isDesktop ? undefined : { x: 12, y: 12, zoom: 0.9 }}
        minZoom={0.25}
        maxZoom={1.6}
        forceColorMode="dark"
        className="lab-flow"
        aria-label="创作工作流画布"
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--border)" />
        <FlowFocus nodeId={state.flow.active} />
        <Controls
          position="top-right"
          showInteractive={false}
          fitViewOptions={{ padding: 24, maxZoom: 1.1, minZoom: 0.3 }}
        />
        <MiniMap
          position="bottom-left"
          pannable
          zoomable
          nodeColor={(node) => STATUS_MINI_COLOR[(node.data as LabNodeData).status] ?? 'var(--text-3)'}
          nodeStrokeColor="var(--border)"
          maskColor="color-mix(in srgb, var(--scrim) 65%, transparent)"
          style={{ width: 160, height: 110, backgroundColor: 'var(--bg-panel)' }}
        />
      </ReactFlow>
    </div>
  )
}

export function WorkflowCanvas() {
  return (
    <ReactFlowProvider>
      <WorkflowCanvasInner />
    </ReactFlowProvider>
  )
}
