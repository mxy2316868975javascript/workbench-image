import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import {
  WORKFLOW_TONE_FILL,
  WORKFLOW_TONE_MARKER,
  type WorkflowStatusKey,
  workflowStatusVisual,
} from './WorkflowStatus'
import './workflow-inspector.css'

export interface SubstepTimelineItem {
  id: string
  label: string
  status: WorkflowStatusKey
  done?: number | null
  total?: number | null
  detail?: string | null
  /** 右侧的耗时或计数，由调用方决定是否显示。 */
  trailing?: ReactNode
}

function labelTone(status: WorkflowStatusKey): string {
  if (status === 'error') return 'text-danger'
  if (status === 'pending' || status === 'idle' || status === 'skipped' || status === 'canceled') return 'text-ink-3'
  return 'text-ink-2'
}

function railTone(status: WorkflowStatusKey): string {
  if (status === 'success') return 'is-done'
  if (status === 'running') return 'is-running'
  return ''
}

/**
 * 子步骤时间线：轴固定在 20px 标记列的正中，线从标记底边一直落到下一行标记顶边。
 * 不再用 top-5 / left-[9px] 这类手调值，避免高亮段和圆点错位。
 */
export function SubstepTimeline({ items, className }: { items: SubstepTimelineItem[]; className?: string }) {
  if (items.length === 0) {
    return <p className="text-[13px] leading-5 text-ink-3">这个节点没有子步骤。</p>
  }

  return (
    <ol className={cn('wf-substeps', className)} aria-live="polite">
      {items.map((item, index) => {
        const last = index === items.length - 1
        const visual = workflowStatusVisual(item.status)
        const Icon = visual.icon
        const total = item.total ?? null
        const hasTotal = total !== null && total > 0
        const percent = hasTotal ? Math.min(100, Math.round(((item.done ?? 0) / total) * 100)) : null

        return (
          <li key={item.id} className="wf-substep">
            <div className="wf-substep__axis">
              {!last ? <span aria-hidden="true" className={cn('wf-substep__rail', railTone(item.status))} /> : null}
              <span
                className={cn('wf-substep__marker', WORKFLOW_TONE_MARKER[visual.tone], visual.spin && 'is-running')}
              >
                {item.status === 'pending' || item.status === 'idle' ? (
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ink-3" />
                ) : (
                  <Icon aria-hidden="true" className={cn('h-3 w-3', visual.spin && 'animate-spin')} strokeWidth={2.1} />
                )}
              </span>
            </div>

            <div className={cn('wf-substep__body', !last && 'pb-3.5')}>
              <div className="flex items-start justify-between gap-2">
                <p className={cn('text-[13px] font-medium leading-5', labelTone(item.status))}>{item.label}</p>
                {item.trailing ? (
                  <span className="shrink-0 font-mono text-[12px] leading-5 tabular-nums text-ink-3">
                    {item.trailing}
                  </span>
                ) : null}
              </div>

              {hasTotal ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-subtle">
                    <span
                      className={cn(
                        'block h-full rounded-full transition-[width] duration-300 ease-out',
                        WORKFLOW_TONE_FILL[visual.tone],
                      )}
                      style={{ width: `${percent ?? 0}%` }}
                    />
                  </span>
                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-3">
                    {item.done ?? 0}/{total}
                  </span>
                </div>
              ) : null}

              {item.detail ? (
                <p
                  className={cn(
                    'mt-1 whitespace-pre-wrap break-words text-[12px] leading-5',
                    item.status === 'error' ? 'text-danger' : 'text-ink-3',
                  )}
                >
                  {item.detail}
                </p>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
