/** 空态上传区：整块可点击，也支持拖拽；粘贴由页面统一处理。 */
import { ImageUp, Loader2 } from 'lucide-react'
import { type DragEvent, useRef, useState } from 'react'
import { cn } from '@/lib/cn'

interface UploadDropzoneProps {
  busy: boolean
  onFile: (file: File) => void
}

export function UploadDropzone({ busy, onFile }: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const depthRef = useRef(0)
  const [dragging, setDragging] = useState(false)

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    depthRef.current = 0
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) onFile(file)
  }

  return (
    <div className="flex h-full items-center justify-center p-4 sm:p-8">
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragEnter={(event) => {
          event.preventDefault()
          if (busy) return
          depthRef.current += 1
          setDragging(true)
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          event.preventDefault()
          depthRef.current = Math.max(0, depthRef.current - 1)
          if (depthRef.current === 0) setDragging(false)
        }}
        onDrop={handleDrop}
        className={cn(
          'relative flex w-full max-w-xl cursor-pointer flex-col items-center gap-4 rounded-3xl border border-dashed px-6 py-12 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-wait',
          dragging ? 'border-accent bg-accent-soft/40' : 'border-line bg-panel/50',
        )}
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-subtle text-accent">
          {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImageUp className="h-6 w-6" />}
        </span>
        <span className="block space-y-1.5">
          <span className="block text-base font-semibold text-ink">
            {busy ? '正在生成图纸…' : '拖入一张图片，生成拼豆图纸'}
          </span>
          <span className="block max-w-sm text-xs leading-5 text-ink-3">
            支持 PNG / JPG / WebP，文件不超过 12MB。图片只在本机处理，不会上传。
          </span>
        </span>
        <span className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-on-accent shadow-xs">
            选择图片
          </span>
          <span className="text-[11px] text-ink-3">或直接按 Ctrl / ⌘ + V 粘贴</span>
        </span>
        <span className="block text-[11px] text-ink-3">默认 64 × 64、36 色；生成后可以继续调网格和色板。</span>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
    </div>
  )
}
