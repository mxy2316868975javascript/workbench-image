import type { ReactNode } from 'react'
import { Badge, type BadgeTone, Button } from '@/components/ui'
import { cn } from '@/lib/cn'

export type ScriptStepStatus = 'idle' | 'running' | 'done' | 'error'

const STATUS_LABELS: Record<ScriptStepStatus, { label: string; tone: BadgeTone }> = {
  idle: { label: '未生成', tone: 'muted' },
  running: { label: '生成中', tone: 'accent' },
  done: { label: '已生成', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
}

interface ScriptStepProps {
  index: number
  title: string
  description: string
  status: ScriptStepStatus
  error: string | null
  hasData: boolean
  canGenerate: boolean
  disabled: boolean
  onGenerate: () => void
  children: ReactNode
}

export function ScriptStep({
  index,
  title,
  description,
  status,
  error,
  hasData,
  canGenerate,
  disabled,
  onGenerate,
  children,
}: ScriptStepProps) {
  const statusMeta = STATUS_LABELS[status]

  return (
    <section className="rounded-xl border border-line bg-panel p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
              hasData ? 'bg-accent-soft text-accent' : 'bg-subtle text-ink-3',
            )}
          >
            {index}
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">{title}</h2>
              <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            </div>
            <p className="text-[11px] leading-5 text-ink-3">{description}</p>
          </div>
        </div>

        <Button
          size="sm"
          variant={hasData ? 'secondary' : 'primary'}
          onClick={onGenerate}
          loading={status === 'running'}
          disabled={!canGenerate || disabled}
        >
          {hasData ? '重新生成' : '生成'}
        </Button>
      </header>

      {error ? (
        <p className="mt-3 whitespace-pre-wrap rounded-lg border border-line bg-danger-soft px-3 py-2 text-[11px] leading-5 text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-4">{children}</div>

      {!hasData && status === 'idle' ? (
        <p className="mt-3 rounded-lg border border-dashed border-line bg-subtle/30 px-3 py-2 text-[11px] text-ink-3">
          还没有内容。生成后可在这里逐项修改。
        </p>
      ) : null}
    </section>
  )
}
