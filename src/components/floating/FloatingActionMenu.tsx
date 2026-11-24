/** 可拖动的圆形悬浮按钮 + 垂直式子菜单；不感知业务，菜单项由调用方注入。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Plus } from 'lucide-react'
import {
  DEFAULT_MARGIN,
  DRAG_THRESHOLD_MOUSE,
  DRAG_THRESHOLD_TOUCH,
  clampPosition,
  isDragGesture,
  resolveLabelSide,
  resolveStackDirection,
  stackGap,
  verticalOffsets,
} from './geometry'
import { useFloatingPosition } from './useFloatingPosition'
import type { FloatingActionItem } from './types'
import { hasOpenModal } from '../overlay'

const FAB_SIZE = 56
const ITEM_SIZE = 44

interface DragState {
  startX: number
  startY: number
  originX: number
  originY: number
  moved: boolean
  startedOpen: boolean
  pointerType: string
}

interface FloatingActionMenuProps {
  ariaLabel: string
  items: FloatingActionItem[]
  storageKey: string
  /** 菜单展开状态变化时上报，便于页面视图让出 Esc */
  onMenuOpenChange?: (open: boolean) => void
}

export function FloatingActionMenu({
  ariaLabel,
  items,
  storageKey,
  onMenuOpenChange,
}: FloatingActionMenuProps) {
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  const [open, setOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const fabRef = useRef<HTMLButtonElement>(null)
  const suppressClickRef = useRef(false)
  const dragRef = useRef<DragState | null>(null)
  const onMenuOpenChangeRef = useRef(onMenuOpenChange)
  onMenuOpenChangeRef.current = onMenuOpenChange
  const { position, positionRef, setPosition, persist } = useFloatingPosition(storageKey, FAB_SIZE)

  const updateOpen = useCallback((next: boolean) => {
    setOpen(next)
    onMenuOpenChangeRef.current?.(next)
  }, [])

  // 视口变化时重算展开方向与间距；位置约束由 useFloatingPosition 处理
  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // 点击菜单外部收起
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      updateOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, updateOpen])

  // Esc 收起；有 Modal 打开时整体让位
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || hasOpenModal()) return
      updateOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, updateOpen])

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    event.currentTarget.setPointerCapture(event.pointerId)
    suppressClickRef.current = false
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: positionRef.current.x,
      originY: positionRef.current.y,
      moved: false,
      startedOpen: open,
      pointerType: event.pointerType,
    }
    setDragging(true)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const threshold = drag.pointerType === 'touch' ? DRAG_THRESHOLD_TOUCH : DRAG_THRESHOLD_MOUSE
    if (!drag.moved) {
      if (!isDragGesture({ x: drag.startX, y: drag.startY }, { x: event.clientX, y: event.clientY }, threshold)) return
      drag.moved = true
      // 拖动一开始就收起菜单，避免手指拖动时子项跟着乱跑
      if (drag.startedOpen) updateOpen(false)
    }
    setPosition(
      clampPosition(
        {
          x: drag.originX + (event.clientX - drag.startX),
          y: drag.originY + (event.clientY - drag.startY),
        },
        { width: window.innerWidth, height: window.innerHeight },
        FAB_SIZE,
      ),
    )
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (!drag) return
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      /* 指针已释放 */
    }
    if (drag.moved) {
      // 拖动结束后浏览器仍会派发 click，抑制这次切换
      suppressClickRef.current = true
      persist()
    }
  }

  const onPointerCancel = () => {
    const drag = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (drag?.moved) persist()
  }

  const center = { x: position.x + FAB_SIZE / 2, y: position.y + FAB_SIZE / 2 }
  const direction = resolveStackDirection(position, FAB_SIZE, viewport)
  const labelSide = resolveLabelSide(center, viewport)
  // 可用高度从 FAB 中心算到对应视口边缘
  const available =
    direction === 1
      ? viewport.height - (position.y + FAB_SIZE / 2) - DEFAULT_MARGIN
      : position.y + FAB_SIZE / 2 - DEFAULT_MARGIN
  const gap = stackGap(available, items.length, ITEM_SIZE, FAB_SIZE)
  const offsets = verticalOffsets(items.length, direction, ITEM_SIZE, gap, FAB_SIZE)

  return (
    <div
      ref={rootRef}
      className="fixed z-30"
      style={{ left: position.x, top: position.y, width: FAB_SIZE, height: FAB_SIZE }}
    >
      {/* FAB 放在子项之前，保证 Tab 从触发按钮正向进入菜单；z-10 让子项从它背后弹出 */}
      <button
        ref={fabRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="true"
        title={ariaLabel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={() => {
          // 拖动后浏览器仍会派发 click，这里吞掉一次
          if (suppressClickRef.current) {
            suppressClickRef.current = false
            return
          }
          updateOpen(!open)
        }}
        className={`relative z-10 flex h-14 w-14 touch-none cursor-pointer select-none items-center justify-center rounded-full bg-accent text-white shadow-lg transition-[background-color,transform] motion-reduce:transition-none hover:bg-accent-strong ${
          dragging ? 'scale-105 cursor-grabbing' : ''
        }`}
        style={{ touchAction: 'none' }}
      >
        <Plus
          className={`h-6 w-6 transition-transform duration-200 motion-reduce:transition-none ${
            open ? 'rotate-45' : ''
          }`}
        />
      </button>

      {items.map((item, index) => {
        const offset = offsets[index] ?? { x: 0, y: 0 }
        return (
          <button
            key={item.id}
            type="button"
            aria-label={item.disabled && item.hint ? `${item.label}，${item.hint}` : item.label}
            aria-hidden={!open}
            aria-disabled={item.disabled || undefined}
            title={item.disabled ? (item.hint ?? item.label) : item.label}
            tabIndex={open ? 0 : -1}
            onClick={() => {
              if (item.disabled) return
              updateOpen(false)
              // 收起后子项不可见，把焦点还给 FAB，避免焦点停在 aria-hidden 元素里
              fabRef.current?.focus()
              item.onSelect()
            }}
            className={`absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border border-line bg-panel shadow-[var(--shadow)] transition-all duration-200 ease-out motion-reduce:transition-none ${
              item.disabled
                ? 'cursor-not-allowed text-ink-3'
                : 'cursor-pointer text-ink hover:bg-accent-soft hover:text-accent'
            } ${item.active ? 'ring-2 ring-accent' : ''}`}
            style={{
              width: ITEM_SIZE,
              height: ITEM_SIZE,
              marginLeft: -ITEM_SIZE / 2,
              marginTop: -ITEM_SIZE / 2,
              opacity: open ? 1 : 0,
              transform: open
                ? `translate(0px, ${offset.y}px) scale(1)`
                : 'translate(0px, 0px) scale(0.6)',
              transitionDelay: open ? `${index * 30}ms` : '0ms',
              pointerEvents: open ? 'auto' : 'none',
            }}
          >
            {item.icon}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-md bg-bg/90 px-2 py-0.5 text-[11px] leading-4 backdrop-blur-sm ${
                item.disabled ? 'text-ink-3' : 'text-ink-2'
              } ${labelSide === 1 ? 'left-full ml-3' : 'right-full mr-3'}`}
            >
              {item.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
