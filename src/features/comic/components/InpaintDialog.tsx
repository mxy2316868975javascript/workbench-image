import { Eraser, Paintbrush, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Field, Modal, Textarea } from '@/components/ui'
import { loadImage } from '@/lib/image-data'

interface InpaintDialogProps {
  open: boolean
  src: string | null
  title: string
  onClose: () => void
  onApply: (maskDataUrl: string, prompt: string) => Promise<void> | void
}

const DEFAULT_PROMPT = '只重绘蒙版区域，保持角色特征、画风、构图和未蒙版区域不变。'

export function InpaintDialog({ open, src, title, onClose, onApply }: InpaintDialogProps) {
  const imageRef = useRef<HTMLImageElement | null>(null)
  const paintRef = useRef<HTMLCanvasElement | null>(null)
  const drawing = useRef(false)
  const [size, setSize] = useState(36)
  const [mode, setMode] = useState<'brush' | 'eraser'>('brush')
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !src) return
    let active = true
    setReady(false)
    setError('')
    setPrompt(DEFAULT_PROMPT)
    void loadImage(src)
      .then((image) => {
        if (!active) return
        imageRef.current = image
        const canvas = paintRef.current
        if (!canvas) return
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context = canvas.getContext('2d')
        context?.clearRect(0, 0, canvas.width, canvas.height)
        setReady(true)
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : '图片加载失败')
      })
    return () => {
      active = false
    }
  }, [open, src])

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = paintRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const canvas = paintRef.current
    const p = point(event)
    if (!canvas || !p) return
    const context = canvas.getContext('2d')
    if (!context) return
    context.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over'
    context.strokeStyle = '#ffffff'
    context.fillStyle = '#ffffff'
    context.lineWidth = size
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.lineTo(p.x, p.y)
    context.stroke()
    context.beginPath()
    context.arc(p.x, p.y, size / 2, 0, Math.PI * 2)
    context.fill()
    context.beginPath()
    context.moveTo(p.x, p.y)
  }

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ready) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drawing.current = true
    const canvas = paintRef.current
    const p = point(event)
    if (!canvas || !p) return
    const context = canvas.getContext('2d')
    if (!context) return
    context.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over'
    context.strokeStyle = '#ffffff'
    context.fillStyle = '#ffffff'
    context.lineWidth = size
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    context.moveTo(p.x, p.y)
    context.arc(p.x, p.y, size / 2, 0, Math.PI * 2)
    context.fill()
    context.beginPath()
    context.moveTo(p.x, p.y)
  }

  const end = (event: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = false
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      /* 指针已释放 */
    }
  }

  const clear = () => {
    const canvas = paintRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
  }

  const apply = async () => {
    const paint = paintRef.current
    if (!paint || busy) return
    const mask = document.createElement('canvas')
    mask.width = paint.width
    mask.height = paint.height
    const context = mask.getContext('2d')
    if (!context) return
    context.fillStyle = '#000000'
    context.fillRect(0, 0, mask.width, mask.height)
    context.drawImage(paint, 0, 0)
    setBusy(true)
    setError('')
    try {
      await onApply(mask.toDataURL('image/png'), prompt.trim() || DEFAULT_PROMPT)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '局部重绘失败')
    } finally {
      setBusy(false)
    }
  }

  const image = imageRef.current

  return (
    <Modal
      open={open}
      title={`局部重绘 · ${title}`}
      onClose={onClose}
      widthClassName="max-w-4xl"
      closeDisabled={busy}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            取消
          </Button>
          <Button variant="primary" onClick={() => void apply()} loading={busy} disabled={!ready}>
            只重绘蒙版区域
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={mode === 'brush' ? 'primary' : 'secondary'}
            onClick={() => setMode('brush')}
            leftIcon={<Paintbrush className="h-3.5 w-3.5" />}
          >
            画笔
          </Button>
          <Button
            size="sm"
            variant={mode === 'eraser' ? 'primary' : 'secondary'}
            onClick={() => setMode('eraser')}
            leftIcon={<Eraser className="h-3.5 w-3.5" />}
          >
            橡皮
          </Button>
          <label className="flex items-center gap-2 text-xs text-ink-2">
            笔刷
            <input
              type="range"
              min={8}
              max={120}
              value={size}
              onChange={(event) => setSize(Number(event.target.value))}
              className="w-28"
            />
            <span className="font-mono text-ink-3">{size}</span>
          </label>
          <Button size="sm" variant="ghost" onClick={clear} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
            清空蒙版
          </Button>
        </div>

        {error ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
        ) : null}

        <div className="relative mx-auto max-h-[60vh] max-w-full overflow-hidden rounded-xl border border-line bg-bg">
          {image ? (
            <img
              src={image.src}
              alt="局部重绘底图"
              className="block max-h-[60vh] w-auto max-w-full select-none"
              draggable={false}
            />
          ) : (
            <div className="flex h-48 items-center justify-center text-xs text-ink-3">加载图片…</div>
          )}
          <canvas
            ref={paintRef}
            className="absolute inset-0 h-full w-full cursor-crosshair touch-none opacity-70"
            style={{ mixBlendMode: 'screen' }}
            onPointerDown={start}
            onPointerMove={draw}
            onPointerUp={end}
            onPointerCancel={end}
            onPointerLeave={end}
          />
        </div>
        <p className="text-[11px] leading-4 text-ink-3">
          在图上刷出要重绘的区域。白色蒙版会发给 /images/edits；只有 edits 模式支持蒙版。
        </p>

        <Field label="这次重绘要改什么" htmlFor="inpaint-prompt">
          <Textarea
            id="inpaint-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            className="min-h-16 text-xs"
          />
        </Field>
      </div>
    </Modal>
  )
}
