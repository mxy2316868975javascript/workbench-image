import { Layers } from 'lucide-react'
import { Badge, type BadgeTone } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { ContentPage, ContentPost, PageRole, PanelImageStatus } from '@/lib/content/types'

type PageQaStatus = ContentPage['qaStatus']

export const PAGE_ROLE_META: Record<PageRole, { label: string; tone: BadgeTone }> = {
  cover: { label: '封面', tone: 'accent' },
  inner: { label: '内页', tone: 'muted' },
  ending: { label: '结尾', tone: 'success' },
}

export const PANEL_IMAGE_STATUS_META: Record<PanelImageStatus, { label: string; tone: BadgeTone }> = {
  empty: { label: '待生成', tone: 'muted' },
  generating: { label: '生成中', tone: 'accent' },
  ready: { label: '已就绪', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
}

export const PAGE_QA_STATUS_META: Record<PageQaStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: '待检查', tone: 'muted' },
  passed: { label: '已通过', tone: 'success' },
  failed: { label: '未通过', tone: 'danger' },
}

export interface PageSequenceProps {
  post: ContentPost
  selectedPageId: string | null
  onSelectPage: (pageId: string) => void
}

export function PageSequence({ post, selectedPageId, onSelectPage }: PageSequenceProps) {
  const pages = [...post.pages].sort((left, right) => left.order - right.order)

  return (
    <aside aria-label="页面序列" className="flex min-h-0 flex-col lg:h-full">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Layers className="h-3.5 w-3.5 text-ink-3" />
          页面序列
        </span>
        <Badge>{pages.length} 页</Badge>
      </header>

      {pages.length === 0 ? (
        <p className="m-3 rounded-xl border border-dashed border-line px-3 py-6 text-center text-[11px] text-ink-3">
          还没有页面。先在剧本和页面规划里确定要讲几页。
        </p>
      ) : (
        <div className="flex gap-2 overflow-x-auto p-3 lg:min-h-0 lg:flex-1 lg:block lg:space-y-2 lg:overflow-y-auto">
          {pages.map((page, index) => {
            const plan = post.pagePlan.find((item) => item.pageId === page.id)
            const roleMeta = PAGE_ROLE_META[page.role]
            const qaMeta = PAGE_QA_STATUS_META[page.qaStatus]
            const selected = page.id === selectedPageId

            return (
              <button
                key={page.id}
                type="button"
                onClick={() => onSelectPage(page.id)}
                aria-current={selected ? 'page' : undefined}
                className={cn(
                  'min-h-11 w-full min-w-[196px] cursor-pointer rounded-xl border p-2.5 text-left transition-colors lg:min-w-0',
                  selected
                    ? 'border-accent/55 bg-accent-soft/60'
                    : 'border-line bg-panel/70 hover:border-ink-3/40 hover:bg-hover',
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-ink">第 {index + 1} 页</span>
                  <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                </span>

                <span className="mt-1 block truncate text-xs text-ink-2" title={plan?.title}>
                  {plan?.title || '未命名页面'}
                </span>

                <span className="mt-2 grid grid-cols-2 gap-1">
                  {page.panels.map((panel, panelIndex) => {
                    const panelMeta = PANEL_IMAGE_STATUS_META[panel.status]
                    return (
                      <span
                        key={panel.id}
                        className={cn(
                          'truncate rounded-md border px-1.5 py-1 text-[10px]',
                          panel.status === 'ready'
                            ? 'border-success/35 bg-success-soft/60 text-success'
                            : panel.status === 'error'
                              ? 'border-danger/35 bg-danger-soft/60 text-danger'
                              : panel.status === 'generating'
                                ? 'border-accent/35 bg-accent-soft/60 text-accent'
                                : 'border-line bg-bg/60 text-ink-3',
                        )}
                      >
                        格 {panelIndex + 1} · {panelMeta.label}
                      </span>
                    )
                  })}
                </span>

                <span className="mt-2 flex items-center justify-between gap-2 text-[10px] text-ink-3">
                  <span>{page.textBlocks.length} 段文字</span>
                  <span
                    className={
                      page.qaStatus === 'passed'
                        ? 'text-success'
                        : page.qaStatus === 'failed'
                          ? 'text-danger'
                          : undefined
                    }
                  >
                    QA {qaMeta.label}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      <footer className="hidden shrink-0 border-t border-line px-3 py-2 text-[10px] leading-4 text-ink-3 lg:block">
        点击页面切换检查器。排序和增删页面在 Wave 2 接入。
      </footer>
    </aside>
  )
}
