/** 对比舞台：原图与拼豆双层画布，默认 50% 滑动分割，拖动不重绘。 */
import { MoveHorizontal } from 'lucide-react'
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { drawBeadGrid, drawSourceCover, type PerlerResult, type PerlerWorkImage } from '@/lib/perler'

interface CompareStageProps {
  source: PerlerWorkImage
  result: PerlerResult
  split: number
  view: 'compare' | 'beads'
  showHoles: boolean
  cropScale: number
  onSplitChange: (value: number) => void
}

export function CompareStage({ source, result, split, view, showHoles, cropScale, onSplitChange }: CompareStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const originalRef = useRef<HTMLCanvasElement | null>(null)
  const beadRef = useRef<HTMLCanvasElement | null>(null)
  const draggingRef = useRef(false)
  const [size, setSize] = useState(480)
  const [dpr, setDpr] = useState(1)

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const measure = () => {
      const rect = element.getBoundingClientRect()
      const side = Math.floor(Math.max(120, Math.min(rect.width - 32, rect.height - 32)))
      setSize(side)
      setDpr(Math.min(2, window.devicePixelRatio || 1))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = originalRef.current
    if (!canvas) return
    const pixels = Math.max(1, Math.round(size * dpr))
    canvas.width = pixels
    canvas.height = pixels
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.clearRect(0, 0, size, size)
    drawSourceCover(context, source.canvas, source.width, source.height, 0, 0, size, size, cropScale)
  }, [source, size, dpr, cropScale])

  useEffect(() => {
    const canvas = beadRef.current
    if (!canvas) return
    const pixels = Math.max(1, Math.round(size * dpr))
    canvas.width = pixels
    canvas.height = pixels
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.fillStyle = '#101318'
    context.fillRect(0, 0, size, size)
    drawBeadGrid(context, result, size, { holes: showHoles })
  }, [result, size, dpr, showHoles])

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const element = wrapperRef.current
      if (!element) return
      const rect = element.getBoundingClientRect()
      onSplitChange(((clientX - rect.left) / Math.max(1, rect.width)) * 100)
    },
    [onSplitChange],
  )

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (view !== 'compare') return
    draggingRef.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    updateFromClientX(event.clientX)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    updateFromClientX(event.clientX)
  }

  const stopDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const nudge = (delta: number) => onSplitChange(Math.max(0, Math.min(100, split + delta)))

  return (
    <div ref={containerRef} className="grid h-full w-full place-items-center overflow-hidden bg-subtle/20 p-4">
      <div
        ref={wrapperRef}
        className="relative select-none overflow-hidden rounded-xl border border-line shadow-paper touch-none"
        style={{ width: size, height: size }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
      >
        <canvas ref={originalRef} className="absolute inset-0 h-full w-full" />
        <canvas
          ref={beadRef}
          className="absolute inset-0 h-full w-full"
          style={view === 'compare' ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined}
        />

        {view === 'compare' ? (
          <>
            <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-scrim/70 px-2 py-0.5 text-[11px] font-medium text-ink backdrop-blur-sm">
              原图
            </span>
            <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-scrim/70 px-2 py-0.5 text-[11px] font-medium text-ink backdrop-blur-sm">
              拼豆
            </span>

            <div
              className="pointer-events-none absolute inset-y-0 w-px bg-accent shadow-[0_0_0_0.5px_rgb(0_0_0_/_0.35)]"
              style={{ left: `${split}%` }}
            />
            <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${split}%` }}>
              <button
                type="button"
                role="slider"
                aria-label="原图与拼豆对比分割线"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(split)}
                aria-valuetext={`原图 ${Math.round(split)}%，拼豆 ${Math.round(100 - split)}%`}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft') {
                    event.preventDefault()
                    nudge(-2)
                  } else if (event.key === 'ArrowRight') {
                    event.preventDefault()
                    nudge(2)
                  } else if (event.key === 'Home') {
                    event.preventDefault()
                    onSplitChange(0)
                  } else if (event.key === 'End') {
                    event.preventDefault()
                    onSplitChange(100)
                  }
                }}
                className="flex h-9 w-9 cursor-ew-resize items-center justify-center rounded-full border-2 border-accent bg-panel text-accent shadow-paper outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <MoveHorizontal className="h-4 w-4" />
              </button>
            </div>

            <span className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-md bg-scrim/60 px-2 py-0.5 text-[10px] text-ink-2 backdrop-blur-sm">
              拖动分割线对比
            </span>
          </>
        ) : null}
      </div>
    </div>
  )
}
