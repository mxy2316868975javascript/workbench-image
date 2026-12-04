/** 项目列表与当前项目；首次打开时迁移旧草稿并在空库创建默认项目。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { getActiveProjectId, setActiveProjectId } from '@/lib/active-project'
import { ensureLegacyWorkspaceMigrated, getLegacyMigrationError } from '@/lib/db/migrate'
import { createProject, deleteProject, duplicateProject, listProjects, renameProject } from '@/lib/db/projects'
import type { ProjectRecord } from '@/lib/db/types'
import { messageOf } from '@/lib/errors'

type Status = 'loading' | 'ready' | 'error'

export function useProjects() {
  const [items, setItems] = useState<ProjectRecord[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState('')
  const [migrationError, setMigrationError] = useState<string | null>(null)
  const request = useRef(0)

  const refresh = useCallback(async (selectId?: string | null) => {
    const token = ++request.current
    setStatus('loading')
    try {
      await ensureLegacyWorkspaceMigrated()
      const [projects, legacyError] = await Promise.all([listProjects(), getLegacyMigrationError()])
      if (token !== request.current) return

      let next = projects
      if (next.length === 0) {
        const created = await createProject('未命名项目')
        if (token !== request.current) return
        next = [created]
      }

      const preferred = selectId ?? getActiveProjectId()
      const active = next.find((project) => project.id === preferred)?.id ?? next[0]?.id ?? null
      setItems(next)
      setActiveId(active)
      setActiveProjectId(active)
      setMigrationError(legacyError)
      setError('')
      setStatus('ready')
    } catch (cause) {
      if (token !== request.current) return
      setError(messageOf(cause))
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const select = useCallback(
    (id: string) => {
      if (!items.some((project) => project.id === id)) return
      setActiveId(id)
      setActiveProjectId(id)
    },
    [items],
  )

  const create = useCallback(
    async (name = '未命名项目') => {
      const project = await createProject(name)
      await refresh(project.id)
      return project
    },
    [refresh],
  )

  const rename = useCallback(
    async (id: string, name: string) => {
      await renameProject(id, name)
      await refresh(id)
    },
    [refresh],
  )

  const remove = useCallback(
    async (id: string) => {
      await deleteProject(id)
      await refresh(activeId === id ? null : activeId)
    },
    [activeId, refresh],
  )

  const duplicate = useCallback(
    async (id: string) => {
      const project = await duplicateProject(id)
      await refresh(project.id)
      return project
    },
    [refresh],
  )

  return {
    items,
    activeId,
    active: items.find((project) => project.id === activeId) ?? null,
    status,
    error,
    migrationError,
    refresh,
    select,
    create,
    rename,
    remove,
    duplicate,
  }
}
