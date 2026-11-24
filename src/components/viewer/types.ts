/** 图片查看器的公共类型：图源、查看项、组件配置。 */
import type { ReactNode } from 'react'

export type ViewerSource = Blob | string

export interface ViewerItem {
  id: string
  /** 立即可用的图源；与 resolveSrc 二选一 */
  src?: ViewerSource
  /** 按需异步解析图源（如从 IndexedDB 取完整 Blob） */
  resolveSrc?: () => Promise<ViewerSource | undefined>
  title?: string
  caption?: string
  /** 远程图加载失败时的回退地址（如 jsDelivr） */
  fallbackSrc?: string
}

export interface ImageViewerProps {
  items: ViewerItem[]
  /** 受控索引，由调用方的 store 或局部 state 持有 */
  index: number
  onIndexChange: (next: number) => void
  onClose: () => void
  /** 非当前工作区的查看器传 false，停止响应键盘 */
  active?: boolean
  /** 顶栏标题前缀，如笔记标题 */
  title?: string
  /** 启用缩放与拖拽平移 */
  zoom?: boolean
  download?: boolean
  downloadName?: (item: ViewerItem, mime: string) => string
  /** 底部右侧业务操作（复制提示词、删除等） */
  actions?: (item: ViewerItem) => ReactNode
  /** 底部信息区（尺寸/耗时/token、对白/旁白等） */
  info?: (item: ViewerItem) => ReactNode
  /** 完全接管图片区渲染 */
  renderImage?: (item: ViewerItem) => ReactNode
}
