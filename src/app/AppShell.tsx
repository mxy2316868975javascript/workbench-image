import { Outlet } from 'react-router-dom'
import { ActivityPanel } from './layout/ActivityPanel'
import { AppRail } from './layout/AppRail'
import { StatusBar } from './layout/StatusBar'
import { ToastViewport } from './layout/ToastViewport'

export function AppShell() {
  return (
    <div className="flex h-full flex-col overflow-hidden md:flex-row">
      <AppRail />
      <div className="grid min-h-0 min-w-0 flex-1 grid-rows-[1fr_auto_auto] overflow-hidden">
        <main className="min-h-0 overflow-y-auto">
          <Outlet />
        </main>
        <ActivityPanel />
        <StatusBar />
      </div>
      <ToastViewport />
    </div>
  )
}
