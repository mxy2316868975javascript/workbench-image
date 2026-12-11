import { Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, EmptyState } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { LinkAnalysis, LinkComment } from '@/lib/link/types'

type Tab = 'jokes' | 'categories' | 'top' | 'summary'

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'jokes', label: '笑点' },
  { key: 'categories', label: '分类' },
  { key: 'top', label: '热评' },
  { key: 'summary', label: '摘要' },
]

export function AnalysisPanels({ analysis, topComments }: { analysis: LinkAnalysis; topComments: LinkComment[] }) {
  const [tab, setTab] = useState<Tab>(analysis.jokePairs.length > 0 ? 'jokes' : 'categories')
  const activeCategories = useMemo(
    () => analysis.categories.filter((category) => category.count > 0),
    [analysis.categories],
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg border border-line bg-subtle/40 p-0.5">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                'cursor-pointer rounded-md px-2 py-1 text-[10px] font-medium transition-colors',
                tab === item.key ? 'bg-panel text-ink shadow-xs' : 'text-ink-3 hover:text-ink-2',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Badge tone={analysis.source === 'llm' ? 'accent' : 'muted'}>
          {analysis.source === 'llm' ? '模型分析' : '规则分析'}
        </Badge>
      </div>

      {tab === 'jokes' ? (
        analysis.jokePairs.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="h-6 w-6" />}
            title="没有拆出笑点"
            description="可能是配图下载失败、模型未配置，或正文不是谐音梗。可以重新抓取后再试。"
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-[10.5px]">
              <thead className="bg-subtle/50 text-ink-3">
                <tr>
                  <th className="px-2 py-1.5 font-medium">谜面/原文</th>
                  <th className="px-2 py-1.5 font-medium">谐音/答案</th>
                  <th className="px-2 py-1.5 font-medium">解释</th>
                </tr>
              </thead>
              <tbody>
                {analysis.jokePairs.map((pair) => (
                  <tr key={pair.punchline} className="border-t border-line/70 align-top">
                    <td className="px-2 py-1.5 text-ink-2">{pair.setup}</td>
                    <td className="px-2 py-1.5 font-medium text-ink">{pair.punchline}</td>
                    <td className="px-2 py-1.5 text-ink-3">{pair.mechanism || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {tab === 'categories' ? (
        activeCategories.length === 0 ? (
          <EmptyState title="还没有分类" description="评论抓取完成后会自动分类。" />
        ) : (
          <div className="space-y-1.5">
            {activeCategories.map((category) => (
              <div key={category.key} className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-ink">{category.label}</span>
                  <span className="font-mono text-[10px] tabular-nums text-ink-3">{category.count}</span>
                </div>
                {category.examples.length > 0 ? (
                  <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-ink-3">{category.examples.join(' / ')}</p>
                ) : null}
              </div>
            ))}
          </div>
        )
      ) : null}

      {tab === 'top' ? (
        topComments.length === 0 ? (
          <EmptyState title="还没有热评" description="抓取评论后按赞数排序显示。" />
        ) : (
          <div className="space-y-1.5">
            {topComments.slice(0, 10).map((comment, index) => (
              <div key={comment.id} className="rounded-lg border border-line bg-subtle/25 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] text-ink-3">#{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink">{comment.author}</span>
                  <span className="font-mono text-[10px] tabular-nums text-ink-3">赞 {comment.likeCount}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-4 text-ink-2">
                  {comment.content}
                </p>
              </div>
            ))}
          </div>
        )
      ) : null}

      {tab === 'summary' ? (
        <div className="space-y-2.5">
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
      ) : null}
    </div>
  )
}
