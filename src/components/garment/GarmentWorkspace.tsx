/** 服装拆解工作区：项目栏 + 五步流程（上传拆解 → 拆解卡 → 部件图 → 拆解图 → 仿制） */
import { useEffect, useState } from 'react'
import {
  Images,
  LayoutTemplate,
  ListChecks,
  Plus,
  ScanSearch,
  Settings2,
  Shirt,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { garmentStore, useGarmentStore } from '../../store/garmentStore'
import { store, useStore } from '../../store/store'
import { Button, Modal } from '../ui'
import { AsyncImage } from '../viewer'
import { ImportStep } from './ImportStep'
import { SpecStep } from './SpecStep'
import { PartsStep } from './PartsStep'
import { SheetStep } from './SheetStep'
import { VariantStep } from './VariantStep'
import { EndpointCard } from './EndpointCard'
import type { GarmentProject } from '../../lib/garment/types'

const STEPS = [
  { id: 1 as const, icon: ScanSearch, label: '上传拆解' },
  { id: 2 as const, icon: ListChecks, label: '拆解卡' },
  { id: 3 as const, icon: Images, label: '部件图' },
  { id: 4 as const, icon: LayoutTemplate, label: '拆解图' },
  { id: 5 as const, icon: Sparkles, label: '仿制改款' },
]

export function GarmentWorkspace() {
  const { loaded, projects, projectOrder, activeProjectId, activeStep, settingsOpen, analyzing } = useGarmentStore()
  const { demo } = useStore()

  useEffect(() => {
    void garmentStore.init()
  }, [demo])

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-ink-3">
        {demo ? '演示模式不加载服装拆解项目；配置端点后可在本地使用完整流程。' : '正在打开服装拆解项目…'}
      </div>
    )
  }

  const project = activeProjectId ? projects[activeProjectId] : undefined

  return (
    <>
      <div className="flex h-full min-h-0 w-full">
        <aside className="hidden w-[260px] shrink-0 flex-col border-r border-line bg-panel lg:flex">
          <ProjectRail projects={projects} order={projectOrder} activeId={activeProjectId} />
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-2 lg:hidden">
            <Shirt className="h-4 w-4 shrink-0 text-accent" />
            <select
              value={activeProjectId ?? ''}
              onChange={(event) => garmentStore.setActiveProject(event.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[13px] text-ink"
            >
              {projectOrder.length === 0 && <option value="">（无项目）</option>}
              {projectOrder.map((id) => (
                <option key={id} value={id}>
                  {projects[id].title}
                </option>
              ))}
            </select>
            <Button size="sm" onClick={() => garmentStore.createProject()}>
              <Plus className="h-3.5 w-3.5" /> 新建
            </Button>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
            <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
              {STEPS.map(({ id, icon: Icon, label }, index) => {
                const active = activeStep === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => garmentStore.setStep(id)}
                    className={`relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                      active ? 'text-accent' : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="tabular-nums">{id}</span>
                    {label}
                    {index < STEPS.length - 1 && <span className="ml-1 text-ink-3">→</span>}
                    {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />}
                  </button>
                )
              })}
            </div>
            <div className="flex shrink-0 items-center gap-2 pb-1 pt-1">
              {project && <ProjectTitleInput project={project} />}
              <Button variant="ghost" size="sm" onClick={() => garmentStore.openSettings()}>
                <Settings2 className="h-3.5 w-3.5" /> 端点
              </Button>
              {analyzing && <span className="text-[10px] text-accent">拆解中…</span>}
            </div>
          </div>

          {demo && (
            <div className="border-b border-line bg-warn-soft px-4 py-1.5 text-[11px] text-warn">
              演示模式不写数据库，也不调用真实端点。
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className={activeStep === 1 ? 'block' : 'hidden'}>
              <ImportStep />
            </div>
            <div className={activeStep === 2 ? 'block' : 'hidden'}>
              <SpecStep />
            </div>
            <div className={activeStep === 3 ? 'block' : 'hidden'}>
              <PartsStep />
            </div>
            <div className={activeStep === 4 ? 'block' : 'hidden'}>
              <SheetStep />
            </div>
            <div className={activeStep === 5 ? 'block' : 'hidden'}>
              <VariantStep />
            </div>
          </div>
        </section>
      </div>

      <Modal open={settingsOpen} onClose={() => garmentStore.closeSettings()} title="服装拆解端点" width="max-w-lg">
        <EndpointCard />
      </Modal>
    </>
  )
}

/** 项目名输入：拆解完成后标题会自动改名，输入框必须跟着更新 */
function ProjectTitleInput({ project }: { project: GarmentProject }) {
  const [value, setValue] = useState(project.title)

  useEffect(() => {
    setValue(project.title)
  }, [project.id, project.title])

  return (
    <input
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => garmentStore.updateTitle(value)}
      className="hidden h-7 w-40 rounded-md border border-line bg-bg px-2 text-[12px] text-ink sm:block"
      title="项目名称"
    />
  )
}

function ProjectRail({
  projects,
  order,
  activeId,
}: {
  projects: Record<string, GarmentProject>
  order: string[]
  activeId?: string
}) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2.5">
        <span className="text-xs font-semibold text-ink">拆解项目</span>
        <Button size="sm" onClick={() => garmentStore.createProject()}>
          <Plus className="h-3.5 w-3.5" /> 新建
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2.5">
        {order.map((id) => {
          const project = projects[id]
          const active = id === activeId
          const cover = project.sources[0]?.thumb
          const done = project.parts.filter((part) => part.imageIds.length > 0).length
          return (
            <div
              key={id}
              onClick={() => garmentStore.setActiveProject(id)}
              className={`group flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 transition-colors ${
                active ? 'border-accent bg-accent-soft' : 'border-line bg-bg hover:border-accent'
              }`}
            >
              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-line bg-subtle">
                {cover ? (
                  <AsyncImage blob={cover} alt={project.title} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <Shirt className="h-4 w-4 text-ink-3" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className={`truncate text-[13px] font-medium ${active ? 'text-accent' : 'text-ink'}`}>
                  {project.title}
                </div>
                <div className="truncate text-[11px] text-ink-3">
                  {project.sources.length} 张图 · {done}/{project.parts.length || 0} 部件
                </div>
              </div>
              <button
                type="button"
                title="删除项目"
                onClick={(event) => {
                  event.stopPropagation()
                  store.requestConfirm({
                    title: '删除拆解项目',
                    message: `删除「${project.title}」？拆解结果和部件图关联会一起删除；已生成的图片仍保留在历史里。`,
                    confirmText: '删除',
                    run: () => garmentStore.deleteProject(id),
                  })
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-3 opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover:opacity-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
        {order.length === 0 && (
          <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-3">
            还没有项目，点击「新建」开始拆解。
          </div>
        )}
      </div>
    </>
  )
}
