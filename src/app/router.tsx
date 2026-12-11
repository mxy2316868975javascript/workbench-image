import { lazy, type ReactNode, Suspense } from 'react'
import { createHashRouter } from 'react-router-dom'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { AppShell } from './AppShell'
import { AboutDialog } from './dialogs/AboutDialog'

const CharactersPage = lazy(() =>
  import('@/features/characters').then((module) => ({ default: module.CharactersPage })),
)
const ComicStudioPage = lazy(() => import('@/features/comic').then((module) => ({ default: module.ComicStudioPage })))
const LabPage = lazy(() => import('@/features/lab').then((module) => ({ default: module.LabPage })))
const LinksPage = lazy(() => import('@/features/links').then((module) => ({ default: module.LinksPage })))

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
      { path: 'image', element: loading('漫画', <ComicStudioPage />) },
      { path: 'links', element: loading('链接拆解', <LinksPage />) },
      { path: 'lab', element: loading('创作', <LabPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
