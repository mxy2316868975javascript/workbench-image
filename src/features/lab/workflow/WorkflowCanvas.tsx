import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  type EdgeTypes,
  MarkerType,
  MiniMap,
  type NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type XYPosition,
} from '@xyflow/react'
import { useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { nodeSummary, useLabFlowStore } from '../useLabFlowStore'
import { isLabNodeId, LAB_EDGES, LAB_NODE_DEFINITIONS, LAB_NODE_LIST } from './definitions'
import { FlowEdge, type LabEdgeData } from './FlowEdge'
import { LAB_NODE_IDS, type LabNodeId, type LabNodeStatus } from './model'
import { MOTION, shouldPlayEntrance } from './motionModel'
import type { LabFlowNode, LabNodeData } from './WorkflowNode'
import { WorkflowNode } from './WorkflowNode'

const LAYOUT_KEY = 'workbench-lab-flow-layout-v2'

const NODE_TYPES = { lab: WorkflowNode }
const EDGE_TYPES: EdgeTypes = { lab: FlowEdge }

// 路由离开再回来时不重播入场；重新开始由 resetNonce 触发。
let entrancePlayed = false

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
  if (targetStatus === 'running') return { stroke: 'var(--accent)', width: 1.6 }
  if (targetStatus === 'error') return { stroke: 'var(--danger)', width: 1.6 }
  if (targetStatus === 'warning') return { stroke: 'var(--warn)', width: 1.5 }

  const progressed = new Set<LabNodeStatus>(['success', 'ready', 'warning', 'skipped'])
  if (progressed.has(sourceStatus) && progressed.has(targetStatus)) {
    return { stroke: 'var(--success)', width: 1.5 }
  }
  return { stroke: 'var(--border)', width: 1.2 }
}

function FlowFocus({ nodeId }: { nodeId: LabNodeId | null }) {
  const { fitView } = useReactFlow()
  const reduced = useReducedMotion() === true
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
        duration: reduced ? 0 : 320,
        padding: 32,
        maxZoom: 1.05,
      })
    }, 50)
    return () => window.clearTimeout(timer)
  }, [nodeId, fitView, reduced])

  return null
}

/**
 * 不用 fitView 的内部画布尺寸：懒加载或检查器布局未稳定时会拿到旧宽高。
 * 直接按容器和节点实际尺寸计算视口，容器尺寸变化时重新适配。
 */
function WorkflowCanvasInner({ restored }: { restored: boolean }) {
  const state = useLabFlowStore()
  const resetNonce = useLabFlowStore((value) => value.resetNonce)
  const [positions, setPositions] = useState<Record<LabNodeId, XYPosition>>(loadPositions)
  const [entranceKey, setEntranceKey] = useState(() => (shouldPlayEntrance(restored, entrancePlayed) ? 1 : 0))
  const [handoffAt, setHandoffAt] = useState<Record<string, number>>({})
  const positionsRef = useRef(positions)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const firstFit = useRef(true)
  const lastResetNonce = useRef(resetNonce)
  const prevStatuses = useRef<Record<LabNodeId, LabNodeStatus> | null>(null)
  const { setViewport } = useReactFlow()
  const reduced = useReducedMotion() === true
  const setViewportRef = useRef(setViewport)
  setViewportRef.current = setViewport
  // 小屏不强行全图 fitView（会被压到 0.4 倍以下），先让用户看清前几个节点。
  const isDesktop = useMemo(() => window.matchMedia('(min-width: 1024px)').matches, [])

  useEffect(() => {
    entrancePlayed = true
  }, [])

  useEffect(() => {
    if (resetNonce === lastResetNonce.current) return
    lastResetNonce.current = resetNonce
    setEntranceKey((value) => value + 1)
  }, [resetNonce])

  // 自定义边可能随 edges 重建而重挂载，交接光点改由画布记录时间戳，边只负责按剩余时长显示。
  useEffect(() => {
    const next = {} as Record<LabNodeId, LabNodeStatus>
    for (const id of LAB_NODE_IDS) next[id] = state.flow.nodes[id].status
    const prev = prevStatuses.current
    prevStatuses.current = next
    if (!prev) return

    let updates: Record<string, number> | null = null
    for (const edge of LAB_EDGES) {
      if (prev[edge.target] !== 'running' && next[edge.target] === 'running') {
        updates ??= {}
        updates[edge.id] = Date.now()
      }
    }
    if (updates) setHandoffAt((current) => ({ ...current, ...updates }))
  }, [state.flow.nodes])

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
      const viewport = {
        x: (width - boundsWidth * zoom) / 2 - minX * zoom,
        y: (height - boundsHeight * zoom) / 2 - minY * zoom,
        zoom,
      }
      if (firstFit.current) {
        firstFit.current = false
        setViewportRef.current(viewport, { duration: reduced ? 0 : 450 })
        return
      }
      setViewportRef.current(viewport)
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
  }, [isDesktop, reduced])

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
          entranceKey,
          entranceDelay: definition.index * MOTION.stagger,
        }
        return {
          id: definition.id,
          type: 'lab',
          position: positions[definition.id] ?? definition.position,
          selected: state.flow.selected === definition.id,
          data,
        }
      }),
    [state, positions, entranceKey],
  )

  const edges = useMemo<Edge<LabEdgeData>[]>(
    () =>
      LAB_EDGES.map((edge, index) => {
        const sourceStatus = state.flow.nodes[edge.source].status
        const targetStatus = state.flow.nodes[edge.target].status
        const visual = edgeVisual(sourceStatus, targetStatus)
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          type: 'lab',
          data: {
            sourceStatus,
            targetStatus,
            index,
            entranceKey,
            entranceDelay: 0.1 + index * MOTION.stagger,
            handoffAt: handoffAt[edge.id] ?? null,
            stroke: visual.stroke,
            width: visual.width,
          },
          style: {
            stroke: visual.stroke,
            strokeWidth: visual.width,
            transition: 'stroke 200ms ease, stroke-width 200ms ease',
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 16,
            height: 16,
            color: visual.stroke,
          },
        }
      }),
    [state.flow.nodes, entranceKey, handoffAt],
  )

  return (
    <div ref={containerRef} className="h-full w-full">
      <ReactFlow<LabFlowNode, Edge<LabEdgeData>>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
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
          fitViewOptions={{ padding: 24, maxZoom: 1.1, minZoom: 0.3, duration: reduced ? 0 : 320 }}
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

export function WorkflowCanvas({ restored }: { restored: boolean }) {
  return (
    <ReactFlowProvider>
      <WorkflowCanvasInner restored={restored} />
    </ReactFlowProvider>
  )
}
