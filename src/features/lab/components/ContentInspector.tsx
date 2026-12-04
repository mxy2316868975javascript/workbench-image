import { RefreshCw, TriangleAlert } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useLabFlowStore } from '../useLabFlowStore'
import { SegmentRow } from './SegmentRow'

export function ContentInspector() {
  const state = useLabFlowStore()
  const content = state.content
  const busy = Boolean(state.running)

  if (!content) {
    return (
      <p className="rounded-xl border border-dashed border-line p-4 text-center text-[11px] leading-5 text-ink-3">
        图文解析完成后，在这里勾选、修改文案片段。上游重新解析会重建这份内容。
      </p>
    )
  }

  const selected = content.segments.filter((segment) => segment.selected).length
  const selectedSegments = content.segments.filter((segment) => segment.selected)
  const unitCount =
    state.delivery === 'summary' && content.structure.keyPoints.length > 0
      ? content.structure.keyPoints.length
      : selectedSegments.length
  const oddMerge = unitCount > 1 && unitCount % 2 === 1

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={content.quality.usable ? 'success' : 'warn'}>
          {content.quality.usable ? `${content.quality.chars} 字` : '正文不足'}
        </Badge>
        <span className="text-[10px] text-ink-3">
          选中 {selected}/{content.segments.length} 段 · {content.quality.sentences} 句 · OCR{' '}
          {Math.round(content.quality.ocrCoverage * 100)}%
        </span>
      </div>

      {unitCount < 2 ? (
        <p className="rounded-lg border border-warn/35 bg-warn-soft px-3 py-2 text-[10px] leading-4 text-warn">
          至少需要两个内容单元，保证每页两格都有内容；现在只有 {unitCount} 个。
        </p>
      ) : oddMerge ? (
        <p className="rounded-lg border border-line bg-subtle/50 px-3 py-2 text-[10px] leading-4 text-ink-2">
          当前 {unitCount} 个内容单元为奇数，最后一段会和上一段并入同一格，避免画布出现空白格。
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || !state.note}
          onClick={state.restructure}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          按图片重新整理
        </Button>
      </div>

      {content.quality.warnings.length > 0 ? (
        <div className="rounded-xl border border-warn/35 bg-warn-soft p-2.5 text-[10px] leading-4 text-warn">
          <p className="flex items-center gap-1.5 font-medium">
            <TriangleAlert className="h-3.5 w-3.5" />
            内容提示
          </p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {content.quality.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {content.segments.map((segment) => (
          <SegmentRow
            key={segment.id}
            segment={segment}
            disabled={busy}
            onChange={(patch) => state.updateSegment(segment.id, patch)}
          />
        ))}
        {content.segments.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-4 text-center text-[11px] text-ink-3">
            没有识别到可用文案，请重新解析或使用手动文案。
          </p>
        ) : null}
      </div>

      {content.structure.sections.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[10px] font-medium text-ink-3">章节</p>
          <div className="flex flex-wrap gap-1.5">
            {content.structure.sections.slice(0, 12).map((section) => (
              <Badge key={section.id} tone="muted">
                {section.title}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      {content.structure.keyPoints.length > 0 ? (
        <div className="space-y-1">
          <p className="text-[10px] font-medium text-ink-3">要点</p>
          <ul className={cn('list-inside list-disc space-y-0.5 text-[10px] leading-4 text-ink-2')}>
            {content.structure.keyPoints.slice(0, 8).map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
