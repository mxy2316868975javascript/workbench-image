import { ChevronDown } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { cn } from '@/lib/cn'
import './workflow-inspector.css'

export interface WorkflowInspectorSectionProps {
  title: string
  /** 标题右侧的计数或耗时。 */
  meta?: ReactNode
  /** 自定义右侧操作，优先于 meta。 */
  action?: ReactNode
  bordered?: boolean
  /** 标题右侧显示折叠按钮；默认展开。 */
  collapsible?: boolean
  defaultOpen?: boolean
  /** 折叠内容区的高度限制，例如 max-h-64 overflow-y-auto。 */
  maxHeightClassName?: string
  className?: string
  children: ReactNode
}

export function WorkflowInspectorSection({
  title,
  meta,
  action,
  bordered = false,
  collapsible = false,
  defaultOpen = true,
  maxHeightClassName,
  className,
  children,
}: WorkflowInspectorSectionProps) {
  const [open, setOpen] = useState(defaultOpen)
  const contentId = useId()

  return (
    <section className={cn(bordered && 'wf-inspector-section--bordered', className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">{title}</h3>
        <div className="flex items-center gap-1.5">
          {action ?? (meta ? <span className="font-mono text-[10px] tabular-nums text-ink-3">{meta}</span> : null)}
          {collapsible ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={contentId}
              aria-label={open ? '收起' : '展开'}
              onClick={() => setOpen((value) => !value)}
              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
            </button>
          ) : null}
        </div>
      </div>
      {collapsible && !open ? null : (
        <div id={contentId} className={cn('mt-2.5', maxHeightClassName)}>
          {children}
        </div>
      )}
    </section>
  )
}
