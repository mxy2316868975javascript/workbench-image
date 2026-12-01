import { type ReactNode, useEffect, useRef } from 'react'
import { Badge, type BadgeTone, Button } from '@/components/ui'
import { cn } from '@/lib/cn'

export type ScriptStepStatus = 'idle' | 'editing' | 'review' | 'running' | 'done'
export const STEP_STATUS: Record<ScriptStepStatus, { label: string; tone: BadgeTone }> = {
  idle: { label: '未填写', tone: 'muted' },
  editing: { label: '未填完', tone: 'muted' },
  review: { label: '待复核', tone: 'warn' },
  running: { label: '生成中', tone: 'accent' },
  done: { label: '已完成', tone: 'success' },
}

interface ScriptStepProps {
  index: number
  title: string
  description: string
  status: ScriptStepStatus
  isNext: boolean
  error?: string
  reviewMessage?: string
  hasData: boolean
  canGenerate: boolean
  canConfirm: boolean
  configured: boolean
  busy: boolean
  onManual: () => void
  onGenerate: () => void
  onConfirm: () => void
  children: ReactNode
}

export function ScriptStep({
  index,
  title,
  description,
  status,
  isNext,
  error,
  reviewMessage,
  hasData,
  canGenerate,
  canConfirm,
  configured,
  busy,
  onManual,
  onGenerate,
  onConfirm,
  children,
}: ScriptStepProps) {
  const editor = useRef<HTMLFieldSetElement>(null)
  const focusManual = useRef(false)
  useEffect(() => {
    if (!hasData || !focusManual.current) return
    focusManual.current = false
    editor.current?.querySelector<HTMLElement>('input, textarea, select')?.focus()
  }, [hasData])
  return (
    <section
      aria-labelledby={`comic-step-${index}`}
      className={cn('min-w-0 rounded-2xl border bg-panel p-5', isNext ? 'border-accent/55' : 'border-line')}
    >
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-ink-3">{index}</span>
          <h2 id={`comic-step-${index}`} className="text-sm font-semibold text-ink">
            {title}
          </h2>
          <Badge tone={STEP_STATUS[status].tone}>{STEP_STATUS[status].label}</Badge>
        </div>
        <p className="mt-1 text-xs text-ink-3">{description}</p>
      </header>
      {reviewMessage ? (
        <p className="mt-3 rounded-lg border border-line bg-subtle p-3 text-xs text-ink-2">{reviewMessage}</p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 whitespace-pre-wrap text-xs text-danger">
          生成失败：{error}
        </p>
      ) : null}
      {hasData ? (
        <fieldset ref={editor} disabled={busy} className="mt-4 min-w-0">
          {children}
        </fieldset>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {!hasData ? (
          <Button
            className="min-h-11"
            variant={isNext ? 'primary' : 'secondary'}
            disabled={busy}
            onClick={() => {
              focusManual.current = true
              onManual()
            }}
          >
            手动填写
          </Button>
        ) : null}
        {reviewMessage ? (
          <Button
            className="min-h-11"
            variant={isNext ? 'primary' : 'secondary'}
            disabled={busy || !canConfirm}
            onClick={onConfirm}
          >
            保留现稿
          </Button>
        ) : null}
        {configured || status === 'running' ? (
          <Button
            className="min-h-11"
            variant="secondary"
            disabled={busy || !canGenerate}
            loading={status === 'running'}
            onClick={onGenerate}
          >
            {hasData ? '重新生成此步' : '生成此步'}
          </Button>
        ) : null}
      </div>
    </section>
  )
}
