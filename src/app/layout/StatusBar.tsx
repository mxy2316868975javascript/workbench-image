import { ChevronDown, ChevronUp } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { APP_VERSION } from '@/lib/env'
import { describeActivity } from '@/lib/model-activity'
import { useActivityStore } from '@/store/activityStore'
import { TONE_DOT } from './ActivityPanel'

export function StatusBar() {
  const { pathname } = useLocation()
  const imageOk = isEndpointConfigured(ENDPOINTS.image)
  const textOk = isEndpointConfigured(ENDPOINTS.text)
  const open = useActivityStore((state) => state.open)
  const toggle = useActivityStore((state) => state.toggle)
  const entries = useActivityStore((state) => state.entries)
  const unread = useActivityStore((state) => state.unread)

  const latest = entries[0]
  const summary = latest ? describeActivity(latest) : null

  const isPerler = pathname.startsWith('/perler')
  const showImageOnly = pathname.startsWith('/characters') || pathname.startsWith('/draw') || isPerler

  return (
    <footer className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-line bg-panel/95 px-3 text-[11px] text-ink-3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="activity-panel"
        title="展开调用记录"
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-hover hover:text-ink-2"
      >
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', summary ? TONE_DOT[summary.tone] : 'bg-ink-3/40')} />
        <span className="truncate">{summary ? summary.text : '就绪 · 等待任务'}</span>
        {unread > 0 ? (
          <span className="shrink-0 rounded bg-accent-soft px-1 text-[10px] font-medium text-accent">{unread}</span>
        ) : null}
        {open ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronUp className="h-3 w-3 shrink-0" />}
      </button>

      <div className="flex shrink-0 items-center gap-3">
        {isPerler ? (
          <span className="flex items-center gap-1.5" title="拼豆图纸完全在本机生成，不调用模型">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            <span className="text-ink-2">本地处理</span>
          </span>
        ) : (
          <span className="flex items-center gap-1.5" title={ENDPOINTS.image.baseUrl || '图片端点未配置'}>
            <span className={cn('h-1.5 w-1.5 rounded-full', imageOk ? 'bg-success' : 'bg-warn')} />
            <span className="max-w-36 truncate text-ink-2">{ENDPOINTS.image.model || '图片模型未配'}</span>
          </span>
        )}

        {!showImageOnly ? (
          <span className="hidden items-center gap-1.5 sm:flex" title={ENDPOINTS.text.baseUrl || '文本端点未配置'}>
            <span className={cn('h-1.5 w-1.5 rounded-full', textOk ? 'bg-success' : 'bg-warn')} />
            <span className="max-w-36 truncate text-ink-2">{ENDPOINTS.text.model || '文本模型未配'}</span>
          </span>
        ) : null}

        <span className="hidden font-mono text-[10px] text-ink-3/80 sm:inline">v{APP_VERSION}</span>
      </div>
    </footer>
  )
}
