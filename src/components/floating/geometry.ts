/** 悬浮按钮的纯几何逻辑：位置约束、拖拽判定、垂直堆叠方向与间距。 */

export interface Point {
  x: number
  y: number
}

export interface Viewport {
  width: number
  height: number
}

/** 按钮与视口边缘的最小间距 */
export const DEFAULT_MARGIN = 8
/** 默认位置距视口右侧/底部的距离 */
export const DEFAULT_EDGE_GAP = 24
/** 默认位置额外上移，避开底部日志折叠条 */
export const DEFAULT_BOTTOM_OFFSET = 96
/** 鼠标拖动判定阈值（px） */
export const DRAG_THRESHOLD_MOUSE = 5
/** 触摸拖动判定阈值（px），比鼠标更大，减少误触 */
export const DRAG_THRESHOLD_TOUCH = 8
/** 垂直 Speed Dial 的期望间距 */
export const STACK_GAP = 12
/** 空间不足时的最小间距 */
export const STACK_GAP_MIN = 6

/** 把按钮左上角约束在视口内；视口小于按钮时贴左上角 */
export function clampPosition(
  position: Point,
  viewport: Viewport,
  size: number,
  margin = DEFAULT_MARGIN,
): Point {
  const maxX = Math.max(0, viewport.width - size - margin)
  const maxY = Math.max(0, viewport.height - size - margin)
  return {
    x: Math.min(maxX, Math.max(margin, position.x)),
    y: Math.min(maxY, Math.max(margin, position.y)),
  }
}

/** 默认位置：右下角，并额外让开底部日志栏 */
export function defaultPosition(viewport: Viewport, size: number): Point {
  return clampPosition(
    {
      x: viewport.width - size - DEFAULT_EDGE_GAP,
      y: viewport.height - size - DEFAULT_BOTTOM_OFFSET,
    },
    viewport,
    size,
  )
}

/** 位移是否达到拖拽阈值 */
export function isDragGesture(start: Point, current: Point, threshold: number): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) >= threshold
}

/** 垂直展开方向：比较 FAB 上下可用空间，选更大的一侧；默认右下角返回 -1（向上） */
export function resolveStackDirection(
  position: Point,
  size: number,
  viewport: Viewport,
): 1 | -1 {
  const up = position.y
  const down = viewport.height - (position.y + size)
  return down >= up ? 1 : -1
}

/** 标签放在靠屏幕中心的一侧：右半屏标签在左（-1），左半屏标签在右（1） */
export function resolveLabelSide(center: Point, viewport: Viewport): 1 | -1 {
  return center.x <= viewport.width / 2 ? 1 : -1
}

/** 垂直堆叠偏移；第 0 项离 FAB 最近，相邻中心距为 itemSize + gap */
export function verticalOffsets(
  count: number,
  direction: 1 | -1,
  itemSize: number,
  gap: number,
  size: number,
): Point[] {
  if (count <= 0) return []
  const first = size / 2 + gap + itemSize / 2
  const step = itemSize + gap
  return Array.from({ length: count }, (_, index) => ({
    x: 0,
    y: direction * (first + index * step),
  }))
}

/**
 * 按可用空间收缩间距。
 * 可用高度需要容纳：FAB 半径 + 间距 + count 个按钮 + (count-1) 个间距。
 */
export function stackGap(
  available: number,
  count: number,
  itemSize: number,
  size: number,
  preferred = STACK_GAP,
  min = STACK_GAP_MIN,
): number {
  if (count <= 0) return preferred
  const limit = (available - size / 2 - count * itemSize) / count
  return Math.max(min, Math.min(preferred, limit))
}

/** 解析 localStorage 中保存的位置；任何非法值返回 null */
export function parseStoredPosition(raw: string | null): Point | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown }
    if (typeof parsed?.x !== 'number' || typeof parsed?.y !== 'number') return null
    if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return null
    return { x: parsed.x, y: parsed.y }
  } catch {
    return null
  }
}
