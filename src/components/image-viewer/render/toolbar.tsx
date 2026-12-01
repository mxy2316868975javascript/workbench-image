import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FlipHorizontal2,
  FlipVertical2,
  HelpCircle,
  Images,
  Info,
  LayoutGrid,
  Maximize,
  Minimize,
  Palette,
  Pause,
  Pipette,
  Play,
  RotateCcw,
  RotateCw,
  Scan,
  Share2,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { ViewerAction, ViewerBackground, ViewerI18n, ViewerImage } from '../types'

interface ViewerToolbarProps {
  visible: boolean
  currentIndex: number
  total: number
  title: string
  zoomPercent: number
  canZoom: boolean
  isFullscreen: boolean
  background: ViewerBackground
  flipX: boolean
  flipY: boolean
  infoOpen: boolean
  thumbnailsVisible: boolean
  slideshowPlaying: boolean
  canThumbnails: boolean
  canSlideshow: boolean
  actions: ViewerAction[]
  currentImage: ViewerImage | undefined
  i18n: ViewerI18n
  showInfo: boolean
  allowDownload: boolean
  allowCopy: boolean
  allowDelete: boolean
  allowShare: boolean
  onClose: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  onActual: () => void
  onRotateLeft: () => void
  onRotateRight: () => void
  onFlipHorizontal: () => void
  onFlipVertical: () => void
  onReset: () => void
  onCycleBackground: () => void
  onToggleThumbnails: () => void
  onToggleSlideshow: () => void
  onToggleInfo: () => void
  onCopy: () => void
  onDownload: () => void
  onOpenInNewTab: () => void
  onDelete: () => void
  onDownloadView: () => void
  onShare: () => void
  onPickColor: () => void
  onToggleGrid: () => void
  onToggleHelp: () => void
  onToggleFullscreen: () => void
  onAction: (action: ViewerAction) => void
}

const BUTTON_CLASS = 'h-10 w-10 border-transparent text-ink-2 hover:bg-hover hover:text-ink md:h-9 md:w-9'

function ToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <IconButton
      label={label}
      active={active}
      disabled={disabled}
      onClick={onClick}
      aria-pressed={active ? true : undefined}
      className={cn(
        BUTTON_CLASS,
        active && 'border-accent/50 bg-accent/25 text-ink',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      {children}
    </IconButton>
  )
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-on-accent/20 sm:block" />
}

