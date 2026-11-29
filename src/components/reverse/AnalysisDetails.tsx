import type { ReverseAnalysis } from '../../lib/types'

export function AnalysisDetails({ analysis, title = '结构化分析' }: { analysis?: ReverseAnalysis; title?: string }) {
  if (!analysis) return null
  const rows = [
    ['主体', analysis.subject],
    ['构图', analysis.composition],
    ['镜头', analysis.lens],
    ['空间', analysis.depth],
    ['风格', analysis.style],
    ['光线', analysis.lighting],
    ['色彩', analysis.color],
    ['材质', analysis.texture],
    ['情绪', analysis.mood],
    ['后期', analysis.postprocess],
    ['文字', analysis.text],
    ['负面', analysis.negative],
  ] as const
  const anchors = analysis.anchors
  const visible = rows.filter(([, value]) => value)
  if (visible.length === 0 && anchors.length === 0) return null
  return (
    <details className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2">
      <summary className="cursor-pointer text-[11px] font-medium text-ink-2">
        {anchors.length > 0 ? `${title} · ${anchors.length} 个锚点` : title}
      </summary>
      {anchors.length > 0 ? (
        <div className="mt-2">
          <div className="text-[11px] text-ink-3">锚点</div>
          <ol className="ml-4 mt-1 list-decimal space-y-0.5 text-[11px] leading-relaxed text-ink-2">
            {anchors.map((anchor) => (
              <li key={anchor}>{anchor}</li>
            ))}
          </ol>
        </div>
      ) : null}
      {visible.length > 0 ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px] leading-relaxed">
          {visible.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-3">{label}</dt>
              <dd className="min-w-0 text-ink-2">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </details>
  )
}
