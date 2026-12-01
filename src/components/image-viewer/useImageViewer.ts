import { createContext, useContext } from 'react'
import type { ImageViewerApi } from './types'

export const ImageViewerContext = createContext<ImageViewerApi | null>(null)

export function useImageViewer(): ImageViewerApi {
  const api = useContext(ImageViewerContext)
  if (!api) {
    throw new Error('useImageViewer 必须在 ImageViewerProvider 内使用')
  }
  return api
}
