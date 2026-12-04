import { Ban, CheckCircle2, Circle, type LucideIcon, Minus, RefreshCw, TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { Badge, type BadgeTone, Button, EmptyState } from '@/components/ui'
import { blocksExport, exportBlockers, setCheckStatus } from '@/lib/content/qa/checks'
import type { QACategory, QACheckStatus, QASeverity } from '@/lib/content/types'
import type { QAChecklistProps } from '../contracts'

const STATUS_META: Record<QACheckStatus, { label: string; tone: BadgeTone; Icon: LucideIcon; color: string }> = {
  passed: { label: '通过', tone: 'success', Icon: CheckCircle2, color: 'text-success' },
  failed: { label: '不通过', tone: 'danger', Icon: Ban, color: 'text-danger' },
  pending: { label: '待检', tone: 'warn', Icon: Circle, color: 'text-warn' },
  na: { label: '不适用', tone: 'muted', Icon: Minus, color: 'text-ink-3' },
}

const SEVERITY_META: Record<QASeverity, { label: string; tone: BadgeTone }> = {
  high: { label: '高', tone: 'danger' },
  medium: { label: '中', tone: 'warn' },
  low: { label: '低', tone: 'muted' },
}

const CATEGORY_LABELS: Record<QACategory, string> = {
  content: '内容',
  visual: '画面',
  layout: '排版',
  license: '授权',
  platform: '平台',
  duplicate: '重复',
}

const CATEGORY_ORDER: QACategory[] = ['content', 'visual', 'layout', 'license', 'platform', 'duplicate']

const MANUAL_ACTIONS: Array<{ status: QACheckStatus; label: string }> = [
  { status: 'passed', label: '通过' },
  { status: 'failed', label: '不通过' },
  { status: 'na', label: '不适用' },
]

/** QA 清单：自动检查只读，人工自检可勾选，高严重级别失败会明确提示阻断导出。 */
export function QAChecklist({ qa, onChange, onRunAuto, disabled = false }: QAChecklistProps) {
  const groups = useMemo(
    () =>
      CATEGORY_ORDER.map((category) => ({
        category,
        checks: qa.checks.filter((check) => check.category === category),
      })).filter((group) => group.checks.length > 0),
    [qa.checks],
  )
  const counts = useMemo(() => {
    let passed = 0
    let failed = 0
    let pending = 0
    for (const check of qa.checks) {
      if (check.status === 'passed') passed += 1
      else if (check.status === 'failed') failed += 1
      else if (check.status === 'pending') pending += 1
    }
    return { passed, failed, pending }
  }, [qa.checks])
  const blockers = useMemo(() => exportBlockers(qa), [qa])
  const overall = STATUS_META[qa.status === 'passed' ? 'passed' : qa.status === 'failed' ? 'failed' : 'pending']

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-panel p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">QA 清单</h2>
            <Badge tone={overall.tone}>{overall.label}</Badge>
            {blocksExport(qa) ? <Badge tone="danger">会阻止导出</Badge> : null}
          </div>
          <p className="mt-1 text-xs text-ink-3">
            通过 {counts.passed} · 不通过 {counts.failed} · 待检 {counts.pending}
          </p>
        </div>
        <Button size="sm" onClick={onRunAuto} disabled={disabled} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
          运行自动检查
        </Button>
      </header>

      {blockers.length > 0 ? (
        <div className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlert className="h-3.5 w-3.5" />
            高严重级别问题
          </p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {blockers.map((check) => (
              <li key={check.id}>
                {check.label}
                {check.detail ? `：${check.detail}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {qa.checks.length === 0 ? (
        <EmptyState
          title="还没有检查项"
          description="运行自动检查后，会按剧本、画面、排版、授权、标题和标签逐项给出结果。"
          action={
            <Button size="sm" onClick={onRunAuto} disabled={disabled} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
              运行自动检查
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.category}>
              <h3 className="mb-2 text-xs font-semibold text-ink-2">{CATEGORY_LABELS[group.category]}</h3>
              <ul className="space-y-2">
                {group.checks.map((check) => {
                  const meta = STATUS_META[check.status]
                  const severity = SEVERITY_META[check.severity]
                  return (
                    <li key={check.id} className="rounded-xl border border-line bg-subtle/40 px-3 py-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <meta.Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${meta.color}`} aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-medium text-ink">{check.label}</span>
                              <Badge tone={severity.tone}>{severity.label}</Badge>
                              <Badge tone="muted">{check.mode === 'manual' ? '人工' : '自动'}</Badge>
                            </div>
                            {check.detail ? (
                              <p className="mt-1 text-[11px] leading-4 text-ink-3">{check.detail}</p>
                            ) : null}
                          </div>
                        </div>

                        {check.mode === 'manual' ? (
                          <div className="flex flex-wrap gap-1">
                            {MANUAL_ACTIONS.map((action) => {
                              const selected = check.status === action.status
                              return (
                                <Button
                                  key={action.status}
                                  size="sm"
                                  variant={selected ? (action.status === 'failed' ? 'danger' : 'primary') : 'secondary'}
                                  className="min-h-8 px-2 text-[11px]"
                                  aria-label={`${check.label}：${action.label}`}
                                  aria-pressed={selected}
                                  disabled={disabled}
                                  onClick={() => onChange(setCheckStatus(qa, check.id, action.status))}
                                >
                                  {action.label}
                                </Button>
                              )
                            })}
                          </div>
                        ) : (
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] leading-4 text-ink-3">
        高严重级别不通过会阻止导出；人工项默认待检，勾选后写入当前 QA 记录。
      </p>
    </section>
  )
}
