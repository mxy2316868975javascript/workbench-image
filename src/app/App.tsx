import { useEffect } from 'react'
import { HashRouter } from 'react-router-dom'
import { SettingsDialog, useSettingsStore } from '@/settings'
import { AboutDialog } from './dialogs/AboutDialog'
import { ErrorBoundary } from './providers/ErrorBoundary'
import { ThemeProvider } from './providers/ThemeProvider'
import { AppRoutes } from './router'

export function App() {
  useEffect(() => {
    void useSettingsStore.getState().initialize()
  }, [])

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <HashRouter>
          <AppRoutes />
          <AboutDialog />
          <SettingsDialog />
        </HashRouter>
      </ThemeProvider>
    </ErrorBoundary>
  )
}
