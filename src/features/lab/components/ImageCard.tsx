import { Badge } from '@/components/ui'
import type { NoteImageContent } from '@/lib/noteContent'

export function ImageCard({ image }: { image: NoteImageContent }) {
  return (
    <div className="flex gap-2 rounded-xl border border-line bg-panel p-2">
      <img src={image.dataUrl} alt="" className="h-24 w-16 shrink-0 rounded-lg border border-line object-cover" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="muted">图 {image.index + 1}</Badge>
          <span className="text-[10px] text-ink-3">
            {image.role} · {Math.round(image.confidence * 100)}%
          </span>
        </div>
        <p className="max-h-20 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-4 text-ink-2">
          {image.textBlocks.map((block) => block.text).join('\n') || '没有识别到文字'}
        </p>
        {image.description ? <p className="line-clamp-2 text-[10px] text-ink-3">{image.description}</p> : null}
      </div>
    </div>
  )
}
