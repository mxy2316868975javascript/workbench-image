import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/cn'
import { ENDPOINTS } from '@/lib/endpoints'
import { APP_NAME, APP_VERSION, BUILD_MODE } from '@/lib/env'
import { describeActivity } from '@/lib/model-activity'
import { useActivityStore } from '@/store/activityStore'
import { TONE_DOT } from './ActivityPanel'

export function StatusBar() {
  const model = ENDPOINTS.image.model
  const open = useActivityStore((state) => state.open)
  const toggle = useActivityStore((state) => state.toggle)
  const entries = useActivityStore((state) => state.entries)
  const unread = useActivityStore((state) => state.unread)

  const latest = entries[0]
  const summary = latest ? describeActivity(latest) : null

  return (
    <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-line bg-panel px-3 text-[11px] text-ink-3">
      <span className="shrink-0">
        {APP_NAME} v{APP_VERSION}
      </span>

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="activity-panel"
        title="展开调用记录"
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-left transition-colors hover:bg-hover hover:text-ink-2"
      >
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', summary ? TONE_DOT[summary.tone] : 'bg-ink-3/40')} />
        <span className="truncate">{summary ? summary.text : '暂无调用记录'}</span>
        {unread > 0 ? (
          <span className="shrink-0 rounded bg-accent-soft px-1 text-[10px] text-accent">{unread}</span>
        ) : null}
        {open ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronUp className="h-3 w-3 shrink-0" />}
      </button>

      <div className="flex shrink-0 items-center gap-3">
        <span className="max-w-44 truncate">{model || '未配置图片模型'}</span>
        <span>{BUILD_MODE}</span>
      </div>
    </footer>
  )
}
