import { X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Lightbox, { type ControllerRef, type Slide } from 'yet-another-react-lightbox'
import Rotate from 'yet-another-react-lightbox/plugins/rotate'
import Slideshow from 'yet-another-react-lightbox/plugins/slideshow'
import Thumbnails from 'yet-another-react-lightbox/plugins/thumbnails'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import 'yet-another-react-lightbox/plugins/thumbnails.css'
import 'yet-another-react-lightbox/styles.css'
import { Button, IconButton, Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { copyViewerImage } from './extensions/clipboard'
import { downloadViewerImage, type ViewerNotify } from './extensions/download'
import { imageSourceToBlob, saveBlob } from './extensions/source'
import { useViewerKeyboard } from './hooks/useViewerKeyboard'
import { useViewerScrollLock } from './hooks/useViewerScrollLock'
import { buildSlide, filenameFor } from './normalize'
import { InfoPanel } from './render/info-panel'
import { ViewerToolbar } from './render/toolbar'
import type {
  ViewerAction,
  ViewerBackground,
  ViewerCallbacks,
  ViewerHostHandle,
  ViewerImage,
  ViewerOptions,
} from './types'
import './viewer.css'

const PLUGINS = [Zoom, Rotate, Thumbnails, Slideshow]

const SHORTCUTS: Array<[string, string]> = [
  ['Esc', '关闭'],
  ['← / →', '上一张 / 下一张'],
  ['Home / End', '第一张 / 最后一张'],
  ['+ / -', '放大 / 缩小'],
  ['0 / 1', '适应窗口 / 实际像素'],
  ['R / Shift+R', '顺时针 / 逆时针旋转'],
  ['H / V', '水平 / 垂直翻转'],
  ['F', '全屏'],
  ['I', '图片信息'],
  ['T', '缩略图'],
  ['G', '网格总览'],
  ['Space', '播放 / 暂停幻灯片'],
  ['D', '下载原图'],
  ['C', '复制图片'],
  ['?', '快捷键'],
]

interface ZoomControlRef {
  zoom: number
  minZoom: number
  maxZoom: number
  offsetX: number
  offsetY: number
  disabled: boolean
  zoomIn: () => void
  zoomOut: () => void
  changeZoom: (targetZoom: number, rapid?: boolean, dx?: number, dy?: number) => void
}

interface RotateControlRef {
  rotation: number
  disabled: boolean
  rotateClockwise: () => void
  rotateCounterClockwise: () => void
}

interface ThumbnailsControlRef {
  visible: boolean
  show: () => void
  hide: () => void
}

interface SlideshowControlRef {
  playing: boolean
  disabled: boolean
  play: () => void
  pause: () => void
}

interface WebkitDocument extends Document {
  webkitExitFullscreen?: () => Promise<void>
  webkitFullscreenElement?: Element | null
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void>
}

interface EyeDropperResult {
  sRGBHex: string
}

interface EyeDropperConstructor {
  new (): { open: () => Promise<EyeDropperResult> }
}

interface ImageViewerHostProps {
  open: boolean
  images: ViewerImage[]
  index: number
  options: ViewerOptions
  actions: ViewerAction[]
  callbacks: ViewerCallbacks
  onClose: () => void
  onIndexChange: (index: number) => void
  onExited: () => void
  registerHandle: (handle: ViewerHostHandle | null) => void
  className?: string
}

function nextBackground(current: ViewerBackground): ViewerBackground {
  if (current === 'dark') return 'paper'
  if (current === 'paper') return 'checker'
  return 'dark'
}

export function ImageViewerHost({
  open,
  images,
  index,
  options,
  actions,
  callbacks,
  onClose,
  onIndexChange,
  onExited,
  registerHandle,
  className,
}: ImageViewerHostProps) {
  const pushToast = useAppStore((state) => state.pushToast)
  const notify = useCallback<ViewerNotify>((tone, message) => pushToast(tone, message), [pushToast])

  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const controllerRef = useRef<ControllerRef | null>(null)
  const zoomRef = useRef<ZoomControlRef | null>(null)
  const rotateRef = useRef<RotateControlRef | null>(null)
  const thumbnailsRef = useRef<ThumbnailsControlRef | null>(null)
  const slideshowRef = useRef<SlideshowControlRef | null>(null)

  const showThumbnailsByDefault =
    images.length <= 200 &&
    (options.showThumbnails === true || (options.showThumbnails === 'auto' && images.length > 1))

  const [currentIndex, setCurrentIndex] = useState(index)
  const [zoomLevel, setZoomLevel] = useState(1)
  const [fitScale, setFitScale] = useState(1)
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null)
  const [flipX, setFlipX] = useState(false)
  const [flipY, setFlipY] = useState(false)
  const [background, setBackground] = useState<ViewerBackground>(options.background)
  const [infoOpen, setInfoOpen] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [imageError, setImageError] = useState(false)
  const [slideError, setSlideError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [thumbnailsVisible, setThumbnailsVisible] = useState(showThumbnailsByDefault)
  const [slideshowPlaying, setSlideshowPlaying] = useState(false)
  const [gridOpen, setGridOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [chromeVisible, setChromeVisible] = useState(true)
  const [toolbarHeight, setToolbarHeight] = useState(74)

  const initialIndexRef = useRef(index)
  const imagesRef = useRef(images)
  const currentIndexRef = useRef(currentIndex)
  const callbacksRef = useRef(callbacks)
  const optionsRef = useRef(options)
  const onCloseRef = useRef(onClose)

  imagesRef.current = images
  currentIndexRef.current = currentIndex
  callbacksRef.current = callbacks
  optionsRef.current = options
  onCloseRef.current = onClose

  const [slides, setSlides] = useState<Slide[]>([])

  useEffect(() => {
    const urls: string[] = []
    setSlideError(null)
    try {
      setSlides(images.map((image) => buildSlide(image, urls)))
    } catch (cause) {
      for (const url of urls) URL.revokeObjectURL(url)
      setSlides([])
      setSlideError(messageOf(cause))
      notify('error', messageOf(cause))
    }

    return () => {
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [images, notify])

  useViewerScrollLock(open)

  const currentImage = images[currentIndex]
  const i18n = options.i18n
  const total = images.length
  const canZoom = Boolean(currentImage)
  const zoomPercent = Number.isFinite(fitScale * zoomLevel) ? Math.round(fitScale * zoomLevel * 100) : 100

  const setRootNode = useCallback((node: HTMLDivElement | null) => {
    rootRef.current = node
    setRootEl(node)
  }, [])

  const measureCurrentImage = useCallback((rotationOverride?: number, zoomOverride?: number) => {
    const image = rootRef.current?.querySelector<HTMLImageElement>('.yarl__slide_current img')
    if (!image || image.naturalWidth === 0) return

    const zoom = zoomOverride ?? zoomRef.current?.zoom ?? 1
    const rotation = rotationOverride ?? rotateRef.current?.rotation ?? 0
    const rotated = rotation % 180 !== 0
    const sourceWidth = rotated ? image.naturalHeight : image.naturalWidth
    const width = image.getBoundingClientRect().width
    if (zoom <= 0 || width <= 0 || sourceWidth <= 0) return

    const scale = width / (sourceWidth * zoom)
    if (Number.isFinite(scale) && scale > 0) setFitScale(scale)
  }, [])

  const currentSlide = slides[currentIndex]
  const currentSlideSrc = currentSlide?.type === 'image' ? currentSlide.src : undefined

  useEffect(() => {
    if (!currentSlideSrc) return

    let cancelled = false
    const loader = new Image()
    setImageError(false)

    const timeout = window.setTimeout(() => {
      if (!cancelled) setImageError(true)
    }, 20_000)

    loader.onload = () => {
      if (cancelled) return
      window.clearTimeout(timeout)
      setImageError(false)
      const size = { width: loader.naturalWidth, height: loader.naturalHeight }
      setNaturalSize(size)
      const viewerImage = imagesRef.current[currentIndexRef.current]
      if (viewerImage) callbacksRef.current.onLoad?.(viewerImage, currentIndexRef.current, size)
      window.requestAnimationFrame(measureCurrentImage)
    }
    loader.onerror = () => {
      if (cancelled) return
      window.clearTimeout(timeout)
      setImageError(true)
      const viewerImage = imagesRef.current[currentIndexRef.current]
      if (viewerImage) {
        callbacksRef.current.onError?.(viewerImage, currentIndexRef.current, new Error(i18n.error))
      }
    }
    loader.src = currentSlideSrc

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
      loader.onload = null
      loader.onerror = null
    }
  }, [currentSlideSrc, i18n.error, measureCurrentImage])

  const navigateTo = useCallback((target: number) => {
    const length = imagesRef.current.length
    if (length === 0) return

    const clamped = Math.min(Math.max(target, 0), length - 1)
    const delta = clamped - currentIndexRef.current
    if (delta > 0) controllerRef.current?.next({ count: delta })
    else if (delta < 0) controllerRef.current?.prev({ count: -delta })
  }, [])

  useEffect(() => {
    registerHandle({
      next: () => controllerRef.current?.next(),
      prev: () => controllerRef.current?.prev(),
      goTo: navigateTo,
      close: () => onCloseRef.current(),
    })
    return () => registerHandle(null)
  }, [navigateTo, registerHandle])

  useEffect(() => {
    if (!open) {
      setInfoOpen(false)
      setSlideshowPlaying(false)
      return
    }

    setChromeVisible(true)
    const hide = () => {
      const active = document.activeElement
      if (active instanceof HTMLElement && active.closest('.wb-viewer-topbar')) return
      setChromeVisible(false)
    }

    let timer = window.setTimeout(hide, 3000)
    const root = rootRef.current

    const wake = () => {
      setChromeVisible(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(hide, 3000)
    }

    root?.addEventListener('pointermove', wake)
    root?.addEventListener('pointerdown', wake)
    document.addEventListener('keydown', wake, true)

    return () => {
      window.clearTimeout(timer)
      root?.removeEventListener('pointermove', wake)
      root?.removeEventListener('pointerdown', wake)
      document.removeEventListener('keydown', wake, true)
    }
  }, [open])

  useEffect(() => {
    if (open && (infoOpen || gridOpen || helpOpen)) {
      setChromeVisible(true)
    }
  }, [open, infoOpen, gridOpen, helpOpen])

  // YARL 在循环模式下会为首尾各渲染一个重复缩略图，用 aria-label 去重。
  useEffect(() => {
    if (!open || !thumbnailsVisible || !rootEl) return

    const dedupe = () => {
      const track = rootEl.querySelector<HTMLElement>('.yarl__thumbnails_track')
      if (!track) return

      const seen = new Set<string>()
      for (const button of track.querySelectorAll<HTMLButtonElement>('button')) {
        const label = button.getAttribute('aria-label') ?? ''
        if (label && seen.has(label)) {
          button.style.display = 'none'
        } else {
          if (label) seen.add(label)
          button.style.display = ''
        }
      }
    }

    dedupe()
    const observer = new MutationObserver(dedupe)
    observer.observe(rootEl, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [open, thumbnailsVisible, rootEl])

  useEffect(() => {
    if (!open || !rootEl || !options.showToolbar) return
    const bar = rootEl.querySelector<HTMLElement>('.wb-viewer-topbar')
    if (!bar) return

    const update = () => setToolbarHeight(Math.ceil(bar.getBoundingClientRect().height))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [open, rootEl, options.showToolbar])

  useEffect(() => {
    if (!open || !rootEl) return

    const observer = new ResizeObserver(() => measureCurrentImage())
    observer.observe(rootEl)
    return () => observer.disconnect()
  }, [open, rootEl, measureCurrentImage])

  useEffect(() => {
    const onFullscreenChange = () => {
      const documentWithWebkit = document as WebkitDocument
      setIsFullscreen(Boolean(documentWithWebkit.fullscreenElement ?? documentWithWebkit.webkitFullscreenElement))
      window.requestAnimationFrame(measureCurrentImage)
    }

    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('webkitfullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
    }
  }, [measureCurrentImage])

  const handleZoomIn = useCallback(() => {
    zoomRef.current?.zoomIn()
  }, [])

  const handleZoomOut = useCallback(() => {
    zoomRef.current?.zoomOut()
  }, [])

  const handleFit = useCallback(() => {
    zoomRef.current?.changeZoom(1)
  }, [])

  const handleActual = useCallback(() => {
    const scale = fitScale > 0 ? fitScale : 1
    zoomRef.current?.changeZoom(1 / scale)
  }, [fitScale])

  const handleRotateLeft = useCallback(() => {
    rotateRef.current?.rotateCounterClockwise()
    setZoomLevel(1)
    window.requestAnimationFrame(measureCurrentImage)
  }, [measureCurrentImage])

  const handleRotateRight = useCallback(() => {
    rotateRef.current?.rotateClockwise()
    setZoomLevel(1)
    window.requestAnimationFrame(measureCurrentImage)
  }, [measureCurrentImage])

  const handleReset = useCallback(() => {
    const rotation = rotateRef.current?.rotation ?? 0
    const normalized = ((rotation % 360) + 360) % 360
    const steps = Math.round(normalized / 90)

    for (let step = 0; step < steps; step += 1) {
      rotateRef.current?.rotateCounterClockwise()
    }

    zoomRef.current?.changeZoom(1, true)
    setZoomLevel(1)
    setFlipX(false)
    setFlipY(false)
    window.requestAnimationFrame(() => measureCurrentImage(0, 1))
  }, [measureCurrentImage])

  const handleCycleBackground = useCallback(() => {
    setBackground((current) => nextBackground(current))
  }, [])

  const handleToggleThumbnails = useCallback(() => {
    const control = thumbnailsRef.current
    if (!control) return

    if (control.visible) {
      control.hide()
      setThumbnailsVisible(false)
    } else {
      control.show()
      setThumbnailsVisible(true)
    }
  }, [])

  const handleToggleSlideshow = useCallback(() => {
    const control = slideshowRef.current
    if (!control || control.disabled) return

    if (control.playing) {
      control.pause()
      setSlideshowPlaying(false)
    } else {
      control.play()
      setSlideshowPlaying(true)
    }
  }, [])

  const handleCopy = useCallback(() => {
    const image = imagesRef.current[currentIndexRef.current]
    if (!image) return
    void copyViewerImage(image, optionsRef.current.i18n, notify)
  }, [notify])

  const handleDownload = useCallback(() => {
    const image = imagesRef.current[currentIndexRef.current]
    if (!image) return

    const source = typeof image.src === 'string' ? image.src : ''
    void downloadViewerImage(image, filenameFor(image, source), optionsRef.current.i18n, notify)
    void Promise.resolve(callbacksRef.current.onDownload?.(image, currentIndexRef.current)).catch((cause: unknown) => {
      notify('error', messageOf(cause))
    })
  }, [notify])

  const handleAction = useCallback(
    (action: ViewerAction) => {
      const image = imagesRef.current[currentIndexRef.current]
      if (!image) return

      void Promise.resolve(action.onSelect(image, currentIndexRef.current)).catch((cause: unknown) => {
        notify('error', messageOf(cause))
      })
    },
    [notify],
  )

  const handleOpenInNewTab = useCallback(() => {
    const image = imagesRef.current[currentIndexRef.current]
    if (!image) return

    if (typeof image.src === 'string') {
      window.open(image.src, '_blank', 'noopener,noreferrer')
      return
    }

    const url = URL.createObjectURL(image.src)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }, [])

  const handleDelete = useCallback(() => {
    const image = imagesRef.current[currentIndexRef.current]
    const callback = callbacksRef.current.onDelete
    if (!image || !callback) return
    if (!window.confirm(optionsRef.current.i18n.deleteConfirm)) return

    void Promise.resolve(callback(image, currentIndexRef.current))
      .then(() => onCloseRef.current())
      .catch((cause: unknown) => {
        notify('error', messageOf(cause))
      })
  }, [notify])

  const handleRetry = useCallback(() => {
    setImageError(false)
    setReloadKey((current) => current + 1)
  }, [])

  const handleShare = useCallback(async () => {
    const image = imagesRef.current[currentIndexRef.current]
    if (!image) return

    try {
      const blob = await imageSourceToBlob(image.src)
      const file = new File([blob], filenameFor(image, typeof image.src === 'string' ? image.src : ''), {
        type: blob.type || 'image/png',
      })

      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: image.title })
        return
      }
      if (typeof navigator.share === 'function' && typeof image.src === 'string') {
        await navigator.share({ title: image.title, url: image.src })
        return
      }
      notify('error', '当前浏览器不支持分享')
    } catch (cause) {
      if (!(cause instanceof DOMException) || cause.name !== 'AbortError') {
        notify('error', messageOf(cause))
      }
    }
  }, [notify])

  const handlePickColor = useCallback(async () => {
    const eyeDropper = (window as Window & { EyeDropper?: EyeDropperConstructor }).EyeDropper
    if (!eyeDropper) {
      notify('error', '当前浏览器不支持取色')
      return
    }

    try {
      const result = await new eyeDropper().open()
      await navigator.clipboard.writeText(result.sRGBHex)
      notify('success', `已复制色值 ${result.sRGBHex}`)
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return
      notify('error', '取色失败，请重试')
    }
  }, [notify])

  const handleDownloadView = useCallback(async () => {
    const image = imagesRef.current[currentIndexRef.current]
    if (!image) return

    try {
      const blob = await imageSourceToBlob(image.src)
      const bitmap = await createImageBitmap(blob)
      try {
        const rotation = rotateRef.current?.rotation ?? 0
        const rotated = rotation % 180 !== 0
        const canvas = document.createElement('canvas')
        canvas.width = rotated ? bitmap.height : bitmap.width
        canvas.height = rotated ? bitmap.width : bitmap.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('无法创建图片画布')

        context.translate(canvas.width / 2, canvas.height / 2)
        context.rotate((rotation * Math.PI) / 180)
        context.scale(flipX ? -1 : 1, flipY ? -1 : 1)
        context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)

        const output = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (!output) throw new Error('导出图片失败')

        const name = filenameFor(image, typeof image.src === 'string' ? image.src : '').replace(/\.[a-z0-9]{2,5}$/i, '')
        saveBlob(output, `${name}-view.png`)
        notify('success', '已下载当前视图')
      } finally {
        bitmap.close()
      }
    } catch {
      notify('error', '当前视图导出失败，远端图片可能不允许跨域')
    }
  }, [flipX, flipY, notify])

  const handleToggleGrid = useCallback(() => {
    setGridOpen((current) => !current)
  }, [])

  const handleToggleHelp = useCallback(() => {
    setHelpOpen((current) => !current)
  }, [])

  const handleToggleFullscreen = useCallback(() => {
    const documentWithWebkit = document as WebkitDocument
    const element = rootRef.current as WebkitElement | null
    const active = documentWithWebkit.fullscreenElement ?? documentWithWebkit.webkitFullscreenElement

    const task = active
      ? (documentWithWebkit.exitFullscreen?.() ?? documentWithWebkit.webkitExitFullscreen?.())
      : (element?.requestFullscreen?.() ?? element?.webkitRequestFullscreen?.())

    void task?.catch(() => {
      notify('error', '当前浏览器不支持全屏')
    })
  }, [notify])

  useViewerKeyboard(open, options.keyboard, {
    close: () => {
      if (helpOpen) {
        setHelpOpen(false)
        return
      }
      if (gridOpen) {
        setGridOpen(false)
        return
      }
      if (infoOpen) {
        setInfoOpen(false)
        return
      }
      onClose()
    },
    first: () => navigateTo(0),
    last: () => navigateTo(total - 1),
    prev: () => controllerRef.current?.prev(),
    next: () => controllerRef.current?.next(),
    zoomIn: handleZoomIn,
    zoomOut: handleZoomOut,
    fit: handleFit,
    actual: handleActual,
    rotateLeft: handleRotateLeft,
    rotateRight: handleRotateRight,
    flipHorizontal: () => setFlipX((current) => !current),
    flipVertical: () => setFlipY((current) => !current),
    toggleFullscreen: handleToggleFullscreen,
    toggleInfo: () => setInfoOpen((current) => !current),
    toggleThumbnails: handleToggleThumbnails,
    toggleSlideshow: handleToggleSlideshow,
    toggleGrid: handleToggleGrid,
    toggleHelp: handleToggleHelp,
    download: handleDownload,
    copy: handleCopy,
  })

  return (
    <>
      {createPortal(
        <div
          ref={setRootNode}
          className={cn(
            'wb-viewer fixed inset-0 z-[55]',
            open && `wb-bg-${background}`,
            flipX && 'wb-flip-x',
            flipY && 'wb-flip-y',
            total <= 1 && 'wb-single',
            open ? 'pointer-events-auto' : 'pointer-events-none',
            className,
          )}
        >
          {rootEl ? (
            <Lightbox
              key={reloadKey}
              open={open}
              close={onClose}
              index={reloadKey > 0 ? currentIndexRef.current : initialIndexRef.current}
              slides={slides}
              plugins={PLUGINS}
              className="wb-lightbox"
              carousel={{
                finite: !options.loop,
                preload: options.preload,
                padding: 8,
                spacing: 0,
                imageFit: 'contain',
              }}
              animation={{
                fade: options.animations === false ? 0 : 200,
                swipe: options.animations === false ? 0 : 220,
                navigation: options.animations === false ? 0 : 180,
              }}
              controller={{
                ref: controllerRef,
                closeOnBackdropClick: options.closeOnBackdrop,
                closeOnPullDown: options.closeOnSwipeDown,
                closeOnPullUp: false,
                closeOnEscape: false,
                preventDefaultWheelX: true,
                preventDefaultWheelY: true,
              }}
              zoom={{
                ref: zoomRef,
                minZoom: options.zoom.min,
                maxZoomPixelRatio: options.zoom.max,
                zoomInMultiplier: options.zoom.step,
                doubleClickMaxStops: 2,
                scrollToZoom: options.zoom.wheel,
                supports: ['image'],
              }}
              rotate={{ ref: rotateRef }}
              thumbnails={{
                ref: thumbnailsRef,
                position: options.thumbnailPosition,
                width: 64,
                height: 64,
                gap: 8,
                border: 0,
                borderRadius: 6,
                padding: 2,
                hidden: !showThumbnailsByDefault,
                showToggle: false,
              }}
              slideshow={{
                ref: slideshowRef,
                delay: options.slideshowInterval,
                autoplay: false,
              }}
              toolbar={{ buttons: [] }}
              render={{
                controls: () =>
                  options.showToolbar ? (
                    <ViewerToolbar
                      visible={chromeVisible}
                      currentIndex={currentIndex}
                      total={total}
                      title={currentImage?.title ?? ''}
                      zoomPercent={zoomPercent}
                      canZoom={canZoom}
                      isFullscreen={isFullscreen}
                      background={background}
                      flipX={flipX}
                      flipY={flipY}
                      infoOpen={infoOpen}
                      thumbnailsVisible={thumbnailsVisible}
                      slideshowPlaying={slideshowPlaying}
                      canThumbnails={total > 1 && total <= 200}
                      canSlideshow={total > 1}
                      actions={actions}
                      currentImage={currentImage}
                      i18n={i18n}
                      showInfo={options.showInfo}
                      allowDownload={options.allowDownload}
                      allowCopy={options.allowCopy}
                      allowDelete={options.allowDelete && Boolean(callbacks.onDelete)}
                      allowShare={options.allowShare}
                      onClose={onClose}
                      onZoomIn={handleZoomIn}
                      onZoomOut={handleZoomOut}
                      onFit={handleFit}
                      onActual={handleActual}
                      onRotateLeft={handleRotateLeft}
                      onRotateRight={handleRotateRight}
                      onFlipHorizontal={() => setFlipX((current) => !current)}
                      onFlipVertical={() => setFlipY((current) => !current)}
                      onReset={handleReset}
                      onCycleBackground={handleCycleBackground}
                      onToggleThumbnails={handleToggleThumbnails}
                      onToggleSlideshow={handleToggleSlideshow}
                      onToggleInfo={() => setInfoOpen((current) => !current)}
                      onCopy={handleCopy}
                      onDownload={handleDownload}
                      onOpenInNewTab={handleOpenInNewTab}
                      onDelete={handleDelete}
                      onDownloadView={handleDownloadView}
                      onShare={handleShare}
                      onPickColor={handlePickColor}
                      onToggleGrid={handleToggleGrid}
                      onToggleHelp={handleToggleHelp}
                      onToggleFullscreen={handleToggleFullscreen}
                      onAction={handleAction}
                    />
                  ) : null,
              }}
              labels={{
                Previous: i18n.previous,
                Next: i18n.next,
                Close: i18n.close,
                Slide: '图片',
                Carousel: '图片画廊',
                Lightbox: '图片预览',
                'Photo gallery': '图片画廊',
                '{index} of {total}': '第 {index} 张，共 {total} 张',
              }}
              noScroll={{ disabled: true }}
              styles={{
                root: { zIndex: 1 },
                container: { top: options.showToolbar ? toolbarHeight : 0 },
              }}
              portal={rootEl ? { root: rootEl } : undefined}
              on={{
                view: ({ index: nextIndex }) => {
                  currentIndexRef.current = nextIndex
                  setCurrentIndex(nextIndex)
                  setZoomLevel(1)
                  setNaturalSize(null)
                  setFlipX(false)
                  setFlipY(false)
                  onIndexChange(nextIndex)
                  window.requestAnimationFrame(measureCurrentImage)
                },
                zoom: ({ zoom }) => setZoomLevel(zoom),
                rotate: ({ rotation }) => {
                  setZoomLevel(1)
                  window.requestAnimationFrame(() => measureCurrentImage(rotation))
                },
                entered: () => controllerRef.current?.focus(),
                exited: onExited,
                slideshowStart: () => setSlideshowPlaying(true),
                slideshowStop: () => setSlideshowPlaying(false),
              }}
            />
          ) : null}

          {infoOpen && currentImage ? (
            <InfoPanel image={currentImage} naturalSize={naturalSize} i18n={i18n} onClose={() => setInfoOpen(false)} />
          ) : null}

          {open && imageError ? (
            <div className="pointer-events-none absolute inset-0 z-[10001] flex items-center justify-center p-6">
              <div className="pointer-events-auto flex max-w-sm flex-col items-center gap-3 rounded-xl border border-line bg-panel px-5 py-4 text-center text-ink shadow-paper">
                <p className="text-sm font-semibold">{i18n.error}</p>
                <p className="text-xs leading-5 text-ink-3">远端地址可能已过期，或服务端不允许跨域访问。</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={handleRetry}>
                    {i18n.retry}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={handleOpenInNewTab}>
                    {i18n.openInNewTab}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {open && slides.length === 0 && !slideError ? (
            <div className="absolute inset-0 z-[10003] flex items-center justify-center gap-2 bg-scrim/95 text-xs text-ink-3">
              <Spinner className="h-4 w-4" />
              正在打开图片…
            </div>
          ) : null}

          {open && slideError ? (
            <div className="absolute inset-0 z-[10003] flex items-center justify-center bg-scrim/95 p-6">
              <div className="w-full max-w-sm rounded-xl border border-line bg-panel p-5 text-ink shadow-paper">
                <p className="text-sm font-semibold">{i18n.error}</p>
                <p className="mt-2 break-words text-xs leading-5 text-ink-2">{slideError}</p>
                <div className="mt-4 flex justify-end">
                  <Button size="sm" variant="primary" onClick={onClose}>
                    {i18n.close}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {open && gridOpen ? (
            <div className="absolute inset-0 z-[10002] overflow-y-auto bg-scrim/95 p-5">
              <div className="mx-auto max-w-6xl space-y-4">
                <div className="flex items-center justify-between text-on-accent">
                  <h2 className="text-sm font-semibold">{i18n.grid}</h2>
                  <IconButton
                    label={i18n.close}
                    className="border-transparent text-on-accent/80 hover:bg-on-accent/10"
                    onClick={() => setGridOpen(false)}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                </div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {slides.map((slide, index) => (
                    <button
                      key={slide.src}
                      type="button"
                      onClick={() => {
                        navigateTo(index)
                        setGridOpen(false)
                      }}
                      className={cn(
                        'relative overflow-hidden rounded-lg border bg-panel/10 transition-colors',
                        index === currentIndex
                          ? 'border-accent ring-2 ring-accent/50'
                          : 'border-on-accent/20 hover:border-accent/60',
                      )}
                      aria-label={`跳到第 ${index + 1} 张`}
                    >
                      <img
                        src={slide.src}
                        alt={slide.alt ?? ''}
                        className="aspect-[4/3] w-full object-cover"
                        loading="lazy"
                      />
                      <span className="absolute bottom-1 left-1 rounded bg-scrim/70 px-1.5 py-0.5 font-mono text-[10px] text-on-accent">
                        {index + 1}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {open && helpOpen ? (
            <div className="absolute inset-0 z-[10002] flex items-center justify-center bg-scrim/80 p-5">
              <div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-panel p-5 text-ink shadow-paper">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">{i18n.shortcuts}</h2>
                  <IconButton size="sm" label={i18n.close} onClick={() => setHelpOpen(false)}>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </IconButton>
                </div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[11px] leading-5">
                  {SHORTCUTS.map(([key, label]) => (
                    <div key={key} className="flex justify-between gap-2">
                      <dt className="font-mono text-ink-3">{key}</dt>
                      <dd className="text-ink-2">{label}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          ) : null}
        </div>,
        document.body,
      )}
    </>
  )
}
