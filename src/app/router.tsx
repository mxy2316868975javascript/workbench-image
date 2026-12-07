import { lazy, type ReactNode, Suspense } from 'react'
import { createHashRouter, useParams } from 'react-router-dom'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { AppShell } from './AppShell'
import { AboutDialog } from './dialogs/AboutDialog'

const CharactersPage = lazy(() =>
  import('@/features/characters').then((module) => ({ default: module.CharactersPage })),
)
const ComicStudioPage = lazy(() => import('@/features/comic').then((module) => ({ default: module.ComicStudioPage })))
const DrawPage = lazy(() => import('@/features/draw').then((module) => ({ default: module.DrawPage })))
const LabPage = lazy(() => import('@/features/lab').then((module) => ({ default: module.LabPage })))
const PerlerPage = lazy(() => import('@/features/perler').then((module) => ({ default: module.PerlerPage })))
const PostsRoute = lazy(() => import('@/features/workbench').then((module) => ({ default: module.PostsRoute })))
const WorkbenchPage = lazy(() => import('@/features/workbench').then((module) => ({ default: module.WorkbenchPage })))
const WorkflowGraphRoute = lazy(() =>
  import('@/features/workbench').then((module) => ({ default: module.WorkflowGraphRoute })),
)

function loading(label: string, page: ReactNode) {
  return <Suspense fallback={<p className="px-6 py-10 text-xs text-ink-3">加载{label}…</p>}>{page}</Suspense>
}

function PostWorkbenchRoute() {
  const { id } = useParams<{ id: string }>()
  return <WorkbenchPage postId={id} />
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
      { path: 'draw', element: loading('生图', <DrawPage />) },
      { path: 'image', element: loading('漫画', <ComicStudioPage />) },
      { path: 'lab', element: loading('链路验证', <LabPage />) },
      { path: 'perler', element: loading('拼豆', <PerlerPage />) },
      { path: 'posts', element: loading('图文', <PostsRoute />) },
      { path: 'posts/:id', element: loading('图文工作台', <PostWorkbenchRoute />) },
      { path: 'posts/:id/workflow', element: loading('工作流', <WorkflowGraphRoute />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
