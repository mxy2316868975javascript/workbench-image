/** 正文配图工作区：项目列表 + 单张 / 古风双格 / ADHD 卡片。 */
import { useEffect } from 'react'
import {
  FileText,
  ListChecks,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldCheck,
  Trash2,
  Wand2,
} from 'lucide-react'
import { illustrationStore, useIllustrationStore } from '../../store/illustrationStore'
import { store, useStore } from '../../store/store'
import { countDoneShots, shotTaskStatus } from '../../lib/illustration/project'
import type { TaskRecord } from '../../lib/types'
import { Button } from '../ui'
import { AsyncImage } from '../viewer'
import { ClassicWorkspace } from '../comic/ClassicWorkspace'
import { AdhdWorkspace } from './AdhdWorkspace'
import { DigestStep } from './DigestStep'
import { ShotListStep } from './ShotListStep'
import { GenerateStep } from './GenerateStep'
import { ReviewStep } from './ReviewStep'
import { DeliverStep } from './DeliverStep'
import { IllustrationLightbox } from './IllustrationLightbox'
import { IllustrationSettingsDialog } from './IllustrationSettingsDialog'
import { SourceSyncBanner } from './SourceSyncBanner'

const STEPS = [
  { id: 1 as const, icon: FileText, label: '消化正文' },
  { id: 2 as const, icon: ListChecks, label: '先出配图策略' },
  { id: 3 as const, icon: Wand2, label: '单张生成' },
  { id: 4 as const, icon: ShieldCheck, label: '检查与迭代' },
  { id: 5 as const, icon: Package, label: '保存交付' },
]

