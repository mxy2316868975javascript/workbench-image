import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import {
  WORKFLOW_TONE_SURFACE,
  WorkflowStatusChip,
  type WorkflowStatusKey,
  workflowStatusVisual,
} from './WorkflowStatus'
import './workflow-inspector.css'

export interface WorkflowInspectorHeaderProps {
  index: number
  title: string
  icon: LucideIcon
  status: WorkflowStatusKey
  statusLabel: string
  hint?: string | null
  /** 头部元信息：运行耗时、节点类型等。 */
  meta?: ReactNode
  className?: string
}

/** 三个检查器共用同一个头部：STEP 序号、图标底、标题、状态 chip、用途说明。 */
export function WorkflowInspectorHeader({
  index,
  title,
  icon: Icon,
  status,
  statusLabel,
  hint,
  meta,
  className,
}: WorkflowInspectorHeaderProps) {
  const tone = workflowStatusVisual(status).tone

  return (
    <header className={cn('wf-inspector-header', className)}>
      <div className="flex items-start gap-3">
        <span
          className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border', WORKFLOW_TONE_SURFACE[tone])}
        >
          <Icon aria-hidden="true" className="h-[17px] w-[17px]" strokeWidth={1.8} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex h-3.5 items-center gap-2 text-[10px] text-ink-3">
            <span className="font-mono uppercase tracking-[0.16em]">Step {String(index).padStart(2, '0')}</span>
            {meta ? (
              <>
                <span aria-hidden="true" className="h-px w-3 bg-line" />
                <span className="truncate font-mono tabular-nums">{meta}</span>
              </>
            ) : null}
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <h2 className="min-w-0 truncate text-[15px] font-semibold leading-5 text-ink">{title}</h2>
            <WorkflowStatusChip status={status} label={statusLabel} size="md" />
          </div>
        </div>
      </div>

      {hint ? <p className="mt-2 text-[11px] leading-5 text-ink-3">{hint}</p> : null}
    </header>
  )
}
