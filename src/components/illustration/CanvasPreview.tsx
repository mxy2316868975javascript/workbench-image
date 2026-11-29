/** 成品预览画布：把 DrawOp 按比例画到 canvas，不生成中间 PNG。 */
import { useEffect, useRef, useState } from 'react'
import type { DrawOp } from '../../lib/illustration/render/ops'
import { paintOps, type ImageResolver } from '../../lib/illustration/render/paint'

export interface CanvasPreviewProps {
  ops: DrawOp[]
  width: number
  height: number
  /** backing size 缩放；默认 0.5，1080×1440 → 540×720 */
  scale?: number
  resolveImage?: ImageResolver
  fontFamily?: string
  className?: string
  label?: string
}

export function CanvasPreview({
  ops,
  width,
  height,
  scale = 0.5,
  resolveImage,
  fontFamily,
  className,
  label,
}: CanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState<string>()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      setError('浏览器不支持 Canvas')
      return
    }
    let cancelled = false
    const targetWidth = Math.max(1, Math.round(width * scale))
    const targetHeight = Math.max(1, Math.round(height * scale))
    if (canvas.width !== targetWidth) canvas.width = targetWidth
    if (canvas.height !== targetHeight) canvas.height = targetHeight
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, targetWidth, targetHeight)
    void paintOps(ctx, ops, { scale, resolveImage, fontFamily })
      .then(() => {
        if (!cancelled) setError(undefined)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [ops, width, height, scale, resolveImage, fontFamily])

  return (
    <div className={className}>
      <canvas ref={canvasRef} role="img" aria-label={label ?? '成品预览'} className="h-auto w-full rounded-md" />
      {error && <div className="mt-1 text-[10px] leading-relaxed text-danger">{error}</div>}
    </div>
  )
}
