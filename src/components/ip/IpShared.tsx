/** IP 工坊共用 UI 片段。 */
import { AlertTriangle, CheckCircle2, ChevronDown, Circle, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge, Button } from '../ui'
import type { IpAssetQa, IpQaCheckResult } from '../../lib/ip-studio/types'

export function StageCard({
  title,
  description,
  actions,
  children,
  className = '',
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-xl border border-line bg-panel p-3 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          {description && <p className="mt-1 text-[11px] leading-relaxed text-ink-3">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  )
}

export function GateList({ errors }: { errors: string[] }) {
  if (errors.length === 0) {
    return (
      <div className="flex items-start gap-1.5 rounded-lg bg-success-soft px-2.5 py-2 text-[11px] leading-relaxed text-success">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>门禁已满足，可以继续。</span>
      </div>
    )
  }
  return (
    <div className="rounded-lg bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangle className="h-3.5 w-3.5" /> 还差这些条件
      </div>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
    </div>
  )
}

export function PromptPreview({ prompt, negativePrompt }: { prompt: string; negativePrompt?: string }) {
  if (!prompt.trim()) return null
  return (
    <details className="rounded-lg border border-line bg-subtle/20 px-2.5 py-2">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-[11px] font-medium text-ink-2">
        <ChevronDown className="h-3.5 w-3.5" /> 查看五段式 Prompt
      </summary>
      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-panel p-2 text-[10px] leading-relaxed text-ink-2">
        {prompt}
      </pre>
      {negativePrompt && (
        <p className="mt-1.5 text-[10px] leading-relaxed text-ink-3">negative_prompt：{negativePrompt}</p>
      )}
    </details>
  )
}

const QA_LABELS: Array<[keyof Omit<IpAssetQa, 'notes'>, string]> = [
  ['anchor', '人物锚点'],
  ['styleRules', '风格规则'],
  ['framing', '裁切/完整肢体'],
  ['noText', '无文字水印'],
  ['facts', '尺寸/格式'],
  ['alpha', '透明通道'],
]

function QaStateIcon({ value }: { value: IpQaCheckResult }) {
  if (value === 'pass') return <CheckCircle2 className="h-3.5 w-3.5 text-success" />
  if (value === 'fail') return <XCircle className="h-3.5 w-3.5 text-danger" />
  return <Circle className="h-3.5 w-3.5 text-ink-3" />
}

export function QaChecklist({
  qa,
  onChange,
  disabled = false,
}: {
  qa: IpAssetQa
  onChange: (qa: IpAssetQa) => void
  disabled?: boolean
}) {
  return (
    <div className="space-y-1.5">
      {QA_LABELS.map(([key, label]) => {
        const value = qa[key]
        return (
          <div key={key} className="flex items-center justify-between gap-2 rounded-lg bg-subtle/30 px-2 py-1.5">
            <span className="flex items-center gap-1.5 text-[11px] text-ink-2">
              <QaStateIcon value={value} /> {label}
            </span>
            <div className="flex gap-1">
              <Button
                size="xs"
                variant={value === 'pending' ? 'subtle' : 'ghost'}
                disabled={disabled}
                onClick={() => onChange({ ...qa, [key]: 'pending' })}
              >
                待定
              </Button>
              <Button
                size="xs"
                variant={value === 'pass' ? 'primary' : 'ghost'}
                disabled={disabled}
                onClick={() => onChange({ ...qa, [key]: 'pass' })}
              >
                通过
              </Button>
              <Button
                size="xs"
                variant={value === 'fail' ? 'danger' : 'ghost'}
                disabled={disabled}
                onClick={() => onChange({ ...qa, [key]: 'fail' })}
              >
                失败
              </Button>
            </div>
          </div>
        )
      })}
      <textarea
        value={qa.notes}
        onChange={(event) => onChange({ ...qa, notes: event.target.value })}
        placeholder="QA 备注：失败项、下一步只改什么"
        className="min-h-14 w-full resize-y p-2 text-[11px] leading-relaxed"
        disabled={disabled}
      />
    </div>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'pass' || status === 'accepted' || status === 'qa_passed'
      ? 'success'
      : status === 'fail' || status === 'rework' || status === 'failed'
        ? 'danger'
        : status === 'draft' || status === 'pending'
          ? 'warn'
          : 'muted'
  return <Badge tone={tone}>{status}</Badge>
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[11px] leading-relaxed text-ink-3">
      {children}
    </div>
  )
}
