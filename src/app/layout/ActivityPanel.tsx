import { ChevronDown, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
import type { UsageDailyRecord } from '@/lib/db/types'
import { getUsage } from '@/lib/db/usage'
import { type ActivityTone, describeActivity } from '@/lib/model-activity'
import { useActivityStore } from '@/store/activityStore'

export const TONE_DOT: Record<ActivityTone, string> = {
  muted: 'bg-ink-3',
  accent: 'bg-accent',
  success: 'bg-success',
  danger: 'bg-danger',
  warn: 'bg-warn',
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false })
}

/** footer 上方的调用记录面板。高度固定，展开时才占位，避免主区反复跳动。 */
export function ActivityPanel() {
  const open = useActivityStore((state) => state.open)
  const entries = useActivityStore((state) => state.entries)
  const clear = useActivityStore((state) => state.clear)
  const close = useActivityStore((state) => state.close)
  const [usage, setUsage] = useState<UsageDailyRecord | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    void getUsage()
      .then((value) => {
        if (active) setUsage(value)
      })
      .catch((error) => console.warn('[用量] 读取失败', error))
    return () => {
      active = false
    }
  }, [open])

  const tokens = usage
    ? usage.chatPromptTokens + usage.chatCompletionTokens + usage.imageInputTokens + usage.imageOutputTokens
    : 0
  const reasoningTokens = usage?.chatReasoningTokens ?? 0

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, close])

  if (!open) return null

  return (
    <section id="activity-panel" aria-label="调用记录" className="shrink-0 border-t border-line bg-panel">
      <div className="flex h-8 items-center justify-between border-b border-line/60 bg-subtle/40 px-3 text-[11px] text-ink-2">
        <span className="font-medium">调用记录 · {entries.length}</span>
        {usage ? (
          <span className="hidden font-mono text-[10px] text-ink-3 sm:inline">
            今日 {usage.imageCount} 张 · {tokens} token
            {reasoningTokens > 0 ? `（其中思考 ${reasoningTokens}）` : ''} · {(usage.elapsedMs / 1000).toFixed(0)}s
          </span>
        ) : null}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={clear}
            disabled={entries.length === 0}
            className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Trash2 className="h-3 w-3" />
            清空
          </button>
          <button
            type="button"
            onClick={close}
            aria-label="收起调用记录"
            className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
          >
            <ChevronDown className="h-3 w-3" />
            收起
          </button>
        </div>
      </div>

      <div className="h-44 overflow-y-auto px-3 py-1">
        {entries.length === 0 ? (
          <p className="flex h-full items-center justify-center px-6 text-center text-xs text-ink-3">
            运行生图或分析任务后，这里按时间记录进度。
          </p>
        ) : (
          <ul>
            {entries.map((entry) => {
              const { text, meta, tone } = describeActivity(entry)
              return (
                <li
                  key={entry.id}
                  className="flex items-start gap-2.5 border-b border-line/40 py-1.5 text-[11px] leading-5 last:border-b-0"
                >
                  <span className={cn('mt-2 h-1.5 w-1.5 shrink-0 rounded-full', TONE_DOT[tone])} />
                  <span className="shrink-0 font-mono tabular-nums text-ink-3">{formatTime(entry.at)}</span>
                  <span className={cn('line-clamp-2 min-w-0 flex-1', tone === 'danger' ? 'text-danger' : 'text-ink-2')}>
                    {text}
                  </span>
                  {meta ? <span className="shrink-0 whitespace-nowrap font-mono text-ink-3">{meta}</span> : null}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
