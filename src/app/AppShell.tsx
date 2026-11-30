import { Outlet } from 'react-router-dom'
import { ActivityPanel } from './layout/ActivityPanel'
import { StatusBar } from './layout/StatusBar'
import { ToastViewport } from './layout/ToastViewport'
import { TopBar } from './layout/TopBar'

export function AppShell() {
  return (
    <div className="grid h-full grid-rows-[auto_1fr_auto_auto] overflow-hidden">
      <TopBar />
      <main className="min-h-0 overflow-y-auto">
        <Outlet />
      </main>
      <ActivityPanel />
      <StatusBar />
      <ToastViewport />
    </div>
  )
}
