import { lazy, type ReactNode, Suspense } from 'react'
import { createHashRouter, Navigate } from 'react-router-dom'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { AppShell } from './AppShell'
import { AboutDialog } from './dialogs/AboutDialog'

const CharactersPage = lazy(() =>
  import('@/features/characters').then((module) => ({ default: module.CharactersPage })),
)
const LinksPage = lazy(() => import('@/features/links').then((module) => ({ default: module.LinksPage })))
const NailsPage = lazy(() => import('@/features/nails').then((module) => ({ default: module.NailsPage })))
const WorkflowPage = lazy(() => import('@/pages/WorkflowPage').then((module) => ({ default: module.WorkflowPage })))

function loading(label: string, page: ReactNode) {
  return <Suspense fallback={<p className="px-6 py-10 text-xs text-ink-3">加载{label}…</p>}>{page}</Suspense>
}

export const router = createHashRouter([
  {
    element: (
      <>
        <AppShell />
        <AboutDialog />
      </>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: 'characters', element: loading('角色卡', <CharactersPage />) },
      { path: 'links', element: loading('链接拆解', <LinksPage />) },
      { path: 'nails', element: loading('美甲工作台', <NailsPage />) },
      { path: 'workflow', element: loading('工作流', <WorkflowPage />) },
      { path: 'image', element: <Navigate to="/" replace /> },
      { path: 'lab', element: <Navigate to="/" replace /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
