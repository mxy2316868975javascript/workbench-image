/** 统一图片查看器：遮罩壳 + 顶栏 + 图片区 + 底部信息，业务差异通过插槽注入。 */
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { AlertCircle, ChevronLeft, ChevronRight, Download, Loader2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { downloadBlobAs } from '../../lib/image-utils'
import { extensionOf, wrapIndex } from './utils'
import { useImageSource } from './useImageSource'
import { useZoomPan } from './useZoomPan'
import { useViewerKeyboard } from './useViewerKeyboard'
import { registerViewer } from './viewerStack'
import type { ImageViewerProps } from './types'

export function ImageViewer({
  items,
  index,
  onIndexChange,
  onClose,
  active = true,
  title,
  zoom = false,
  download = false,
  downloadName,
  actions,
  info,
  renderImage,
}: ImageViewerProps) {
  const item = items[index]
  const count = items.length
  const viewerId = useRef(Symbol('image-viewer'))
  const { src, blob, loading, error, retry } = useImageSource(item)
  const zoomPan = useZoomPan(item?.id, zoom)
  const [downloading, setDownloading] = useState(false)

  // 打开期间入栈，保证多个查看器同时挂载时只有最上层响应键盘
  useEffect(() => {
    if (!active) return
    return registerViewer(viewerId.current)
  }, [active])

  useViewerKeyboard({
    active: active && !!item,
    viewerId: viewerId.current,
    index,
    count,
    onIndexChange,
    onClose,
  })

  if (!item) return null

  const nav = (delta: number) => onIndexChange(wrapIndex(index, delta, count))
  const stop = (event: ReactMouseEvent) => event.stopPropagation()
  const hasFooter = !!(info || actions || item.title || item.caption)

  const handleDownload = async () => {
    if (downloading) return
    setDownloading(true)
    try {
      let target = blob
      let mime = blob?.type
      // 远程图或尚未解析出 Blob 时，现场抓取一次
      if (!target && src) {
        const response = await fetch(src)
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        target = await response.blob()
        mime = target.type || response.headers.get('content-type') || undefined
      }
      if (!target) return
      const name = downloadName?.(item, mime ?? '') ?? `${item.id}.${extensionOf(mime)}`
      downloadBlobAs(target, name)
    } catch {
      /* 下载失败不打断查看，保留当前图片 */
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onMouseDown={onClose}
    >
      {/* 顶栏 */}
      <header
        className="flex h-12 shrink-0 items-center justify-between gap-3 px-4 text-white/90"
        onMouseDown={stop}
      >
        <span className="min-w-0 truncate text-sm tabular-nums">
          {title ? `${title} · ` : ''}
          {index + 1} / {count}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {zoom && (
            <>
              <ViewerButton title="缩小" onClick={() => zoomPan.zoomBy(1 / 1.25)}>
                <ZoomOut className="h-4 w-4" />
              </ViewerButton>
              <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoomPan.scale * 100)}%</span>
              <ViewerButton title="放大" onClick={() => zoomPan.zoomBy(1.25)}>
                <ZoomIn className="h-4 w-4" />
              </ViewerButton>
              <ViewerButton title="重置" onClick={zoomPan.reset}>
                <span className="px-1 text-xs">1:1</span>
              </ViewerButton>
            </>
          )}
          {download && (
            <ViewerButton title="下载原图" onClick={() => void handleDownload()}>
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span className="px-1 text-xs">下载</span>
            </ViewerButton>
          )}
          <ViewerButton title="关闭 (Esc)" onClick={onClose}>
            <X className="h-4 w-4" />
          </ViewerButton>
        </div>
      </header>

      {/* 图片区：按下事件始终阻止冒泡，避免点图时触发遮罩关闭 */}
      <div
        className="relative min-h-0 flex-1 overflow-hidden"
        onMouseDown={zoomPan.handlers.onMouseDown}
        onMouseMove={zoomPan.handlers.onMouseMove}
        onMouseUp={zoomPan.handlers.onMouseUp}
        onMouseLeave={zoomPan.handlers.onMouseLeave}
        onWheel={zoom ? zoomPan.handlers.onWheel : undefined}
      >
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={zoom ? zoomPan.transformStyle : undefined}
        >
          {renderImage ? (
            renderImage(item)
          ) : src ? (
            <img
              src={src}
              alt={item.title ?? item.caption ?? ''}
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
              draggable={false}
              style={zoom ? zoomPan.imageStyle : undefined}
            />
          ) : error ? (
            <div className="flex flex-col items-center gap-2 px-6 text-white/60">
              <AlertCircle className="h-7 w-7" />
              <span className="max-w-xs text-center text-xs leading-relaxed break-words">{error}</span>
              <ViewerButton title="重试" onClick={retry}>
                <span className="px-1 text-xs">重试</span>
              </ViewerButton>
            </div>
          ) : loading ? (
            <Loader2 className="h-8 w-8 animate-spin text-white/60" />
          ) : null}
        </div>

        {count > 1 && (
          <>
            <NavButton side="left" onClick={() => nav(-1)} />
            <NavButton side="right" onClick={() => nav(1)} />
          </>
        )}
      </div>

      {/* 底部信息与业务操作 */}
      {hasFooter && (
        <footer
          className="max-h-32 shrink-0 overflow-y-auto border-t border-white/10 bg-black/60 px-4 py-2.5"
          onMouseDown={stop}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {info ? (
                info(item)
              ) : (
                <>
                  {item.title && <div className="text-xs font-medium text-white/85">{item.title}</div>}
                  {item.caption && (
                    <div className="mt-0.5 text-[11px] leading-relaxed break-words text-white/70">{item.caption}</div>
                  )}
                </>
              )}
            </div>
            {actions && <div className="flex shrink-0 items-center gap-1.5">{actions(item)}</div>}
          </div>
        </footer>
      )}
    </div>
  )
}

/** 顶栏/操作区按钮，也供调用方在 actions 插槽里复用 */
export function ViewerButton({
  title,
  onClick,
  children,
}: {
  title: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg bg-white/10 px-2 text-white/90 transition-colors hover:bg-white/20"
    >
      {children}
    </button>
  )
}

function NavButton({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={side === 'left' ? '上一张 (←)' : '下一张 (→)'}
      className={`absolute top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white/90 backdrop-blur transition-colors hover:bg-white/25 ${
        side === 'left' ? 'left-3' : 'right-3'
      }`}
    >
      {side === 'left' ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
    </button>
  )
}
