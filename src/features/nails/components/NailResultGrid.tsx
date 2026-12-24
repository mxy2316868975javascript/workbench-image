import { Eye } from 'lucide-react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge } from '@/components/ui'
import { useNailWorkflow } from '../useNailWorkflow'

export function NailResultGrid() {
  const draft = useNailWorkflow((state) => state.draft)
  const results = useNailWorkflow((state) => state.results)
  const partials = useNailWorkflow((state) => state.partials)
  const viewer = useImageViewer()

  const items = draft.plans.map((plan) => ({
    plan,
    dataUrl: results[plan.slot] ?? partials[plan.slot] ?? null,
    partial: Boolean(partials[plan.slot]) && plan.status !== 'done',
  }))
  const viewerImages = items.flatMap((item) =>
    item.dataUrl
      ? [
          {
            id: item.plan.slot,
            src: item.dataUrl,
            alt: item.plan.title,
            title: item.plan.title,
          },
        ]
      : [],
  )

  const openImage = (slot: string) => {
    const index = viewerImages.findIndex((item) => item.id === slot)
    if (index >= 0) viewer.open(viewerImages, index, { allowDownload: true })
  }

  return (
    <section className="rounded-2xl border border-line bg-panel/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">结果预览</h2>
          <p className="mt-0.5 text-[11px] text-ink-3">
            点击图片查看大图；修图或导出前先检查手部结构、甲片配色和卡片文字。
          </p>
        </div>
        <Badge tone="muted">{viewerImages.length} 张有图</Badge>
      </div>

      {viewerImages.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-line bg-bg/40 px-4 py-8 text-center text-xs text-ink-3">
          还没有生成结果。上传设计图后点击上方「生成全部」。
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map(({ plan, dataUrl, partial }) => (
            <div key={plan.slot} className="overflow-hidden rounded-xl border border-line bg-bg/50">
              <div className="relative aspect-square bg-bg">
                {dataUrl ? (
                  <button
                    type="button"
                    className="group block h-full w-full cursor-zoom-in"
                    title="查看大图"
                    onClick={() => openImage(plan.slot)}
                  >
                    <img src={dataUrl} alt={plan.title} className="h-full w-full object-contain" />
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/20 group-hover:opacity-100">
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-black/55 text-white backdrop-blur">
                        <Eye className="h-4 w-4" />
                      </span>
                    </span>
                  </button>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-1 px-3 text-center text-[11px] text-ink-3">
                    {plan.status === 'generating' ? (
                      <>
                        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
                        生成中…
                      </>
                    ) : plan.status === 'error' ? (
                      <span className="text-danger">生成失败</span>
                    ) : (
                      '等待生成'
                    )}
                  </div>
                )}
                {plan.status === 'done' && dataUrl ? (
                  <Badge tone="success" className="absolute top-2 left-2">
                    已完成
                  </Badge>
                ) : null}
                {partial ? (
                  <Badge tone="accent" className="absolute top-2 left-2">
                    生成中预览
                  </Badge>
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                <span className="truncate text-[11px] font-medium text-ink">{plan.title}</span>
                {plan.status === 'error' && plan.error ? (
                  <span className="truncate text-[10px] text-danger" title={plan.error}>
                    失败
                  </span>
                ) : (
                  <span className="shrink-0 text-[10px] text-ink-3">{plan.slot}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
