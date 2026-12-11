import { Badge } from '@/components/ui'
import type { LinkAnalysis } from '@/lib/link/types'

/** 内容分析面板：只展示摘要和观察。 */
export function AnalysisPanels({ analysis }: { analysis: LinkAnalysis }) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-ink-3">内容摘要</span>
        <Badge tone={analysis.source === 'llm' ? 'accent' : 'muted'}>
          {analysis.source === 'llm' ? '模型分析' : '规则分析'}
        </Badge>
      </div>
      <p className="whitespace-pre-wrap text-[11px] leading-5 text-ink-2">{analysis.summary}</p>
      {analysis.insights.length > 0 ? (
        <ul className="space-y-1">
          {analysis.insights.map((insight) => (
            <li key={insight} className="flex gap-1.5 text-[10.5px] leading-4 text-ink-2">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" />
              <span>{insight}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {analysis.model ? <p className="text-[9px] text-ink-3">模型：{analysis.model}</p> : null}
    </div>
  )
}
