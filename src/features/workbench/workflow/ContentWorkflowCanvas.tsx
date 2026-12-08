/**
 * 只读的图文工作流画布。节点和边来自 WorkflowDefinition，运行状态来自 WorkflowRun。
 * 画布不允许连线、重连或删除；节点可以拖动，但位置只保存在内存里，不影响定义。
 */

import {
  Background,
  BackgroundVariant,
  Controls,
  type NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type XYPosition,
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { workflowEdgeMarker, workflowEdgeStyle } from '@/components/workflow/edgeVisual'
import { WorkflowEdge } from '@/components/workflow/WorkflowEdge'
import { WorkflowMiniMap } from '@/components/workflow/WorkflowMiniMap'
import { cn } from '@/lib/cn'
import type { WorkflowDefinition, WorkflowNode, WorkflowRun } from '@/lib/content/types'
import { DEFAULT_CONTENT_WORKFLOW } from '@/lib/content/workflow/defaultWorkflow'
import {
  type ContentFlowNode,
  type ContentHandleSide,
  type ContentHandleSpec,
  ContentWorkflowNode,
  type ContentWorkflowNodeData,
} from './ContentWorkflowNode'
import { edgeTone } from './status'

export interface ContentWorkflowCanvasProps {
  /** 为空时回退到 DEFAULT_CONTENT_WORKFLOW。 */
  definition: WorkflowDefinition | null
  /** 为空时所有节点显示“未开始”。 */
  run: WorkflowRun | null
  selectedNodeId: string | null
  onSelectNode: (nodeId: string) => void
  className?: string
}

const NODE_TYPES = { content: ContentWorkflowNode }
const EDGE_TYPES = { workflow: WorkflowEdge }

interface NodeHandles {
  targets: ContentHandleSpec[]
  sources: ContentHandleSpec[]
}

function positionsFrom(definition: WorkflowDefinition): Record<string, XYPosition> {
  return Object.fromEntries(definition.nodes.map((node) => [node.id, { ...node.position }]))
}

function knownSide(value: string | null): ContentHandleSide | null {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left' ? value : null
}

/** 自定义 handle 名没有方位信息时，按上下游节点的相对位置推断。 */
function inferSide(source: WorkflowNode, target: WorkflowNode, kind: 'source' | 'target'): ContentHandleSide {
  const dx = target.position.x - source.position.x
  const dy = target.position.y - source.position.y
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (kind === 'source') return dx >= 0 ? 'right' : 'left'
    return dx >= 0 ? 'left' : 'right'
  }
  if (kind === 'source') return dy >= 0 ? 'bottom' : 'top'
  return dy >= 0 ? 'top' : 'bottom'
}

function collectHandles(definition: WorkflowDefinition): Map<string, NodeHandles> {
  const nodes = new Map(definition.nodes.map((node) => [node.id, node]))
  const result = new Map<string, NodeHandles>()

  const ensure = (nodeId: string): NodeHandles => {
    const existing = result.get(nodeId)
    if (existing) return existing
    const created: NodeHandles = { targets: [], sources: [] }
    result.set(nodeId, created)
    return created
  }

  const add = (list: ContentHandleSpec[], id: string | null, side: ContentHandleSide) => {
    const key = `${id ?? '__default__'}:${side}`
    if (list.some((handle) => `${handle.id ?? '__default__'}:${handle.side}` === key)) return
    list.push({ id, side })
  }

  for (const edge of definition.edges) {
    const source = nodes.get(edge.source)
    const target = nodes.get(edge.target)
    if (!source || !target) continue
    add(
      ensure(edge.source).sources,
      edge.sourceHandle,
      knownSide(edge.sourceHandle) ?? inferSide(source, target, 'source'),
    )
    add(
      ensure(edge.target).targets,
      edge.targetHandle,
      knownSide(edge.targetHandle) ?? inferSide(source, target, 'target'),
    )
  }

  return result
}

