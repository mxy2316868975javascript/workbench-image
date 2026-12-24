import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { Badge, Button, EmptyState } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useNailWorkflow } from '../useNailWorkflow'

export function NailProjectList() {
  const projects = useNailWorkflow((state) => state.projects)
  const currentId = useNailWorkflow((state) => state.draft.id)
  const running = useNailWorkflow((state) => state.running)
  const loadProject = useNailWorkflow((state) => state.loadProject)
  const deleteProject = useNailWorkflow((state) => state.deleteProject)
  const newProject = useNailWorkflow((state) => state.newProject)

  return (
    <aside className="flex h-full min-h-0 w-[240px] shrink-0 flex-col border-r border-line bg-panel/60">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">美甲项目</p>
          <p className="mt-0.5 text-[10px] text-ink-3">{projects.length} 个项目</p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 w-7 px-0"
          aria-label="新建美甲项目"
          title="新建项目"
          disabled={running}
          onClick={() => void newProject()}
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {projects.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="还没有项目"
            description="新建一个穿戴甲图包或定制预览项目。"
          />
        ) : (
          projects.map((project) => {
            const active = project.id === currentId
            const name = project.name || project.draft.name || '未命名项目'
            return (
              <div
                key={project.id}
                className={cn(
                  'group relative mb-1 rounded-xl border p-2.5 transition-colors',
                  active ? 'border-accent/40 bg-accent-soft/50' : 'border-transparent hover:bg-hover',
                )}
              >
                <button
                  type="button"
                  className="block w-full cursor-pointer text-left disabled:cursor-not-allowed"
                  disabled={running}
                  onClick={() => void loadProject(project.id)}
                >
                  <div className="flex items-center gap-1.5 pr-5">
                    <span className="truncate text-[12px] font-medium text-ink">{name}</span>
                    <Badge tone={project.mode === 'listing' ? 'accent' : 'info'}>
                      {project.mode === 'listing' ? '图包' : '预览'}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-[10px] text-ink-3">
                    {project.draft.brand || project.draft.sku || new Date(project.updatedAt).toLocaleString()}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label="删除项目"
                  title="删除项目"
                  disabled={running}
                  className="absolute top-2 right-1.5 rounded-md p-1 text-ink-3 opacity-0 transition hover:bg-danger-soft hover:text-danger group-hover:opacity-100 disabled:cursor-not-allowed"
                  onClick={() => {
                    if (window.confirm(`删除项目「${name}」？图片也会一起删除。`)) {
                      void deleteProject(project.id)
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}
