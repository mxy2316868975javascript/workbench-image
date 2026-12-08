import { ArrowRight, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useImageViewer } from '@/components/image-viewer'
import { useComicImage } from '@/features/comic/useComicImage'
import { useProjects } from '@/features/comic/useProjects'
import { exportProject, importProject } from '@/lib/backup/project'
import { listCharacters } from '@/lib/characters'
import { type ComicDraft, parseTitle } from '@/lib/comic'
import { loadProjectDraft } from '@/lib/db/projectDraft'
import type { ProjectRecord } from '@/lib/db/types'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import './darkroom.css'

const sample = new URL(`${import.meta.env.BASE_URL}last-train.svg`, document.baseURI).href

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(new Date(timestamp))
}

function ProjectCard({ project, active, onOpen }: { project: ProjectRecord; active: boolean; onOpen: () => void }) {
  const cover = useComicImage(project.coverImageId)
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex min-w-0 items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
        active ? 'border-accent/50 bg-accent-soft' : 'border-line bg-panel/70 hover:border-ink-3'
      }`}
    >
      <span className="flex h-11 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-bg">
        {cover ? (
          <img src={cover} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="text-[9px] text-ink-3">空白</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-ink">{project.name}</span>
        <span className="mt-0.5 block text-[10px] text-ink-3">更新于 {formatDate(project.updatedAt)}</span>
      </span>
    </button>
  )
}

export function HomePage() {
  const viewer = useImageViewer()
  const navigate = useNavigate()
  const projects = useProjects()
  const pushToast = useAppStore((state) => state.pushToast)
  const [draft, setDraft] = useState<ComicDraft | null>(null)
  const [characters, setCharacters] = useState<number | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!projects.activeId) {
      setDraft(null)
      return
    }
    let active = true
    void loadProjectDraft(projects.activeId)
      .then((value) => {
        if (active) setDraft(value)
      })
      .catch((error) => console.warn('[工作台] 无法读取当前项目', error))
    return () => {
      active = false
    }
  }, [projects.activeId])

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

  const page = draft?.pages.find((item) => item.panels.some((panel) => panel.selectedImageId || panel.selectedImage))
  const firstUrl = useComicImage(page?.panels[0].selectedImageId)
  const secondUrl = useComicImage(page?.panels[1].selectedImageId)
  const panelSource = (index: 0 | 1) => {
    const panel = page?.panels[index]
    if (!panel) return null
    return (index === 0 ? firstUrl : secondUrl) ?? panel.selectedImage
  }
  const pageNumber = draft && page ? draft.pages.indexOf(page) + 1 : 1
  const hasWork = Boolean(
    draft &&
      (draft.script.source.trim() ||
        draft.script.brief ||
        draft.script.beats.length ||
        draft.script.pagePlan.length ||
        draft.script.storyboard.length ||
        draft.pages.some((item) =>
          item.panels.some(
            (panel) => panel.title.trim() || panel.scene.trim() || panel.selectedImageId || panel.selectedImage,
          ),
        )),
  )
  const title = page
    ? draft?.script.pagePlan.find((item) => item.id === page.id)?.title || `第 ${pageNumber} 页`
    : '末班车'
  const missing = [!isEndpointConfigured(ENDPOINTS.text) && '文本', !isEndpointConfigured(ENDPOINTS.image) && '图片']
    .filter(Boolean)
    .join('、')

  const preview = () => {
    if (page) {
      viewer.open(
        page.panels.flatMap((panel, index) => {
          const src = panelSource(index as 0 | 1)
          return src
            ? [
                {
                  id: `${page.id}-${index}`,
                  src,
                  title: `${title} · 第 ${index + 1} 格`,
                  alt: panel.scene || `第 ${index + 1} 格画面`,
                },
              ]
            : []
        }),
      )
    } else {
      viewer.open([
        { id: 'sample-last-train', src: sample, title: '末班车 · 示例分镜', alt: '雨中的站台与车窗上的手印' },
      ])
    }
  }

  const openProject = (project: ProjectRecord) => {
    projects.select(project.id)
    navigate('/image')
  }

  const createProject = async () => {
    try {
      await projects.create('未命名项目')
      navigate('/image')
    } catch (error) {
      console.warn('[工作台] 新建项目失败', error)
    }
  }

  const handleExport = async () => {
    if (!projects.activeId || backupBusy) return
    setBackupBusy(true)
    try {
      await exportProject(projects.activeId)
      pushToast('success', '项目已导出')
    } catch (cause) {
      pushToast('error', `导出失败：${messageOf(cause)}`)
    } finally {
      setBackupBusy(false)
    }
  }

  const handleImport = async (file: File | null) => {
    if (!file || backupBusy) return
    setBackupBusy(true)
    try {
      const project = await importProject(file)
      await projects.refresh(project.id)
      pushToast('success', '项目已导入')
      navigate('/image')
    } catch (cause) {
      pushToast('error', `导入失败：${messageOf(cause)}`)
    } finally {
      setBackupBusy(false)
    }
  }

  return (
    <div className="darkroom-home">
      <figure>
        <button type="button" className="darkroom-print" onClick={preview} aria-label={`放大查看《${title}》`}>
          {page ? (
            <span className="darkroom-draft-page">
              {page.panels.map((panel, index) => {
                const src = panelSource(index as 0 | 1)
                return (
                  <span className="darkroom-frame" key={index === 0 ? 'top' : 'bottom'}>
                    {src ? (
                      <img src={src} alt={panel.scene || `第 ${index + 1} 格画面`} />
                    ) : (
                      <span className="darkroom-blank">第 {index + 1} 格 · 待绘</span>
                    )}
                    {panel.title && (
                      <span className="darkroom-panel-title">
                        {parseTitle(panel.title)
                          .map((line) => line.map((seg) => seg.text).join(''))
                          .join('\n')}
                      </span>
                    )}
                  </span>
                )
              })}
            </span>
          ) : (
            <img
              className="darkroom-artwork"
              src={sample}
              width="360"
              height="480"
              alt="《末班车》：雨夜站台的远景，切到车窗上的手印。"
            />
          )}
        </button>
        <figcaption className="darkroom-caption">
          <h1>
            {title} <small>· {page ? '我的草稿' : '示例分镜'}</small>
          </h1>
          <Link className="darkroom-action" to="/image">
            {hasWork ? '继续创作' : '开始做漫画'} <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </figcaption>
      </figure>

      <section className="mt-8 w-full max-w-3xl">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-3">最近项目</h2>
          <button
            type="button"
            onClick={() => void createProject()}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2 py-1 text-[11px] font-medium text-ink-2 hover:border-ink-3"
          >
            <Plus className="h-3 w-3" />
            新建项目
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={!projects.activeId || backupBusy}
            className="rounded-lg border border-line bg-panel px-2 py-1 text-[11px] font-medium text-ink-2 hover:border-ink-3 disabled:opacity-50"
          >
            导出当前
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={backupBusy}
            className="rounded-lg border border-line bg-panel px-2 py-1 text-[11px] font-medium text-ink-2 hover:border-ink-3 disabled:opacity-50"
          >
            导入项目
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null
              event.target.value = ''
              void handleImport(file)
            }}
          />
        </div>
        {projects.status === 'error' ? (
          <p className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
            读取项目失败：{projects.error}
          </p>
        ) : projects.status === 'loading' ? (
          <p className="text-xs text-ink-3">读取项目…</p>
        ) : projects.items.length === 0 ? (
          <p className="text-xs text-ink-3">还没有项目，新建一个开始。</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {projects.items.slice(0, 6).map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                active={project.id === projects.activeId}
                onOpen={() => openProject(project)}
              />
            ))}
          </div>
        )}
        {projects.migrationError ? (
          <p className="mt-2 rounded-xl border border-warn/35 bg-warn-soft px-3 py-2 text-[11px] text-warn">
            旧草稿迁移失败：{projects.migrationError}。旧数据仍在 IndexedDB，没有被覆盖。
          </p>
        ) : null}
      </section>

      <nav aria-label="创作工具" className="darkroom-tools">
        <Link to="/posts">
          图文工作台 <span>选题 · 画面 · 导出</span>
        </Link>
        <Link to="/characters">
          角色资产库 <span>{characters === null ? '' : `${characters} 张`}</span>
        </Link>
        <Link to="/perler">
          拼豆图纸 <span>原图 · 图纸 · 用色</span>
        </Link>
      </nav>
      {missing && <p className="darkroom-notice">{missing}模型尚未配置，仍可手动编辑。</p>}
    </div>
  )
}
