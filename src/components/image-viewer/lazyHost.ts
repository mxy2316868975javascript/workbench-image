import { lazy } from 'react'

/** 独立懒加载入口：Provider 本身不会把 YARL 带进首屏 chunk。 */
export const LazyImageViewerHost = lazy(() =>
  import('./ImageViewerHost').then((module) => ({ default: module.ImageViewerHost })),
)
