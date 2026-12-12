import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface PageHeaderProps {
  title: string
  icon?: ReactNode
  badges?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  /** 工具区与标题、操作并排在同一行 */
  inline?: boolean
  className?: string
}

/** 业务页统一页头：标题、图标、状态 Badge、右侧操作和第二行工具区。 */
export function PageHeader({
  title,
  icon,
  badges,
  description,
  actions,
  children,
  inline = false,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('shrink-0 border-b border-line bg-panel/80 px-4 py-2.5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {icon ? (
            <span
              aria-hidden="true"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-line bg-subtle text-accent"
            >
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <h1 className="truncate text-base font-semibold text-ink">{title}</h1>
              {badges}
            </div>
            {description ? <p className="mt-0.5 truncate text-[11px] text-ink-3">{description}</p> : null}
          </div>
        </div>
        {inline && children ? <div className="min-w-0 flex-1">{children}</div> : null}
        {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
      </div>
      {!inline && children ? <div className="mt-2">{children}</div> : null}
    </header>
  )
}
