import { cn } from '@/lib/cn'
import type { NoteCharacterCandidate, NoteImageContent } from '@/lib/noteContent'

export function CandidateCard({
  candidate,
  image,
  selected,
  disabled,
  onSelect,
}: {
  candidate: NoteCharacterCandidate
  image: NoteImageContent | null
  selected: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex gap-2 rounded-xl border p-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        selected ? 'border-accent bg-accent-soft' : 'border-line bg-panel hover:border-ink-3',
      )}
    >
      <span className="h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-subtle">
        {image ? (
          <img src={image.dataUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center text-[10px] text-ink-3">无图</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-ink">{candidate.name}</span>
        <span className="mt-0.5 block text-[10px] text-ink-3">
          {candidate.role === 'protagonist' ? '主角' : candidate.role === 'narrator' ? '旁白' : '配角'} ·{' '}
          {candidate.referenceImageIds.length} 张参考
        </span>
        <span className="mt-1 line-clamp-2 block text-[10px] text-ink-2">
          {candidate.description || '没有外观描述'}
        </span>
      </span>
    </button>
  )
}
