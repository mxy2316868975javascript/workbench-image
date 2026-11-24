import type { ReverseAnalysis } from '../../lib/types'

export function AnalysisDetails({ analysis, title = '结构化分析' }: { analysis?: ReverseAnalysis; title?: string }) {
  if (!analysis) return null
  const rows = [
    ['主体', analysis.subject],
    ['风格', analysis.style],
    ['构图', analysis.composition],
    ['光线', analysis.lighting],
    ['色彩', analysis.color],
    ['文字', analysis.text],
    ['负面', analysis.negative],
  ] as const
  const visible = rows.filter(([, value]) => value)
  if (visible.length === 0) return null
  return (
    <details className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
      <summary className="cursor-pointer text-[11px] font-medium text-ink-2">{title}</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px] leading-relaxed">
        {visible.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-3">{label}</dt>
            <dd className="min-w-0 text-ink-2">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