export function ViewerToolbar({
  visible,
  currentIndex,
  total,
  title,
  zoomPercent,
  canZoom,
  isFullscreen,
  background,
  flipX,
  flipY,
  infoOpen,
  thumbnailsVisible,
  slideshowPlaying,
  canThumbnails,
  canSlideshow,
  actions,
  currentImage,
  i18n,
  showInfo,
  allowDownload,
  allowCopy,
  allowDelete,
  allowShare,
  onClose,
  onZoomIn,
  onZoomOut,
  onFit,
  onActual,
  onRotateLeft,
  onRotateRight,
  onFlipHorizontal,
  onFlipVertical,
  onReset,
  onCycleBackground,
  onToggleThumbnails,
  onToggleSlideshow,
  onToggleInfo,
  onCopy,
  onDownload,
  onOpenInNewTab,
  onDelete,
  onDownloadView,
  onShare,
  onPickColor,
  onToggleGrid,
  onToggleHelp,
  onToggleFullscreen,
  onAction,
}: ViewerToolbarProps) {
  return (
    <div className={cn('wb-viewer-topbar', !visible && 'wb-toolbar-hidden')} inert={!visible}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="wb-viewer-index shrink-0 rounded-md bg-hover px-2 py-1 font-mono text-[11px] text-ink-2">
          {currentIndex + 1} / {total}
        </span>
        {title ? <span className="wb-viewer-title min-w-0 truncate text-xs text-ink-2">{title}</span> : null}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-0.5">
        <button
          type="button"
          onClick={onFit}
          disabled={!canZoom}
          className="h-10 shrink-0 cursor-pointer rounded-lg px-2 font-mono text-[11px] text-ink-2 transition-colors hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 md:h-9"
          title={i18n.fit}
          aria-label={i18n.fit}
        >
          {zoomPercent}%
        </button>
        <ToolbarButton label={i18n.zoomOut} disabled={!canZoom} onClick={onZoomOut}>
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.zoomIn} disabled={!canZoom} onClick={onZoomIn}>
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.fit} disabled={!canZoom} onClick={onFit}>
          <Scan className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.actualSize} disabled={!canZoom} onClick={onActual}>
          <span className="font-mono text-[10px] font-semibold">1:1</span>
        </ToolbarButton>

        <Divider />

        <ToolbarButton label={i18n.rotateLeft} disabled={!canZoom} onClick={onRotateLeft}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.rotateRight} disabled={!canZoom} onClick={onRotateRight}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.flipHorizontal} active={flipX} disabled={!canZoom} onClick={onFlipHorizontal}>
          <FlipHorizontal2 className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.flipVertical} active={flipY} disabled={!canZoom} onClick={onFlipVertical}>
          <FlipVertical2 className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.reset} onClick={onReset}>
          <Undo2 className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>

        <Divider />

        <ToolbarButton
          label={slideshowPlaying ? i18n.pauseSlideshow : i18n.slideshow}
          active={slideshowPlaying}
          disabled={!canSlideshow}
          onClick={onToggleSlideshow}
        >
          {slideshowPlaying ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
        </ToolbarButton>
        <ToolbarButton
          label={i18n.thumbnails}
          active={thumbnailsVisible}
          disabled={!canThumbnails}
          onClick={onToggleThumbnails}
        >
          <Images className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>

        <ToolbarButton label={i18n.background} onClick={onCycleBackground}>
          <Palette className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.grid} onClick={onToggleGrid}>
          <LayoutGrid className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label={i18n.shortcuts} onClick={onToggleHelp}>
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={isFullscreen ? i18n.exitFullscreen : i18n.fullscreen}
          active={isFullscreen}
          onClick={onToggleFullscreen}
        >
          {isFullscreen ? (
            <Minimize className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Maximize className="h-4 w-4" aria-hidden="true" />
          )}
        </ToolbarButton>

        {showInfo ? (
          <ToolbarButton label={i18n.info} active={infoOpen} onClick={onToggleInfo}>
            <Info className="h-4 w-4" aria-hidden="true" />
          </ToolbarButton>
        ) : null}
        <ToolbarButton label={i18n.pickColor} disabled={!currentImage} onClick={onPickColor}>
          <Pipette className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        {allowCopy ? (
          <ToolbarButton label={i18n.copy} disabled={!currentImage} onClick={onCopy}>
            <Copy className="h-4 w-4" aria-hidden="true" />
          </ToolbarButton>
        ) : null}
        {allowDownload ? (
          <ToolbarButton label={i18n.download} disabled={!currentImage} onClick={onDownload}>
            <Download className="h-4 w-4" aria-hidden="true" />
          </ToolbarButton>
        ) : null}
        <ToolbarButton label={i18n.openInNewTab} disabled={!currentImage} onClick={onOpenInNewTab}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
        {allowDownload ? (
          <ToolbarButton label={i18n.downloadView} disabled={!currentImage} onClick={onDownloadView}>
            <FileDown className="h-4 w-4" aria-hidden="true" />
          </ToolbarButton>
        ) : null}
        {allowShare ? (
          <ToolbarButton label={i18n.share} disabled={!currentImage} onClick={onShare}>
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </ToolbarButton>
        ) : null}
        {allowDelete ? (
          <ToolbarButton label={i18n.delete} disabled={!currentImage} onClick={onDelete}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </ToolbarButton>
        ) : null}

        {actions.map((action) => (
          <ToolbarButton
            key={action.id}
            label={action.label}
            disabled={!currentImage || action.isDisabled?.(currentImage) === true}
            onClick={() => onAction(action)}
          >
            {action.icon ?? <Check className="h-4 w-4" aria-hidden="true" />}
          </ToolbarButton>
        ))}

        <Divider />

        <ToolbarButton label={i18n.close} onClick={onClose}>
          <X className="h-4 w-4" aria-hidden="true" />
        </ToolbarButton>
      </div>

      <span className="sr-only">
        {background === 'dark' ? '暗房背景' : background === 'paper' ? '纸色背景' : '棋盘背景'}
      </span>
    </div>
  )
}
