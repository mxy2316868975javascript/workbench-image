import { ArrowRight, Link2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SettingsButton } from '@/app/layout/SettingsButton'
import { listCharacters } from '@/lib/characters'
import { formatShortDateTime } from '@/lib/date-time'
import { listLinkImages } from '@/lib/db/linkImages'
import { listLinkProjects } from '@/lib/db/linkRepo'
import type { LinkProjectRecord } from '@/lib/db/types'
import { isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { platformLabel } from '@/lib/link/types'
import { useEndpoints } from '@/store/endpointStore'
import './darkroom.css'

function projectName(project: LinkProjectRecord): string {
  return project.draft.projectName || project.title || '未命名链接拆解'
}

function projectHref(project: LinkProjectRecord): string {
  return `/links?project=${encodeURIComponent(project.id)}`
}

/** 优先读落库的原图，失败或没有时退回草稿里的远程地址。 */
function useFeaturedImages(project: LinkProjectRecord | null): { urls: string[]; loading: boolean } {
  const [urls, setUrls] = useState<string[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!project) {
      setUrls([])
      setLoading(false)
      return
    }

    let active = true
    const created: string[] = []
    const remote = (project.draft.source?.imageUrls ?? []).slice(0, 2)
    setUrls([])
    setLoading(true)

    const applyRemote = () => {
      if (!active) return
      setUrls(remote)
      setLoading(false)
    }

    void listLinkImages(project.id)
      .then((rows) => {
        if (!active) return
        const sources = rows.filter((row) => row.kind === 'source').sort((a, b) => a.index - b.index)
        const generated = rows
          .filter((row) => row.kind === 'generated' || row.kind === 'sample')
          .sort((a, b) => a.index - b.index)
        const picked = (sources.length > 0 ? sources : generated).slice(0, 2)
        if (picked.length === 0) {
          applyRemote()
          return
        }
        for (const row of picked) created.push(URL.createObjectURL(row.blob))
        setUrls([...created])
        setLoading(false)
      })
      .catch((error) => {
        console.warn('[工作台] 无法读取拆解配图', error)
        applyRemote()
      })

    return () => {
      active = false
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [project])

  return { urls, loading }
}

function ProjectCard({ project }: { project: LinkProjectRecord }) {
  return (
    <Link
      to={projectHref(project)}
      className="flex min-w-0 items-center gap-2.5 rounded-xl border border-line bg-panel/70 px-2.5 py-2 text-left transition-colors hover:border-ink-3"
    >
      <span className="flex h-11 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-bg text-ink-3">
        <Link2 className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-ink">{projectName(project)}</span>
        <span className="mt-0.5 block text-[10px] text-ink-3">
          {platformLabel(project.platform)} · 更新于 {formatShortDateTime(project.updatedAt)}
        </span>
      </span>
    </Link>
  )
}

export function HomePage() {
  const [projects, setProjects] = useState<LinkProjectRecord[] | null>(null)
  const [projectsError, setProjectsError] = useState<string | null>(null)
  const [characters, setCharacters] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    void listLinkProjects()
      .then((rows) => {
        if (active) setProjects(rows)
      })
      .catch((error) => {
        console.warn('[工作台] 无法读取拆解记录', error)
        if (active) setProjectsError(messageOf(error))
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    listCharacters()
      .then((cards) => {
        if (active) setCharacters(cards.filter((card) => !card.archived).length)
      })
      .catch((error) => console.warn('[工作台] 无法读取角色数量', error))
    return () => {
      active = false
    }
  }, [])

  const featured = projects?.[0] ?? null
  const endpoints = useEndpoints()
  const { urls, loading } = useFeaturedImages(featured)
  const href = featured ? projectHref(featured) : '/links'
  const title = featured ? projectName(featured) : '还没有链接拆解'
  const missing = [!isEndpointConfigured(endpoints.text) && '文本', !isEndpointConfigured(endpoints.image) && '图片']
    .filter(Boolean)
    .join('、')

  return (
    <div className="darkroom-home">
      <div className="mb-2 hidden justify-end md:flex">
        <SettingsButton />
      </div>
      <figure>
        <Link to={href} className="darkroom-print" aria-label={featured ? `打开《${title}》` : '开始链接拆解'}>
          {urls.length === 2 ? (
            <span className="darkroom-draft-page">
              {urls.map((src, index) => (
                <span className="darkroom-frame" key={src}>
                  <img src={src} alt={`${title} 第 ${index + 1} 张`} />
                </span>
              ))}
            </span>
          ) : urls.length === 1 ? (
            <img className="darkroom-artwork" src={urls[0]} alt={title} />
          ) : (
            <span className="darkroom-empty">
              {featured ? (loading ? '读取配图中…' : '该项目暂无配图') : '还没有链接拆解记录'}
            </span>
          )}
        </Link>
        <figcaption className="darkroom-caption">
          <h1>
            {title} <small>· {featured ? platformLabel(featured.platform) : '从一条链接开始'}</small>
          </h1>
          <Link className="darkroom-action" to={href}>
            {featured ? '继续拆解' : '开始拆解'} <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </figcaption>
      </figure>

      <section className="mt-8 w-full max-w-3xl">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-3">最近拆解</h2>
          <Link
            to="/links"
            className="rounded-lg border border-line bg-panel px-2 py-1 text-[11px] font-medium text-ink-2 hover:border-ink-3"
          >
            全部记录
          </Link>
        </div>
        {projectsError ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
            读取拆解记录失败：{projectsError}
          </p>
        ) : projects === null ? (
          <p className="text-xs text-ink-3">读取拆解记录…</p>
        ) : projects.length === 0 ? (
          <p className="text-xs text-ink-3">还没有记录，去链接拆解页开始。</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {projects.slice(0, 6).map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </section>

      <nav aria-label="工具" className="darkroom-tools">
        <Link to="/links">
          链接拆解 <span>{projects === null ? '' : `${projects.length} 条`}</span>
        </Link>
        <Link to="/characters">
          角色资产库 <span>{characters === null ? '' : `${characters} 张`}</span>
        </Link>
      </nav>
      {missing && <p className="darkroom-notice">{missing}模型尚未配置，仍可手动编辑。</p>}
    </div>
  )
}
