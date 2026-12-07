/** 左侧结果画布：流式 partial、完成图网格和历史记录预览。 */

import { Download, History, ImagePlus, Maximize2, Sparkles } from 'lucide-react'
import { useImageViewer } from '@/components/image-viewer'
import { Badge, Button, EmptyState, IconButton, Spinner } from '@/components/ui'
import type { ImageStreamFrame, ImageStreamImage, ImageStreamStatus } from '@/hooks/useImageStream'
import type { DrawSelectedView } from '../useDrawStore'

interface ResultCanvasProps {
  status: ImageStreamStatus
  partials: ImageStreamFrame[]
  images: ImageStreamImage[]
  selected: DrawSelectedView | null
  selectedLoading: boolean
  onReuseHistory: () => void
  onExitHistory: () => void
  onDownload: (source: string, index: number) => void
  onUseAsReference: (source: string, index: number) => void
}

function statusTone(status: ImageStreamStatus): 'muted' | 'accent' | 'success' | 'danger' {
  if (status === 'streaming') return 'accent'
  if (status === 'done') return 'success'
  if (status === 'error') return 'danger'
  return 'muted'
}

function statusLabel(status: ImageStreamStatus, count: number): string {
  if (status === 'streaming') return '生成中'
  if (status === 'done') return `${count} 张结果`
  if (status === 'error') return '生成失败'
  if (status === 'aborted') return '已停止'
  return '等待生成'
}

export function ResultCanvas({
  status,
  partials,
  images,
  selected,
  selectedLoading,
  onReuseHistory,
  onExitHistory,
  onDownload,
  onUseAsReference,
}: ResultCanvasProps) {
  const viewer = useImageViewer()
  const latestPartial = partials[partials.length - 1]

  const openViewer = (urls: Array<{ id: string; url: string; width?: number; height?: number }>, index: number) => {
    viewer.open(
      urls.map((image, imageIndex) => ({
        id: image.id,
        src: image.url,
        title: `生图结果 ${imageIndex + 1}`,
        alt: `生图结果 ${imageIndex + 1}`,
        width: image.width,
        height: image.height,
        downloadName: `draw-${imageIndex + 1}`,
      })),
      index,
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-medium text-ink">结果画布</span>
          <Badge tone={selected ? 'accent' : statusTone(status)}>
            {selected ? '历史记录' : statusLabel(status, images.length)}
          </Badge>
        </div>

        {selected ? (
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<History className="h-3.5 w-3.5" />}
              onClick={onReuseHistory}
            >
              参数回填
            </Button>
            <Button size="sm" variant="ghost" onClick={onExitHistory}>
              退出预览
            </Button>
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {selectedLoading ? (
          <div className="flex h-full items-center justify-center gap-2 text-xs text-ink-3">
            <Spinner /> 读取历史图片…
          </div>
        ) : selected ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-xs leading-5 text-accent">
              <p className="line-clamp-2">{selected.generation.prompt || '无提示词'}</p>
              <p className="mt-1 text-[11px] text-ink-3">
                {new Date(selected.generation.createdAt).toLocaleString('zh-CN')} · {selected.generation.params.size} ·{' '}
                {selected.generation.params.quality}
              </p>
            </div>

            {selected.images.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {selected.images.map((image, index) => (
                  <div
                    key={image.id}
                    className="group relative overflow-hidden rounded-xl border border-line bg-subtle"
                  >
                    <img
                      src={image.url}
                      alt={`历史结果 ${index + 1}`}
                      className="aspect-square w-full object-contain"
                      draggable={false}
                    />
                    <div className="absolute top-2 right-2 flex gap-1">
                      <IconButton
                        label="查看大图"
                        size="sm"
                        onClick={() => openViewer(selected.images, index)}
                        className="bg-scrim/70 text-white hover:bg-scrim"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton
                        label="下载"
                        size="sm"
                        onClick={() => onDownload(image.url, index)}
                        className="bg-scrim/70 text-white hover:bg-scrim"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton
                        label="用作参考图"
                        size="sm"
                        onClick={() => onUseAsReference(image.url, index)}
                        className="bg-scrim/70 text-white hover:bg-scrim"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="这组历史没有图片" description="图片可能已被浏览器清理，请重新生成。" />
            )}
          </div>
        ) : images.length > 0 ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {images.map((image, index) => (
                <div
                  key={image.b64Json ?? image.url}
                  className="group relative overflow-hidden rounded-xl border border-line bg-subtle"
                >
                  <img
                    src={image.url}
                    alt={`生图结果 ${index + 1}`}
                    className="aspect-square w-full object-contain"
                    draggable={false}
                  />
                  <div className="absolute top-2 right-2 flex gap-1">
                    <IconButton
                      label="查看大图"
                      size="sm"
                      onClick={() =>
                        openViewer(
                          images.map((item, itemIndex) => ({ id: `${itemIndex}`, url: item.url })),
                          index,
                        )
                      }
                      className="bg-scrim/70 text-white hover:bg-scrim"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton
                      label="下载"
                      size="sm"
                      onClick={() => onDownload(image.url, index)}
                      className="bg-scrim/70 text-white hover:bg-scrim"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton
                      label="用作参考图"
                      size="sm"
                      onClick={() => onUseAsReference(image.url, index)}
                      className="bg-scrim/70 text-white hover:bg-scrim"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                </div>
              ))}
            </div>
            {status === 'streaming' ? (
              <div className="flex items-center gap-2 text-xs text-ink-3">
                <Spinner /> 还在生成，结果会陆续出现…
              </div>
            ) : null}
          </div>
        ) : latestPartial && (status === 'streaming' || status === 'aborted') ? (
          <div className="relative overflow-hidden rounded-2xl border border-line bg-subtle">
            <img
              src={latestPartial.url}
              alt="生成预览"
              className="max-h-[70vh] w-full object-contain"
              draggable={false}
            />
            <div className="absolute inset-0 flex items-center justify-center bg-scrim/25">
              {status === 'streaming' ? (
                <div className="flex items-center gap-2 rounded-full bg-scrim/70 px-3 py-1.5 text-xs text-white">
                  <Spinner /> 生成中…
                </div>
              ) : null}
            </div>
          </div>
        ) : status === 'streaming' ? (
          <div className="flex h-full items-center justify-center">
            <div className="flex flex-col items-center gap-3 text-center text-xs text-ink-3">
              <Spinner className="h-6 w-6 text-accent" />
              <p>正在生成，请稍候…</p>
              <p className="text-[11px] text-ink-3/70">高质量图片可能需要几十秒；完成后会自动保存到历史。</p>
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              icon={<Sparkles className="h-5 w-5" />}
              title="写一段提示词开始生图"
              description="在右侧填写画面描述，必要时添加参考图。生成结果会自动保存到本机历史，刷新后仍可回看。"
            />
          </div>
        )}
      </div>
    </div>
  )
}
