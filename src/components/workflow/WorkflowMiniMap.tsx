import { MiniMap, type MiniMapNodeProps, type Node } from '@xyflow/react'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/cn'
import type { WorkflowStage } from './WorkflowStage'
import type { WorkflowStatusKey } from './WorkflowStatus'
import './workflow-minimap.css'

export interface WorkflowMiniMapProps {
  statusOf: (node: Node) => WorkflowStatusKey
  stageOf?: (node: Node) => WorkflowStage | undefined
  onNodeClick?: (id: string) => void
  className?: string
  style?: CSSProperties
}

/**
 * 缩略图里的节点不是状态色块，而是主节点卡的微缩版。
 * MiniMap 给的是流程坐标，所有细节按节点宽高比例计算，避免被缩放成 0.1px。
 */
function WorkflowMiniMapNode({ id, x, y, width, height, className, selected, onClick }: MiniMapNodeProps) {
  const radius = Math.min(width, height) * 0.18
  const strokeWidth = Math.max(4, width * 0.022)
  const ringOffset = Math.max(4, width * 0.04)
  const ringStrokeWidth = Math.max(4, width * 0.025)
  const railWidth = Math.max(8, width * 0.055)
  const lineHeight = Math.max(4, height * 0.07)
  const lineX = x + width * 0.16
  const lineWidth = width * 0.62
  const shortLineWidth = width * 0.46

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 缩略图节点响应点击选中对应工作流步骤
    <g
      className={cn('wf-mini', className, selected && 'is-selected')}
      onClick={onClick ? (event) => onClick(event, id) : undefined}
    >
      {selected ? (
        <rect
          className="wf-mini__ring"
          x={x - ringOffset}
          y={y - ringOffset}
          width={width + ringOffset * 2}
          height={height + ringOffset * 2}
          rx={radius + ringOffset}
          strokeWidth={ringStrokeWidth}
          shapeRendering="geometricPrecision"
        />
      ) : null}
      <rect
        className="wf-mini__card"
        x={x}
        y={y}
        width={width}
        height={height}
        rx={radius}
        strokeWidth={strokeWidth}
        shapeRendering="geometricPrecision"
      />
      <rect
        className="wf-mini__rail"
        x={x + width * 0.055}
        y={y + height * 0.16}
        width={railWidth}
        height={height * 0.68}
        rx={railWidth / 2}
        shapeRendering="geometricPrecision"
      />
      <rect
        className="wf-mini__line"
        x={lineX}
        y={y + height * 0.28}
        width={lineWidth}
        height={lineHeight}
        rx={lineHeight / 2}
        shapeRendering="geometricPrecision"
      />
      <rect
        className="wf-mini__line wf-mini__line--short"
        x={lineX}
        y={y + height * 0.52}
        width={shortLineWidth}
        height={lineHeight}
        rx={lineHeight / 2}
        shapeRendering="geometricPrecision"
      />
    </g>
  )
}

/** 三套画布共用的缩略图：圆角微缩卡 + 阶段填充 + 状态轨 + 选中环。 */
export function WorkflowMiniMap({ statusOf, stageOf, onNodeClick, className, style }: WorkflowMiniMapProps) {
  return (
    <MiniMap
      position="bottom-left"
      pannable
      zoomable
      ariaLabel="工作流缩略图"
      className={cn('workflow-minimap', className)}
      style={{ width: 160, height: 110, ...style }}
      nodeComponent={WorkflowMiniMapNode}
      onNodeClick={
        onNodeClick
          ? (event, node) => {
              event.stopPropagation()
              onNodeClick(node.id)
            }
          : undefined
      }
      nodeClassName={(node) => {
        const stage = stageOf?.(node)
        return cn(`wf-mini--${statusOf(node)}`, stage && `wf-mini--stage-${stage}`)
      }}
      maskColor="color-mix(in srgb, var(--bg) 55%, transparent)"
      maskStrokeColor="color-mix(in srgb, var(--text-1) 28%, transparent)"
      maskStrokeWidth={1}
    />
  )
}
