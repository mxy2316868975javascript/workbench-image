import { HashRouter } from 'react-router-dom'
import { AboutDialog } from './dialogs/AboutDialog'
import { ErrorBoundary } from './providers/ErrorBoundary'
import { AppRoutes } from './router'

export function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <AppRoutes />
        <AboutDialog />
      </HashRouter>
    </ErrorBoundary>
  )
}
