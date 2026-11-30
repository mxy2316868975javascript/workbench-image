import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { AppShell } from './AppShell'

const SkillsPage = lazy(() => import('@/features/skills').then((module) => ({ default: module.SkillsPage })))
const CharactersPage = lazy(() =>
  import('@/features/characters').then((module) => ({ default: module.CharactersPage })),
)
const ComicStudioPage = lazy(() => import('@/features/comic').then((module) => ({ default: module.ComicStudioPage })))

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route
          path="skills"
          element={
            <Suspense fallback={<div className="px-6 py-10 text-xs text-ink-3">加载技能…</div>}>
              <SkillsPage />
            </Suspense>
          }
        />
        <Route
          path="characters"
          element={
            <Suspense fallback={<div className="px-6 py-10 text-xs text-ink-3">加载角色卡…</div>}>
              <CharactersPage />
            </Suspense>
          }
        />
        <Route
          path="image"
          element={
            <Suspense fallback={<div className="px-6 py-10 text-xs text-ink-3">加载生图…</div>}>
              <ComicStudioPage />
            </Suspense>
          }
        />
        <Route path="ip" element={<Navigate to="/characters" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
