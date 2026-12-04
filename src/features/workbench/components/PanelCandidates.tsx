import { ImagePlus, RefreshCw } from 'lucide-react'
import { useMemo } from 'react'
import { Badge, Button } from '@/components/ui'
import type { ContentPage } from '@/lib/content/types'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { useContentImageUrls } from '../useContentImageUrls'
import { useWorkbenchStore } from '../useWorkbenchStore'
import { PANEL_IMAGE_STATUS_META } from './PageSequence'

export interface PanelCandidatesProps {
  page: ContentPage
  selectedPanelId: string | null
  onSelectPanel: (panelId: string) => void
}

export function PanelCandidates({ page, selectedPanelId, onSelectPanel }: PanelCandidatesProps) {
  const pushToast = useAppStore((state) => state.pushToast)
  const running = useWorkbenchStore((state) => state.running)
  const generatePanelImage = useWorkbenchStore((state) => state.generatePanelImage)
  const selectPanelImage = useWorkbenchStore((state) => state.selectPanelImage)

  const candidateIds = useMemo(() => page.panels.flatMap((panel) => panel.candidateImageIds), [page.panels])
  const imageUrls = useContentImageUrls(candidateIds)

  const handleGenerate = async (panelId: string) => {
    try {
      await generatePanelImage(page.id, panelId)
      pushToast('success', '候选画面已生成')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const handleSelect = async (panelId: string, imageId: string) => {
    try {
      await selectPanelImage(page.id, panelId, imageId)
      pushToast('success', '已选用这张画面')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  return (
    <section className="flex w-full flex-col gap-3 rounded-2xl border border-line bg-panel p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">画面候选</h2>
          <Badge>{page.panels.length} 格</Badge>
        </div>
        <span className="text-[11px] text-ink-3">选中的图会进入成页预览和导出</span>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        {page.panels.map((panel, index) => {
          const selected = panel.id === selectedPanelId
          const meta = PANEL_IMAGE_STATUS_META[panel.status]
          const candidates = panel.candidateImageIds
            .map((id) => ({ id, url: imageUrls[id] }))
            .filter((item): item is { id: string; url: string } => Boolean(item.url))

          return (
            <article
              key={panel.id}
              className={`flex min-w-0 flex-col gap-2 rounded-xl border p-3 transition-colors ${
                selected ? 'border-accent/60 bg-accent-soft/30' : 'border-line bg-subtle/30'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectPanel(panel.id)}
                className="flex min-h-11 cursor-pointer items-start justify-between gap-2 text-left"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-ink">格 {index + 1}</span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-[11px] leading-4 text-ink-2">
                    {panel.scene || '还没有画面脚本'}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] text-ink-3">{panel.composition || '构图待补'}</span>
              </button>

              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  className="min-h-11 sm:min-h-8"
                  loading={running}
                  disabled={running || !panel.scene.trim()}
                  leftIcon={
                    panel.candidateImageIds.length > 0 ? (
                      <RefreshCw className="h-3.5 w-3.5" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5" />
                    )
                  }
                  onClick={() => void handleGenerate(panel.id)}
                >
                  {panel.candidateImageIds.length > 0 ? '重新生成' : '生成画面'}
                </Button>
                {panel.error ? <span className="self-center text-[10px] text-danger">{panel.error}</span> : null}
              </div>

              {candidates.length === 0 ? (
                <div className="grid min-h-28 place-items-center rounded-lg border border-dashed border-line bg-panel/60 px-3 text-center text-[11px] text-ink-3">
                  还没有候选图。先补画面脚本，再生成。
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {candidates.map((candidate) => {
                    const active = panel.selectedImageId === candidate.id
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => void handleSelect(panel.id, candidate.id)}
                        aria-pressed={active}
                        aria-label={`选用格 ${index + 1} 的候选图`}
                        className={`group relative overflow-hidden rounded-lg border-2 bg-bg transition-colors ${
                          active ? 'border-accent' : 'border-line hover:border-ink-3/50'
                        }`}
                      >
                        <img
                          src={candidate.url}
                          alt={`格 ${index + 1} 候选`}
                          className="aspect-[2/3] w-full object-cover"
                        />
                        <span
                          className={`absolute inset-x-0 bottom-0 px-1.5 py-1 text-center text-[10px] font-medium ${
                            active
                              ? 'bg-accent text-on-accent'
                              : 'bg-panel/90 text-ink-2 opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {active ? '已选用' : '选用'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </article>
          )
        })}
      </div>

      <p className="text-[11px] leading-4 text-ink-3">
        候选图会落本机 Blob；重新生成不会删除旧候选。选用只改当前面板的 selectedImageId。
      </p>
    </section>
  )
}
