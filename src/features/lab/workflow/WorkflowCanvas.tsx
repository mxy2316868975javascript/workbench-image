import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  type EdgeTypes,
  MarkerType,
  MiniMap,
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

const LAYOUT_KEY = 'workbench-lab-flow-layout-v3'
const LEGACY_LAYOUT_KEY = 'workbench-lab-flow-layout-v2'

// v2 默认坐标：旧库若与这里完全一致，说明没拖过，升级时让位给新的宽松间距。
const LEGACY_DEFAULT_POSITIONS: Record<LabNodeId, XYPosition> = {
  source: { x: 0, y: 0 },
  vision: { x: 0, y: 172 },
  content: { x: 312, y: 172 },
  character: { x: 312, y: 344 },
  storyboard: { x: 624, y: 344 },
  save: { x: 624, y: 516 },
  done: { x: 312, y: 516 },
}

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

function readSavedPositions(
  key: string,
  fallback: Record<LabNodeId, XYPosition>,
): Record<LabNodeId, XYPosition> | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const record = parsed as Record<string, unknown>
    const positions = { ...fallback }
    for (const id of Object.keys(LAB_NODE_DEFINITIONS) as LabNodeId[]) {
      const point = record[id]
      if (isPosition(point)) positions[id] = { x: point.x, y: point.y }
    }
    return positions
  } catch {
    // 布局损坏时回退默认值，不阻塞页面。
    return null
  }
}

function loadPositions(): Record<LabNodeId, XYPosition> {
  const saved = readSavedPositions(LAYOUT_KEY, defaultPositions())
  if (saved) return saved

  const legacy = readSavedPositions(LEGACY_LAYOUT_KEY, LEGACY_DEFAULT_POSITIONS)
  if (!legacy) return defaultPositions()
  // 旧布局没动过就直接用新默认；拖拽过则尊重用户位置。
  const untouched = LAB_NODE_IDS.every(
    (id) => legacy[id].x === LEGACY_DEFAULT_POSITIONS[id].x && legacy[id].y === LEGACY_DEFAULT_POSITIONS[id].y,
  )
  return untouched ? defaultPositions() : legacy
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
  running: 'var(--info)',
  success: 'var(--success)',
  warning: 'var(--warn)',
  error: 'var(--danger)',
  skipped: 'var(--text-3)',
}

function edgeVisual(sourceStatus: LabNodeStatus, targetStatus: LabNodeStatus) {
  if (targetStatus === 'running') return { stroke: 'var(--info)', width: 1.6 }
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
  const [initialPositions] = useState(loadPositions)
  const [entranceKey, setEntranceKey] = useState(() => (shouldPlayEntrance(restored, entrancePlayed) ? 1 : 0))
  const [handoffAt, setHandoffAt] = useState<Record<string, number>>({})
  const containerRef = useRef<HTMLDivElement | null>(null)
  const firstFit = useRef(true)
  const lastResetNonce = useRef(resetNonce)
  const prevStatuses = useRef<Record<LabNodeId, LabNodeStatus> | null>(null)
  const { setViewport, getNodes, setNodes } = useReactFlow()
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
      const points = new Map(getNodes().map((node) => [node.id, node.position]))
      for (const card of cards) {
        const id = card.getAttribute('data-node-id')
        if (!id || !isLabNodeId(id)) continue
        const point = points.get(id)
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
  }, [isDesktop, reduced, getNodes])

  const handleDragStop = useCallback(() => {
    const next = {} as Record<LabNodeId, XYPosition>
    for (const node of getNodes()) {
      if (isLabNodeId(node.id)) next[node.id] = { ...node.position }
    }
    savePositions(next)
  }, [getNodes])

  const handleNodeClick = useCallback((_: unknown, node: LabFlowNode) => {
    if (isLabNodeId(node.id)) useLabFlowStore.getState().selectNode(node.id)
  }, [])

  // 摘要只随领域状态变化，不跟拖拽坐标绑定；避免每帧对 7 个节点重复计算 groupContentPages。
  const nodeSummaries = useMemo(() => {
    const entries = LAB_NODE_LIST.map((definition) => [definition.id, nodeSummary(state, definition.id)] as const)
    return Object.fromEntries(entries) as Record<LabNodeId, string>
  }, [state])

  const nodeData = useMemo(() => {
    const entries = LAB_NODE_LIST.map((definition) => {
      const node = state.flow.nodes[definition.id]
      const active = node.substeps.find((substep) => substep.status === 'running') ?? null
      const data: LabNodeData = {
        nodeId: definition.id,
        index: definition.index,
        title: definition.title,
        hint: definition.hint,
        icon: definition.icon,
        status: node.status,
        summary: nodeSummaries[definition.id],
        substep: active ? { label: active.label, done: active.done, total: active.total } : null,
        startedAt: node.startedAt,
        error: node.error,
        targetHandle: definition.handles.target,
        sourceHandle: definition.handles.source,
        entranceKey,
        entranceDelay: definition.index * MOTION.stagger,
      }
      return [definition.id, data] as const
    })
    return Object.fromEntries(entries) as Record<LabNodeId, LabNodeData>
  }, [state.flow.nodes, nodeSummaries, entranceKey])

  // 节点由 React Flow 自己持有，拖拽只更新内部坐标；只有领域数据变化时才同步回来。
  const [initialNodes] = useState<LabFlowNode[]>(() =>
    LAB_NODE_LIST.map((definition) => ({
      id: definition.id,
      type: 'lab',
      position: initialPositions[definition.id] ?? definition.position,
      selected: state.flow.selected === definition.id,
      data: nodeData[definition.id],
    })),
  )

  useEffect(() => {
    setNodes((current) => {
      let changed = false
      const next = current.map((node) => {
        if (!isLabNodeId(node.id)) return node
        const data = nodeData[node.id]
        const selected = state.flow.selected === node.id
        if (node.data === data && node.selected === selected) return node
        changed = true
        return { ...node, data, selected }
      })
      return changed ? next : current
    })
  }, [nodeData, state.flow.selected, setNodes])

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
        defaultNodes={initialNodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodeDragStop={handleDragStop}
        onNodeClick={handleNodeClick}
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
