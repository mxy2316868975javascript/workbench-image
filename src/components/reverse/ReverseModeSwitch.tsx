import { Images, ScanSearch } from 'lucide-react'

export type ReverseMode = 'group' | 'per-image'

export function ReverseModeSwitch({
  mode,
  onChange,
}: {
  mode: ReverseMode
  onChange: (mode: ReverseMode) => void
}) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-subtle p-0.5">
      <button
        type="button"
        onClick={() => onChange('group')}
        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
          mode === 'group' ? 'bg-panel text-ink shadow-sm' : 'text-ink-3 hover:text-ink'
        }`}
      >
        <Images className="h-3.5 w-3.5" /> 组图策划
      </button>
      <button
        type="button"
        onClick={() => onChange('per-image')}
        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
          mode === 'per-image' ? 'bg-panel text-ink shadow-sm' : 'text-ink-3 hover:text-ink'
        }`}
      >
        <ScanSearch className="h-3.5 w-3.5" /> 逐张反推
      </button>
    </div>
  )
}
