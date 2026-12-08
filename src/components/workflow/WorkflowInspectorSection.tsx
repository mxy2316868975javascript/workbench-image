import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import './workflow-inspector.css'

export interface WorkflowInspectorSectionProps {
  title: string
  /** 标题右侧的计数或耗时。 */
  meta?: ReactNode
  /** 自定义右侧操作，优先于 meta。 */
  action?: ReactNode
  bordered?: boolean
  className?: string
  children: ReactNode
}

export function WorkflowInspectorSection({
  title,
  meta,
  action,
  bordered = false,
  className,
  children,
}: WorkflowInspectorSectionProps) {
  return (
    <section className={cn(bordered && 'wf-inspector-section--bordered', className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">{title}</h3>
        {action ?? (meta ? <span className="font-mono text-[10px] tabular-nums text-ink-3">{meta}</span> : null)}
      </div>
      <div className="mt-2.5">{children}</div>
    </section>
  )
}