function FitOnDefinitionChange() {
  const { fitView } = useReactFlow()
  const nodesInitialized = useNodesInitialized()

  useEffect(() => {
    if (!nodesInitialized) return
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.2, minZoom: 0.28, maxZoom: 1.1, duration: 200 })
    }, 30)
    return () => window.clearTimeout(timer)
  }, [fitView, nodesInitialized])

  return null
}

function ContentWorkflowCanvasInner({
  definition,
  run,
  selectedNodeId,
  onSelectNode,
  className,
}: ContentWorkflowCanvasProps) {
  const activeDefinition = definition ?? DEFAULT_CONTENT_WORKFLOW
  const definitionKey = `${activeDefinition.id}@${activeDefinition.version}`
  const [positions, setPositions] = useState<Record<string, XYPosition>>(() => positionsFrom(activeDefinition))

  useEffect(() => {
    setPositions(positionsFrom(activeDefinition))
  }, [activeDefinition])

  const handleNodesChange = useCallback((changes: NodeChangeset<ContentFlowNode>) => {
    setPositions((previous) => {
      let next: Record<string, XYPosition> | null = null
      for (const change of changes.toArray()) {
        if (change.type !== 'position' || !change.position) continue
        next ??= { ...previous }
        next[change.id] = change.position
      }
      return next ?? previous
    })
  }, [])

  const handles = useMemo(() => collectHandles(activeDefinition), [activeDefinition])

  const nodes = useMemo<ContentFlowNode[]>(() => {
    return activeDefinition.nodes.map((node, index) => {
      const state = run?.nodeStates[node.id]
      const nodeHandles = handles.get(node.id)
      const data: ContentWorkflowNodeData = {
        nodeId: node.id,
        index: index + 1,
        nodeType: node.type,
        title: node.title,
        description: node.description,
        status: state?.status ?? 'idle',
        summary: state?.summary ?? '',
        error: state?.error ?? null,
        targetHandles: nodeHandles?.targets ?? [],
        sourceHandles: nodeHandles?.sources ?? [],
      }
      return {
        id: node.id,
        type: 'content',
        position: positions[node.id] ?? { ...node.position },
        selected: node.id === selectedNodeId,
        data,
      }
    })
  }, [activeDefinition, handles, positions, run, selectedNodeId])

  const edges = useMemo(
    () =>
      activeDefinition.edges.map((edge) => {
        const sourceStatus = run?.nodeStates[edge.source]?.status ?? 'idle'
        const targetStatus = run?.nodeStates[edge.target]?.status ?? 'idle'
        const tone = edgeTone(sourceStatus, targetStatus)
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          type: 'workflow',
          data: { tone, animated: tone === 'active' },
          style: workflowEdgeStyle(tone),
          markerEnd: workflowEdgeMarker(tone),
        }
      }),
    [activeDefinition, run],
  )

  return (
    <div className={cn('relative h-full w-full', className)}>
      <ReactFlow<ContentFlowNode>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={handleNodesChange}
        onNodeClick={(_, node) => onSelectNode(node.id)}
        nodesConnectable={false}
        edgesReconnectable={false}
        deleteKeyCode={null}
        multiSelectionKeyCode={null}
        minZoom={0.25}
        maxZoom={1.6}
        forceColorMode="dark"
        className="content-flow"
        aria-label="图文工作流画布"
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--border)" />
        <FitOnDefinitionChange key={definitionKey} />
        <Controls
          position="top-right"
          showInteractive={false}
          fitViewOptions={{ padding: 0.2, maxZoom: 1.1, minZoom: 0.28 }}
        />
        <WorkflowMiniMap statusOf={(node) => (node.data as ContentWorkflowNodeData).status} />
      </ReactFlow>

      {activeDefinition.nodes.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-6">
          <p className="rounded-xl border border-dashed border-line bg-panel/80 px-3 py-2 text-xs text-ink-3">
            工作流定义里没有节点
          </p>
        </div>
      ) : null}
    </div>
  )
}

export function ContentWorkflowCanvas(props: ContentWorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <ContentWorkflowCanvasInner {...props} />
    </ReactFlowProvider>
  )
}
