import { useStore } from 'zustand'
import { Badge, type BadgeTone, Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { ComicCastMember, ComicPageDraft } from '@/lib/comic'
import { candidateSession, getSlot, type PanelSlot } from '../candidateSession'

interface PageStoryboardProps {
  projectId: string
  page: ComicPageDraft
  pageIndex: number
  pageCount: number
  cast: ComicCastMember[]
  onFocusPanel: (slot: PanelSlot) => void
}

function panelStatus(slot: ReturnType<typeof getSlot>, selected: boolean): { label: string; tone: BadgeTone } {
  if (selected) return { label: '已选用', tone: 'success' }
  if (slot.status === 'streaming') return { label: '生成中', tone: 'accent' }
  if (slot.status === 'error') return { label: '失败', tone: 'danger' }
  if (slot.status === 'aborted') return { label: '已停止', tone: 'warn' }
  if (slot.trial) return { label: '试排中', tone: 'warn' }
  if (slot.candidates.length > 0) return { label: `候选 ${slot.candidates.length}`, tone: 'muted' }
  return { label: '待生图', tone: 'muted' }
}

function PanelPlanCard({
  pageKey,
  page,
  slot,
  cast,
  onFocusPanel,
}: {
  pageKey: string
  page: ComicPageDraft
  slot: PanelSlot
  cast: ComicCastMember[]
  onFocusPanel: (slot: PanelSlot) => void
}) {
  const panel = page.panels[slot]
  const slotState = useStore(candidateSession, (state) => getSlot(state, pageKey, slot))
  const selected = Boolean(panel.selectedImageId || panel.selectedImage)
  const status = panelStatus(slotState, selected)
  const castIds = panel.castIds ?? []
  const names = (castIds.length > 0 ? cast.filter((member) => castIds.includes(member.id)) : cast)
    .map((member) => member.name)
    .filter(Boolean)

  return (
    <div className={cn('rounded-xl border bg-panel p-3', selected ? 'border-success/40' : 'border-line')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-ink">{slot === 0 ? '上格' : '下格'}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-5 text-ink">
        {panel.title.trim() || '未设置叠字标题'}
      </p>
      {panel.scene.trim() ? (
        <p className="mt-1 line-clamp-3 text-[11px] leading-4 text-ink-2">{panel.scene}</p>
      ) : (
        <p className="mt-1 text-[11px] leading-4 text-warn">画面描述为空，需要先在左侧补文案或补描述。</p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[10px] text-ink-3">
          {names.length > 0 ? `出场：${names.join('、')}` : '未设置角色'}
        </span>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => onFocusPanel(slot)}>
          去生成/编辑
        </Button>
      </div>
    </div>
  )
}

export function PageStoryboard({ projectId, page, pageIndex, pageCount, cast, onFocusPanel }: PageStoryboardProps) {
  const pageKey = `${projectId}:${page.id}`
  const generated = page.panels.filter((panel) => panel.selectedImageId || panel.selectedImage).length

  return (
    <section className="rounded-2xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">本页分镜</h2>
          <Badge tone="muted">{cast.length} 个角色</Badge>
        </div>
        <span className="text-[11px] text-ink-3">
          第 {pageIndex + 1}/{pageCount} 页 · {generated}/2 格已出图
        </span>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <PanelPlanCard pageKey={pageKey} page={page} slot={0} cast={cast} onFocusPanel={onFocusPanel} />
        <PanelPlanCard pageKey={pageKey} page={page} slot={1} cast={cast} onFocusPanel={onFocusPanel} />
      </div>
    </section>
  )
}
