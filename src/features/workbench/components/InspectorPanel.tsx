import { CheckCircle2, FileText, ImageIcon, Layers, type LucideIcon, Type } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { ContentPagePlan, ContentPost, ContentScript, PanelSpec, QARecord, TextBlock } from '@/lib/content/types'
import type { WorkbenchTab } from '../contracts'
import { PAGE_ROLE_META } from './PageSequence'
import { QAChecklist } from './QAChecklist'
import { PlanStep } from './steps/PlanStep'
import { ScriptStep } from './steps/ScriptStep'
import { SpecStep } from './steps/SpecStep'
import { TextStep } from './steps/TextStep'

const TABS: Array<{ id: WorkbenchTab; label: string; icon: LucideIcon }> = [
  { id: 'script', label: '剧本', icon: FileText },
  { id: 'page', label: '页面', icon: Layers },
  { id: 'spec', label: '画面', icon: ImageIcon },
  { id: 'text', label: '文字', icon: Type },
  { id: 'qa', label: 'QA', icon: CheckCircle2 },
]

export interface InspectorPanelProps {
  post: ContentPost
  activeTab: WorkbenchTab
  selectedPageId: string | null
  selectedPanelId: string | null
  qa: QARecord | null
  qaRunning?: boolean
  onTabChange: (tab: WorkbenchTab) => void
  onUpdateScript: (patch: Partial<ContentScript>) => void
  onUpdatePagePlan: (pageId: string, patch: Partial<ContentPagePlan>) => void
  onUpdatePanelSpec: (pageId: string, panelId: string, patch: Partial<PanelSpec>) => void
  onUpdateTextBlock: (pageId: string, blockId: string, patch: Partial<TextBlock>) => void
  onRunQA: () => void
  onChangeQA: (qa: QARecord) => void
}

export function InspectorPanel({
  post,
  activeTab,
  selectedPageId,
  selectedPanelId,
  qa,
  qaRunning = false,
  onTabChange,
  onUpdateScript,
  onUpdatePagePlan,
  onUpdatePanelSpec,
  onUpdateTextBlock,
  onRunQA,
  onChangeQA,
}: InspectorPanelProps) {
  const orderedPages = [...post.pages].sort((left, right) => left.order - right.order)
  const page = orderedPages.find((item) => item.id === selectedPageId) ?? orderedPages[0] ?? null
  const panel = page?.panels.find((item) => item.id === selectedPanelId) ?? page?.panels[0] ?? null
  const plan = page ? (post.pagePlan.find((item) => item.pageId === page.id) ?? null) : null
  const panelIndex = page && panel ? page.panels.findIndex((item) => item.id === panel.id) : -1

  return (
    <section aria-label="检查器" className="flex min-h-0 flex-col lg:h-full">
      <header className="shrink-0 border-b border-line bg-panel/80 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">检查器</span>
          {page ? (
            <span className="truncate text-[11px] text-ink-3">
              第 {page.order + 1} 页 · {PAGE_ROLE_META[page.role].label}
              {panel ? ` · 格 ${panelIndex + 1}` : ''}
            </span>
          ) : null}
        </div>

        <div
          role="tablist"
          aria-label="检查器标签"
          className="mt-2 flex gap-1 overflow-x-auto rounded-xl border border-line bg-bg/60 p-1"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon
            const selected = tab.id === activeTab
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium transition-colors lg:min-h-8',
                  selected ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            )
          })}
        </div>
      </header>

      <div
        role="tabpanel"
        aria-label={TABS.find((tab) => tab.id === activeTab)?.label}
        className="px-3 py-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
      >
        {activeTab === 'script' ? <ScriptStep script={post.script} onChange={onUpdateScript} /> : null}

        {activeTab === 'page' ? (
          <PlanStep plan={plan} page={page} onChange={(patch) => page && onUpdatePagePlan(page.id, patch)} />
        ) : null}

        {activeTab === 'spec' ? (
          <SpecStep
            panel={panel}
            panelLabel={panelIndex >= 0 ? `格 ${panelIndex + 1}` : '当前画面'}
            onChange={(patch) => {
              if (page && panel) onUpdatePanelSpec(page.id, panel.id, patch)
            }}
          />
        ) : null}

        {activeTab === 'text' ? (
          page ? (
            <TextStep
              blocks={page.textBlocks}
              panels={page.panels}
              selectedPanelId={panel?.id ?? null}
              onChange={(blockId, patch) => onUpdateTextBlock(page.id, blockId, patch)}
            />
          ) : (
            <EmptyState
              icon={<Type className="h-5 w-5" />}
              title="先选择一页"
              description="页面序列里还没有可编辑的文字块。"
            />
          )
        ) : null}

        {activeTab === 'qa' ? (
          qa ? (
            <QAChecklist qa={qa} onChange={onChangeQA} onRunAuto={onRunQA} disabled={qaRunning} />
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-panel/60 px-4 py-8 text-center">
              <CheckCircle2 className="h-6 w-6 text-ink-3" />
              <p className="text-xs font-semibold text-ink">还没有 QA 记录</p>
              <p className="text-[11px] leading-5 text-ink-3">
                先运行自动检查，再逐项完成人工自检。高严重级别不通过会阻止导出。
              </p>
              <Button size="sm" loading={qaRunning} onClick={onRunQA}>
                运行 QA 自动检查
              </Button>
            </div>
          )
        ) : null}
      </div>
    </section>
  )
}
