/** 图纸视图：按屏幕格子渲染，支持适应宽度和 50–200% 缩放、滚动查看。 */
import { Maximize2, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import { PATTERN_SCREEN_CELL, type PerlerResult, renderPatternSheet } from '@/lib/perler'

interface PatternSheetProps {
  result: PerlerResult
}

const MIN_ZOOM = 50
const MAX_ZOOM = 200
const STEP = 25

export function PatternSheet({ result }: PatternSheetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  // 大网格默认 100%：适应宽度后格子文字会小到看不清，施工时更需要逐格可读
  const [zoom, setZoom] = useState<'fit' | number>(result.grid > 64 ? 100 : 'fit')

  useEffect(() => {
    setZoom(result.grid > 64 ? 100 : 'fit')
  }, [result.grid])

  useEffect(() => {
    const node = renderPatternSheet(result, {
      cell: PATTERN_SCREEN_CELL,
      showCoords: true,
      showLegend: true,
    })
    node.style.display = 'block'
    node.style.height = 'auto'
    node.style.imageRendering = 'pixelated'
    setCanvas(node)
    return () => node.remove()
  }, [result])

  useEffect(() => {
    const container = containerRef.current
    if (!container || !canvas) return
    container.replaceChildren(canvas)
    container.scrollTop = 0
    container.scrollLeft = 0
    return () => canvas.remove()
  }, [canvas])

  useEffect(() => {
    if (!canvas) return
    if (zoom === 'fit') {
      canvas.style.width = '100%'
      canvas.style.maxWidth = '100%'
    } else {
      canvas.style.width = `${Math.round((canvas.width * zoom) / 100)}px`
      canvas.style.maxWidth = 'none'
    }
  }, [zoom, canvas])

  const changeZoom = (delta: number) => {
    const current = zoom === 'fit' ? 100 : zoom
    setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, current + delta)))
  }

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink">施工图纸</p>
          <p className="truncate text-[11px] text-ink-3">每格 1 颗豆，每 10 格粗线；导出时可勾选格内色号</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            size="sm"
            variant={zoom === 'fit' ? 'primary' : 'secondary'}
            leftIcon={<Maximize2 className="h-3.5 w-3.5" />}
            onClick={() => setZoom('fit')}
          >
            适应
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-label="缩小图纸"
            disabled={zoom !== 'fit' && zoom <= MIN_ZOOM}
            onClick={() => changeZoom(-STEP)}
          >
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className={cn('w-12 text-center text-[11px] tabular-nums', zoom === 'fit' ? 'text-ink-3' : 'text-ink')}>
            {zoom === 'fit' ? '适应' : `${zoom}%`}
          </span>
          <Button
            size="sm"
            variant="secondary"
            aria-label="放大图纸"
            disabled={zoom !== 'fit' && zoom >= MAX_ZOOM}
            onClick={() => changeZoom(STEP)}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div ref={containerRef} className="min-h-0 min-w-0 flex-1 overflow-auto bg-subtle/20 p-3 sm:p-4" />
    </div>
  )
}
