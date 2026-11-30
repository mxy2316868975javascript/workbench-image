import { Badge, Input, Textarea } from '@/components/ui'
import type { PagePlanItem, StoryboardPage, StoryboardPanel } from '@/lib/comic'

interface StoryboardEditorProps {
  storyboard: StoryboardPage[]
  pagePlan: PagePlanItem[]
  onChange: (storyboard: StoryboardPage[]) => void
}

interface PanelFieldsProps {
  pageIndex: number
  panelIndex: number
  panel: StoryboardPanel
  onPatch: (patch: Partial<StoryboardPanel>) => void
}

function PanelFields({ pageIndex, panelIndex, panel, onPatch }: PanelFieldsProps) {
  return (
    <div className="rounded-md border border-line bg-panel p-2.5">
      <div className="flex items-center gap-2">
        <Badge tone="muted">第 {panelIndex + 1} 格</Badge>
        <Input
          className="h-8 flex-1"
          aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格标题`}
          value={panel.headline}
          onChange={(event) => onPatch({ headline: event.target.value })}
          placeholder="他会想给你[[买衣服]]"
        />
      </div>
      <Textarea
        className="mt-2 min-h-16 text-xs"
        aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格画面`}
        value={panel.scene}
        onChange={(event) => onPatch({ scene: event.target.value })}
        placeholder="主体 + 动作 + 构图 + 情绪；不要写文字、对话气泡、水印"
      />
    </div>
  )
}

export function StoryboardEditor({ storyboard, pagePlan, onChange }: StoryboardEditorProps) {
  const updatePanel = (pageIndex: number, panelIndex: number, patch: Partial<StoryboardPanel>) => {
    onChange(
      storyboard.map((page, index) => {
        if (index !== pageIndex) return page
        const panels = [0, 1].map((slot) =>
          slot === panelIndex ? { ...page.panels[slot], ...patch } : page.panels[slot],
        )
        return { ...page, panels: panels as StoryboardPage['panels'] }
      }),
    )
  }

  return (
    <div className="space-y-3">
      {storyboard.map((page, pageIndex) => {
        const plan = pagePlan.find((item) => item.id === page.pageId)
        return (
          <div key={page.pageId} className="rounded-lg border border-line bg-subtle/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Badge>{pageIndex + 1}</Badge>
                <span className="truncate text-xs font-medium text-ink">{plan?.title || `第 ${pageIndex + 1} 页`}</span>
              </div>
              <span className="text-[11px] text-ink-3">2 格 · 标题后期叠加</span>
            </div>

            <div className="mt-2 space-y-2">
              <PanelFields
                key={`${page.pageId}-top`}
                pageIndex={pageIndex}
                panelIndex={0}
                panel={page.panels[0]}
                onPatch={(patch) => updatePanel(pageIndex, 0, patch)}
              />
              <PanelFields
                key={`${page.pageId}-bottom`}
                pageIndex={pageIndex}
                panelIndex={1}
                panel={page.panels[1]}
                onPatch={(patch) => updatePanel(pageIndex, 1, patch)}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
