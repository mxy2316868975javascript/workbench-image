import { ChevronDown } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { cn } from '@/lib/cn'
import './workflow-inspector.css'

export type WorkflowInspectorTone = 'default' | 'warn' | 'danger' | 'success'

const TONE_BAR: Record<WorkflowInspectorTone, string> = {
  default: 'bg-accent/55',
  warn: 'bg-warn',
  danger: 'bg-danger',
  success: 'bg-success',
}

const TONE_TITLE: Record<WorkflowInspectorTone, string> = {
  default: 'text-ink',
  warn: 'text-warn',
  danger: 'text-danger',
  success: 'text-success',
}

const TONE_META: Record<WorkflowInspectorTone, string> = {
  default: 'text-ink-3',
  warn: 'text-warn/80',
  danger: 'text-danger/80',
  success: 'text-success/80',
}

export interface WorkflowInspectorSectionProps {
  title: string
  /** 标题右侧的计数或耗时。 */
  meta?: ReactNode
  /** 自定义右侧操作，优先于 meta。 */
  action?: ReactNode
  /** 标题右侧显示折叠按钮；默认展开。 */
  collapsible?: boolean
  defaultOpen?: boolean
  /** 语义状态：警告、失败、校对通过等。 */
  tone?: WorkflowInspectorTone
  /** 折叠内容区的高度限制，例如 max-h-64 overflow-y-auto。 */
  maxHeightClassName?: string
  className?: string
  children: ReactNode
}

export function WorkflowInspectorSection({
  title,
  meta,
  action,
  collapsible = false,
  defaultOpen = true,
  tone = 'default',
  maxHeightClassName,
  className,
  children,
}: WorkflowInspectorSectionProps) {
  const [open, setOpen] = useState(defaultOpen)
  const contentId = useId()

  const heading = (
    <>
      <span aria-hidden="true" className={cn('h-3.5 w-[3px] shrink-0 rounded-full', TONE_BAR[tone])} />
      <h3 className={cn('min-w-0 truncate text-[13px] font-semibold leading-5', TONE_TITLE[tone])}>{title}</h3>
      {meta && !action ? (
        <span className={cn('shrink-0 font-mono text-[12px] leading-5 tabular-nums', TONE_META[tone])}>{meta}</span>
      ) : null}
    </>
  )

  return (
    <section className={className}>
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
        {collapsible ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={contentId}
            title={open ? '收起' : '展开'}
            onClick={() => setOpen((value) => !value)}
            className="flex min-h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            {heading}
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink">
              <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
            </span>
          </button>
        ) : (
          <div className="flex min-h-7 min-w-0 flex-1 items-center gap-2">{heading}</div>
        )}
        {action ? <div className="flex shrink-0 items-center gap-1.5">{action}</div> : null}
      </div>
      {collapsible && !open ? null : (
        <div id={contentId} className={cn('mt-3', maxHeightClassName)}>
          {children}
        </div>
      )}
    </section>
  )
}
