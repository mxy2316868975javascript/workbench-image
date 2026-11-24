import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent, WheelEvent as ReactWheelEvent } from 'react'
import { clampScale, wheelScale } from './utils'

interface DragState {
  startX: number
  startY: number
  originX: number
  originY: number
}

export interface ZoomPan {
  scale: number
  offset: { x: number; y: number }
  dragging: boolean
  reset: () => void
  zoomBy: (factor: number) => void
  transformStyle: CSSProperties
  imageStyle: CSSProperties
  handlers: {
    onMouseDown: (event: ReactMouseEvent) => void
    onMouseMove: (event: ReactMouseEvent) => void
    onMouseUp: () => void
    onMouseLeave: () => void
    onWheel: (event: ReactWheelEvent) => void
  }
}

/**
 * 缩放/平移状态机。
 * 行为沿用原 Lightbox：范围 0.2–5，按钮 1.25 倍步进，拖拽时关闭过渡。
 * resetKey 变化（切图）时回到 1x 居中。
 */
export function useZoomPan(resetKey: string | undefined, enabled: boolean): ZoomPan {
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<DragState | null>(null)

  const reset = useCallback(() => {
    dragRef.current = null
    setDragging(false)
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [])

  useEffect(() => {
    reset()
  }, [resetKey, reset])

  const zoomBy = useCallback((factor: number) => {
    setScale((current) => clampScale(current * factor))
  }, [])

  // 图片区的按下事件始终阻止冒泡，避免点击图片时触发遮罩关闭
  const onMouseDown = (event: ReactMouseEvent) => {
    event.stopPropagation()
    if (!enabled) return
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    }
    setDragging(true)
  }

  const onMouseMove = (event: ReactMouseEvent) => {
    const drag = dragRef.current
    if (!drag) return
    setOffset({
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    })
  }

  const endDrag = () => {
    dragRef.current = null
    setDragging(false)
  }

  const onWheel = (event: ReactWheelEvent) => {
    if (!enabled) return
    event.preventDefault()
    setScale((current) => wheelScale(current, event.deltaY))
  }

  return {
    scale,
    offset,
    dragging,
    reset,
    zoomBy,
    transformStyle: {
      transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
      transition: dragging ? 'none' : 'transform 0.15s ease-out',
    },
    imageStyle: { cursor: enabled && scale > 1 ? 'grab' : 'default' },
    handlers: {
      onMouseDown,
      onMouseMove,
      onMouseUp: endDrag,
      onMouseLeave: endDrag,
      onWheel,
    },
  }
}
