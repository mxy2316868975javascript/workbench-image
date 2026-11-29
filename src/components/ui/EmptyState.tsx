import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line bg-subtle/40 px-6 py-10 text-center">
      {icon ? <div className="text-ink-3">{icon}</div> : null}
      <div className="space-y-1">
        <p className="text-sm font-medium text-ink">{title}</p>
        {description ? <p className="max-w-md text-xs leading-5 text-ink-3">{description}</p> : null}
      </div>
      {action}
    </div>
  )
}