export function IllustrationWorkspace() {
  const { loaded, projects, projectOrder, activeProjectId, activeStep, contentMode } =
    useIllustrationStore()
  const { mangaLeftOpen, tasks, demo } = useStore()
  // 古风双格和 ADHD 卡片是单页工作区，不用五步导航
  const steps = contentMode === 'single' ? STEPS : []

  useEffect(() => {
    if (!demo) void illustrationStore.init()
  }, [demo])

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-ink-3">
        {demo ? '演示模式不加载正文配图项目；配置端点后可在本地使用完整流程。' : '正在打开配图项目…'}
      </div>
    )
  }

  const project = activeProjectId ? projects[activeProjectId] : undefined

  return (
    <>
      <div className="flex h-full min-h-0 w-full">
        <aside
          className={`hidden min-h-0 shrink-0 flex-col overflow-hidden bg-panel transition-[width] duration-300 ease-in-out lg:flex ${
            mangaLeftOpen ? 'w-[280px]' : 'w-0'
          }`}
        >
          <div className="flex h-full w-[280px] shrink-0 flex-col border-r border-line">
            <ProjectList tasks={tasks} />
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-2 lg:hidden">
            <FileText className="h-4 w-4 shrink-0 text-accent" />
            <select
              value={activeProjectId ?? ''}
              onChange={(event) => illustrationStore.setActiveProject(event.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[13px] text-ink"
            >
              {projectOrder.length === 0 && <option value="">（无项目）</option>}
              {projectOrder.map((id) => (
                <option key={id} value={id}>
                  {projects[id].title}
                </option>
              ))}
            </select>
            <Button size="sm" onClick={() => illustrationStore.createProject()}>
              <Plus className="h-3.5 w-3.5" /> 新建
            </Button>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
              <button
                type="button"
                onClick={() => store.toggleMangaLeftPanel()}
                title={mangaLeftOpen ? '收起项目列表' : '展开项目列表'}
                className={`hidden h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors cursor-pointer lg:flex ${
                  mangaLeftOpen ? 'text-accent hover:bg-accent-soft' : 'text-ink-3 hover:bg-hover hover:text-ink'
                }`}
              >
                {mangaLeftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
              </button>
              {steps.map(({ id, icon: Icon, label }, index) => {
                const active = activeStep === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => illustrationStore.setActiveStep(id)}
                    className={`relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                      active ? 'text-accent' : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="tabular-nums">{id}</span>
                    {label}
                    {index < steps.length - 1 && <span className="ml-1 text-ink-3">→</span>}
                    {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />}
                  </button>
                )
              })}
            </div>
            <div className="flex shrink-0 rounded-lg border border-line bg-bg p-0.5">
              {[
                {
                  id: 'single',
                  label: '单张配图',
                  active: contentMode === 'single',
                  onSelect: () => illustrationStore.setContentMode('single'),
                },
                {
                  id: 'classic',
                  label: '古风双格',
                  active: contentMode === 'classic',
                  onSelect: () => illustrationStore.setContentMode('classic'),
                },
                {
                  id: 'adhd',
                  label: 'ADHD 卡片',
                  active: contentMode === 'adhd',
                  onSelect: () => illustrationStore.setContentMode('adhd'),
                },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onSelect}
                  className={`flex h-6.5 items-center rounded-md px-2 text-[10px] font-medium transition-colors cursor-pointer ${
                    item.active
                      ? 'bg-accent-soft text-accent'
                      : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {contentMode === 'classic' ? (
              <ClassicWorkspace />
            ) : contentMode === 'adhd' ? (
              <AdhdWorkspace />
            ) : !project ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-ink-3">
                <FileText className="h-10 w-10 opacity-40" />
                <div className="text-sm">还没有配图项目</div>
                <Button variant="primary" onClick={() => illustrationStore.createProject()}>
                  <Plus className="h-4 w-4" /> 新建配图项目
                </Button>
              </div>
            ) : (
              <>
                <SourceSyncBanner />
                <div className={activeStep === 1 ? 'block' : 'hidden'}><DigestStep /></div>
                <div className={activeStep === 2 ? 'block' : 'hidden'}><ShotListStep /></div>
                <div className={activeStep === 3 ? 'block' : 'hidden'}><GenerateStep /></div>
                <div className={activeStep === 4 ? 'block' : 'hidden'}><ReviewStep /></div>
                <div className={activeStep === 5 ? 'block' : 'hidden'}><DeliverStep /></div>
              </>
            )}
          </div>
        </section>
      </div>

      <IllustrationLightbox />
      <IllustrationSettingsDialog />
    </>
  )
}

function ProjectList({ tasks }: { tasks: Record<string, TaskRecord> }) {
  const { projects, projectOrder, activeProjectId } = useIllustrationStore()

  return (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2.5">
        <span className="text-xs font-semibold text-ink">配图项目</span>
        <Button size="sm" onClick={() => illustrationStore.createProject()}>
          <Plus className="h-3.5 w-3.5" /> 新建
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2.5">
        {projectOrder.map((id) => {
          const project = projects[id]
          const done = countDoneShots(project, tasks)
          const active = id === activeProjectId
          const classicCells = (project.classic?.pages ?? []).flatMap((page) => [page.top, page.bottom])
          const adhdCards = project.adhd?.cards ?? []
          const cells = [...classicCells, ...adhdCards]
          const cellsDone = cells.filter(
            (cell) => shotTaskStatus(cell, cell.taskId ? tasks[cell.taskId] : undefined) === 'done',
          ).length
          const coverShot = project.shots.find(
            (shot) => !!shot.taskId && !!tasks[shot.taskId]?.imageIds.length,
          )
          const coverTaskId =
            cells.find((cell) => !!cell.taskId && !!tasks[cell.taskId]?.imageIds.length)?.taskId ??
            coverShot?.taskId
          return (
            <div
              key={id}
              onClick={() => illustrationStore.setActiveProject(id)}
              className={`group flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 transition-colors ${
                active ? 'border-accent bg-accent-soft' : 'border-line bg-bg hover:border-accent'
              }`}
            >
              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-line bg-subtle">
                {coverTaskId ? (
                  <ProjectCover taskId={coverTaskId} />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <FileText className="h-4 w-4 text-ink-3" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className={`truncate text-[13px] font-medium ${active ? 'text-accent' : 'text-ink'}`}>
                  {project.title}
                </div>
                <div className="truncate text-[11px] text-ink-3">
                  {adhdCards.length > 0
                    ? `${adhdCards.length} 张卡 · ${cellsDone} 张有插画`
                    : classicCells.length > 0
                      ? `${project.classic?.pages.length ?? 0} 页 · ${cellsDone}/${classicCells.length} 格完成`
                      : `${project.shots.length} 张 · ${done} 完成`}
                </div>
              </div>
              <button
                type="button"
                title="删除项目"
                onClick={(event) => {
                  event.stopPropagation()
                  store.requestConfirm({
                    title: '删除配图项目',
                    message: `删除「${project.title}」？文章、shot list 和 QA 结果都会删除；已生成的图片仍保留在历史里。`,
                    confirmText: '删除',
                    run: () => void illustrationStore.deleteProject(id),
                  })
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-3 opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover:opacity-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
        {projectOrder.length === 0 && (
          <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-3">
            还没有项目，点击「新建」开始正文配图。
          </div>
        )}
      </div>
    </>
  )
}

function ProjectCover({ taskId }: { taskId: string }) {
  const { tasks, images } = useStore()
  const task = tasks[taskId]
  const image = task?.imageIds[0] ? images[task.imageIds[0]] : undefined
  if (!image) {
    return (
      <div className="flex h-full items-center justify-center">
        <FileText className="h-4 w-4 text-ink-3" />
      </div>
    )
  }
  return (
    <AsyncImage
      blob={image.thumbBlob ?? image.blob}
      alt="项目封面"
      className="h-full w-full object-cover"
    />
  )
}
