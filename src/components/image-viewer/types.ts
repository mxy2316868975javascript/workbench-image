import type { ReactNode } from 'react'

export type ViewerImageSource = string | Blob

/** 查看器对外接收的图片描述，业务层只负责填数据。 */
export interface ViewerImage {
  id: string
  src: ViewerImageSource
  alt?: string
  title?: string
  thumbnail?: string
  width?: number
  height?: number
  mimeType?: string
  byteSize?: number
  createdAt?: number
  /** 下载时的文件名，不含扩展名也可以 */
  downloadName?: string
  /** 业务自定义数据，信息面板按文本展示 */
  meta?: Record<string, string | number | boolean | null>
}

export type ViewerBackground = 'dark' | 'paper' | 'checker'

export interface ViewerZoomOptions {
  /** 相对适应窗口的最小倍数，默认 0.25 */
  min: number
  /** 相对原图像素的最大倍数，默认 8 */
  max: number
  wheel: boolean
  doubleClick: 'fit' | 'actual' | number
  step: number
}

export interface ViewerI18n {
  close: string
  previous: string
  next: string
  zoomIn: string
  zoomOut: string
  fit: string
  actualSize: string
  rotateLeft: string
  rotateRight: string
  flipHorizontal: string
  flipVertical: string
  background: string
  thumbnails: string
  slideshow: string
  pauseSlideshow: string
  info: string
  copy: string
  download: string
  downloadView: string
  share: string
  pickColor: string
  grid: string
  shortcuts: string
  fullscreen: string
  exitFullscreen: string
  reset: string
  loading: string
  error: string
  copySuccess: string
  copyFailed: string
  downloadFailed: string
  openInNewTab: string
  retry: string
  delete: string
  deleteConfirm: string
  imageInfo: string
  fileName: string
  dimensions: string
  format: string
  fileSize: string
  createdAt: string
  metadata: string
  closeInfo: string
  shortcutHelp: string
}

export interface ViewerOptions {
  loop: boolean
  closeOnBackdrop: boolean
  closeOnSwipeDown: boolean
  showThumbnails: 'auto' | boolean
  thumbnailPosition: 'bottom' | 'start' | 'end'
  showInfo: boolean
  showToolbar: boolean
  allowDownload: boolean
  allowCopy: boolean
  allowShare: boolean
  allowDelete: boolean
  zoom: ViewerZoomOptions
  panBounds: 'contain' | 'free'
  background: ViewerBackground
  slideshowInterval: number
  preload: number
  keyboard: boolean
  animations: boolean | 'auto'
  i18n: ViewerI18n
}

export interface ViewerCallbacks {
  onOpenChange?: (open: boolean) => void
  onIndexChange?: (index: number) => void
  onLoad?: (image: ViewerImage, index: number, size: { width: number; height: number }) => void
  onError?: (image: ViewerImage, index: number, error: Error) => void
  onDownload?: (image: ViewerImage, index: number) => void | Promise<void>
  onDelete?: (image: ViewerImage, index: number) => void | Promise<void>
  onClose?: () => void
}

/** 业务自定义工具条动作。 */
export interface ViewerAction {
  id: string
  label: string
  icon?: ReactNode
  onSelect: (image: ViewerImage, index: number) => void | Promise<void>
  isDisabled?: (image: ViewerImage) => boolean
}

export interface ViewerOptionOverrides {
  loop?: boolean
  closeOnBackdrop?: boolean
  closeOnSwipeDown?: boolean
  showThumbnails?: 'auto' | boolean
  thumbnailPosition?: 'bottom' | 'start' | 'end'
  showInfo?: boolean
  showToolbar?: boolean
  allowDownload?: boolean
  allowCopy?: boolean
  allowShare?: boolean
  allowDelete?: boolean
  zoom?: Partial<ViewerZoomOptions>
  panBounds?: 'contain' | 'free'
  background?: ViewerBackground
  slideshowInterval?: number
  preload?: number
  keyboard?: boolean
  animations?: boolean | 'auto'
  i18n?: Partial<ViewerI18n>
}

export interface OpenViewerOptions extends ViewerOptionOverrides {
  actions?: ViewerAction[]
  callbacks?: ViewerCallbacks
}

export interface ImageViewerApi {
  open: (images: ViewerImage[], index?: number, options?: OpenViewerOptions) => void
  close: () => void
  next: () => void
  prev: () => void
  goTo: (index: number) => void
}

export interface ViewerHostHandle {
  next: () => void
  prev: () => void
  goTo: (index: number) => void
  close: () => void
}

/** 受控组件 props，供不方便使用全局 Provider 的场景。 */
export interface ImageViewerProps {
  images: ViewerImage[]
  open: boolean
  index?: number
  defaultIndex?: number
  options?: ViewerOptionOverrides
  actions?: ViewerAction[]
  callbacks?: ViewerCallbacks
  onOpenChange?: (open: boolean) => void
  onIndexChange?: (index: number) => void
  onClose?: () => void
  className?: string
}
