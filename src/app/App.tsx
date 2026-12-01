import { RouterProvider } from 'react-router-dom'
import { ImageViewerProvider } from '@/components/image-viewer'
import { ErrorBoundary } from './providers/ErrorBoundary'
import { router } from './router'

export function App() {
  return (
    <ErrorBoundary>
      <ImageViewerProvider>
        <RouterProvider router={router} />
      </ImageViewerProvider>
    </ErrorBoundary>
  )
}
