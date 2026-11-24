import { useCallback, useEffect, useRef, useState } from 'react'
import type { Point } from './geometry'
import { clampPosition, defaultPosition, parseStoredPosition } from './geometry'

const STORAGE_MARGIN = 8

/**
 * 悬浮按钮位置：初始化读 localStorage，拖动后写回，窗口缩放时约束回视口。
 * 存储或读取失败时退化为内存位置，不影响渲染。
 */
export function useFloatingPosition(storageKey: string, size: number) {
  const [position, setPositionState] = useState<Point>(() => {
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    try {
      const stored = parseStoredPosition(localStorage.getItem(storageKey))
      return stored ? clampPosition(stored, viewport, size, STORAGE_MARGIN) : defaultPosition(viewport, size)
    } catch {
      return defaultPosition(viewport, size)
    }
  })

  const positionRef = useRef(position)
  positionRef.current = position

  const setPosition = useCallback((next: Point) => {
    positionRef.current = next
    setPositionState(next)
  }, [])

  const persist = useCallback(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(positionRef.current))
    } catch {
      /* 隐私模式或配额不足：位置仅保留在内存 */
    }
  }, [storageKey])

  useEffect(() => {
    const onResize = () => {
      const next = clampPosition(
        positionRef.current,
        { width: window.innerWidth, height: window.innerHeight },
        size,
        STORAGE_MARGIN,
      )
      if (next.x === positionRef.current.x && next.y === positionRef.current.y) return
      setPosition(next)
      persist()
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [persist, setPosition, size])

  return { position, positionRef, setPosition, persist }
}
