import { RefreshCw } from 'lucide-react'
import { Badge, Button, Textarea } from '@/components/ui'
import type { NoteSegment } from '@/lib/noteContent'

export function SegmentRow({
  segment,
  disabled,
  onChange,
}: {
  segment: NoteSegment
  disabled?: boolean
  onChange: (patch: Partial<Pick<NoteSegment, 'text' | 'selected'>>) => void
}) {
  return (
    <div className="rounded-xl border border-line bg-panel p-2.5">
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-2 h-4 w-4 shrink-0"
          checked={segment.selected}
          disabled={disabled}
          onChange={(event) => onChange({ selected: event.target.checked })}
          aria-label="使用这段文案"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={segment.source === 'ocr' ? 'accent' : segment.source === 'caption' ? 'muted' : 'success'}>
              {segment.source === 'ocr' ? '图片文字' : segment.source === 'caption' ? '说明文案' : '手动'}
            </Badge>
            <span className="text-[10px] text-ink-3">{segment.kind}</span>
            {segment.text !== segment.originalText ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-1.5 text-[10px]"
                disabled={disabled}
                onClick={() => onChange({ text: segment.originalText })}
                leftIcon={<RefreshCw className="h-3 w-3" />}
              >
                恢复原句
              </Button>
            ) : null}
          </div>
          <Textarea
            className="min-h-12 text-xs leading-5"
            value={segment.text}
            disabled={disabled}
            onChange={(event) => onChange({ text: event.target.value })}
            aria-label="文案片段"
          />
        </div>
      </div>
    </div>
  )
}
