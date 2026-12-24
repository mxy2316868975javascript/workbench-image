import { ImagePlus, Sparkles, Upload, X } from 'lucide-react'
import { type ChangeEvent, useRef } from 'react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useNailWorkflow } from '../useNailWorkflow'

interface ThumbItem {
  id: string
  src: string
}

export function NailUploadPanel() {
  const draft = useNailWorkflow((state) => state.draft)
  const sourceDataUrls = useNailWorkflow((state) => state.sourceDataUrls)
  const running = useNailWorkflow((state) => state.running)
  const analyzing = useNailWorkflow((state) => state.analyzing)
  const addSourceImage = useNailWorkflow((state) => state.addSourceImage)
  const removeSourceImage = useNailWorkflow((state) => state.removeSourceImage)
  const analyzeDesign = useNailWorkflow((state) => state.analyzeDesign)
  const viewer = useImageViewer()
  const designInputRef = useRef<HTMLInputElement>(null)
  const handInputRef = useRef<HTMLInputElement>(null)

  const designItems: ThumbItem[] = draft.designImageIds
    .map((id) => ({ id, src: sourceDataUrls[id] ?? '' }))
    .filter((item): item is ThumbItem => Boolean(item.src))
  const handSrc = draft.handImageId ? sourceDataUrls[draft.handImageId] : undefined
  const hasDesign = designItems.length > 0
  const canAddDesign = draft.designImageIds.length < 3 && !running

  const openDesign = (index: number) => {
    viewer.open(
      designItems.map((item, itemIndex) => ({
        id: item.id,
        src: item.src,
        alt: `设计图 ${itemIndex + 1}`,
        title: `设计图 ${itemIndex + 1}`,
      })),
      index,
      { allowDownload: true },
    )
  }

  const openHand = () => {
    if (!draft.handImageId || !handSrc) return
    viewer.open([{ id: draft.handImageId, src: handSrc, alt: '手部参考照片', title: '手部参考照片' }], 0, {
      allowDownload: true,
    })
  }

  const onDesignFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    const slots = Math.max(0, 3 - draft.designImageIds.length)
    for (const file of files.slice(0, slots)) {
      await addSourceImage('design', file)
    }
  }

  const onHandFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) await addSourceImage('hand', file)
  }

  return (
    <section className="rounded-2xl border border-line bg-panel/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">素材上传</h2>
          <p className="mt-0.5 text-[11px] text-ink-3">
            上传 1-3 张穿戴甲设计图（可选）；不上传时按规格文字生成概念款，有设计图时锁定甲片款式。
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          loading={analyzing}
          disabled={running || analyzing || !hasDesign}
          onClick={() => void analyzeDesign()}
        >
          AI 读取款式
        </Button>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-xs font-medium text-ink">设计图</span>
          <Badge tone="muted">{draft.designImageIds.length} / 3</Badge>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {draft.designImageIds.map((id) => {
            const src = sourceDataUrls[id]
            const index = designItems.findIndex((item) => item.id === id)
            return (
              <div
                key={id}
                className="group relative aspect-square overflow-hidden rounded-xl border border-line bg-bg"
              >
                {src ? (
                  <button
                    type="button"
                    className="block h-full w-full cursor-zoom-in"
                    title="查看大图"
                    onClick={() => openDesign(Math.max(0, index))}
                  >
                    <img src={src} alt="设计图" className="h-full w-full object-cover" />
                  </button>
                ) : (
                  <div className="flex h-full items-center justify-center text-[11px] text-ink-3">无预览</div>
                )}
                <button
                  type="button"
                  aria-label="移除设计图"
                  title="移除设计图"
                  disabled={running}
                  className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur transition group-hover:opacity-100 disabled:cursor-not-allowed"
                  onClick={() => void removeSourceImage(id)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          })}
          {canAddDesign ? (
            <button
              type="button"
              className={cn(
                'flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-bg/40 text-ink-3 transition',
                'hover:border-accent/50 hover:bg-accent-soft/40 hover:text-accent',
              )}
              onClick={() => designInputRef.current?.click()}
            >
              <ImagePlus className="h-5 w-5" />
              <span className="text-[11px]">添加设计图</span>
            </button>
          ) : null}
        </div>
        <input
          ref={designInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => void onDesignFiles(event)}
        />
      </div>

      {draft.mode === 'preview' ? (
        <div className="mt-4 border-t border-line pt-4">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-xs font-medium text-ink">手部照片</span>
            <Badge tone={handSrc ? 'success' : 'muted'}>{handSrc ? '已上传' : '可选'}</Badge>
          </div>
          {handSrc && draft.handImageId ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="h-24 w-24 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-line bg-bg"
                title="查看手部照片"
                onClick={openHand}
              >
                <img src={handSrc} alt="手部照片" className="h-full w-full object-cover" />
              </button>
              <div className="flex flex-col gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                  disabled={running}
                  onClick={() => handInputRef.current?.click()}
                >
                  更换手部照片
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="justify-start"
                  disabled={running}
                  onClick={() => void removeSourceImage(draft.handImageId as string)}
                >
                  移除
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={running}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-bg/40 px-4 py-6 text-xs text-ink-3 transition hover:border-accent/50 hover:bg-accent-soft/40 hover:text-accent disabled:cursor-not-allowed"
              onClick={() => handInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              上传一张清晰的手部照片（可选，用于真实试戴）
            </button>
          )}
          <input
            ref={handInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => void onHandFile(event)}
          />
          <p className="mt-2 text-[10px] leading-4 text-ink-3">
            上传手部照片时只修改指甲区域，尽量保持手型、肤色、姿势和背景不变；不上传时生成通用手模预览。
          </p>
        </div>
      ) : null}
    </section>
  )
}
