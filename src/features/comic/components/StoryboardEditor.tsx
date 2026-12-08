import { useCallback, useState } from 'react'
import { Badge, Button, Input, Modal, Textarea } from '@/components/ui'
import { createComicId, MAX_PAGES, type PagePlanItem, type StoryboardPage, type StoryboardPanel } from '@/lib/comic'
import { alignStoryboard, emptyStoryboardPage } from '@/lib/comicScriptState'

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
          className="min-h-11 flex-1"
          aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格标题`}
          maxLength={200}
          value={panel.headline}
          onChange={(event) => onPatch({ headline: event.target.value })}
          placeholder="他会想给你[[买衣服]]"
        />
      </div>
      <Textarea
        className="mt-2 min-h-16 text-xs"
        aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格画面`}
        maxLength={1200}
        value={panel.scene}
        onChange={(event) => onPatch({ scene: event.target.value })}
        placeholder="环境 + 情境；动作和表情填在下面"
      />
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <Textarea
          className="min-h-16 text-xs"
          aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格动作`}
          maxLength={300}
          value={panel.action}
          onChange={(event) => onPatch({ action: event.target.value })}
          placeholder="身体动作：重心、手、道具怎么互动"
        />
        <Input
          className="min-h-11 text-xs"
          aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格表情`}
          maxLength={200}
          value={panel.expression}
          onChange={(event) => onPatch({ expression: event.target.value })}
          placeholder="表情：眼睛、眉毛、嘴"
        />
        <Input
          className="min-h-11 text-xs"
          aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格景别`}
          maxLength={200}
          value={panel.shot}
          onChange={(event) => onPatch({ shot: event.target.value })}
          placeholder="景别/机位：3/4 侧中景"
        />
        <Input
          className="min-h-11 text-xs"
          aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格构图`}
          maxLength={300}
          value={panel.composition}
          onChange={(event) => onPatch({ composition: event.target.value })}
          placeholder="构图：主体位置、顶部留白"
        />
        <Input
          className="min-h-11 text-xs md:col-span-2"
          aria-label={`第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格道具`}
          maxLength={200}
          value={panel.props}
          onChange={(event) => onPatch({ props: event.target.value })}
          placeholder="本格道具：书、碗、扇子…"
        />
      </div>
    </div>
  )
}

export function StoryboardEditor({ storyboard, pagePlan, onChange }: StoryboardEditorProps) {
  const [confirmAlign, setConfirmAlign] = useState(false)
  const closeAlign = useCallback(() => setConfirmAlign(false), [])
  const mismatch =
    pagePlan.length > 0 &&
    (pagePlan.length !== storyboard.length || pagePlan.some((page, i) => page.id !== storyboard[i]?.pageId))
  const removed = storyboard.flatMap((page, i) => (pagePlan.some((p) => p.id === page.pageId) ? [] : [i + 1]))
  const align = () => {
    onChange(alignStoryboard(pagePlan, storyboard))
    closeAlign()
  }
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
      {mismatch && (
        <div className="rounded-lg border border-line p-3 text-xs text-ink-2">
          <p>分镜与当前规划的页数或顺序不一致。按规划调整会保留相同页面的两格内容。</p>
          <Button
            className="mt-2 min-h-11"
            size="sm"
            onClick={() => (removed.length ? setConfirmAlign(true) : align())}
          >
            按当前规划调整
          </Button>
        </div>
      )}
      <Modal
        open={confirmAlign}
        onClose={closeAlign}
        title="移除不在规划中的分镜？"
        footer={
          <>
            <Button className="min-h-11" onClick={closeAlign}>
              取消
            </Button>
            <Button className="min-h-11" variant="danger" onClick={align}>
              移除并调整
            </Button>
          </>
        }
      >
        <p className="text-sm">原分镜第 {removed.join('、')} 页将被移除。这不会改动已有画布。</p>
      </Modal>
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
      {pagePlan.length === 0 && (
        <Button
          className="min-h-11"
          size="sm"
          disabled={storyboard.length >= MAX_PAGES}
          onClick={() => onChange([...storyboard, emptyStoryboardPage(createComicId('page'))])}
        >
          添加分镜页
        </Button>
      )}
    </div>
  )
}
