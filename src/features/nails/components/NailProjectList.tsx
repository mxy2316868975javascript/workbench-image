import { Layers, Plus, Sparkles, Trash2 } from 'lucide-react'
import { Badge, Button, EmptyState } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { NailProjectRecord } from '@/lib/db/types'
import { groupNailProjects } from '@/lib/nail/batch'
import { useNailWorkflow } from '../useNailWorkflow'

export function NailProjectList() {
  const projects = useNailWorkflow((state) => state.projects)
  const currentId = useNailWorkflow((state) => state.draft.id)
  const running = useNailWorkflow((state) => state.running)
  const creating = useNailWorkflow((state) => state.creating)
  const loadProject = useNailWorkflow((state) => state.loadProject)
  const deleteProject = useNailWorkflow((state) => state.deleteProject)
  const newProjectWithDefaults = useNailWorkflow((state) => state.newProjectWithDefaults)
  const groups = groupNailProjects(projects)
  const busy = running || creating

  const renderProject = (project: NailProjectRecord, inBatch: boolean) => {
    const active = project.id === currentId
    const name = project.name || project.draft.name || 'Untitled Project'
    const conceptCode = project.draft.concept?.code
    return (
      <div
        key={project.id}
        className={cn(
          'group relative rounded-xl border p-2.5 transition-colors',
          inBatch ? 'mb-1 last:mb-0' : 'mb-1',
          active ? 'border-accent/40 bg-accent-soft/50' : 'border-transparent hover:bg-hover',
        )}
      >
        <button
          type="button"
          className="block w-full cursor-pointer text-left disabled:cursor-not-allowed"
          disabled={busy}
          onClick={() => void loadProject(project.id)}
        >
          <div className="flex items-center gap-1.5 pr-5">
            <span className="truncate text-[12px] font-medium text-ink">{name}</span>
            <Badge tone={project.mode === 'listing' ? 'accent' : 'info'}>
              {project.mode === 'listing' ? '图包' : '预览'}
            </Badge>
          </div>
          <p className="mt-1 truncate text-[10px] text-ink-3">
            {conceptCode ? (
              <>
                <span className="font-mono">{conceptCode}</span> · {project.draft.concept?.name}
              </>
            ) : (
              project.draft.brand || project.draft.sku || new Date(project.updatedAt).toLocaleString()
            )}
          </p>
        </button>
        <button
          type="button"
          aria-label="删除项目"
          title="删除项目"
          disabled={busy}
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
  }

  return (
    <aside className="flex h-full min-h-0 w-[240px] shrink-0 flex-col border-r border-line bg-panel/60">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">美甲项目</p>
          <p className="mt-0.5 text-[10px] text-ink-3">
            {projects.length} 个项目 · {groups.filter((group) => group.kind === 'batch').length} 个批次
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 w-7 px-0"
          aria-label="新建美甲项目"
          title="AI 构思并新建项目"
          loading={creating}
          disabled={busy}
          onClick={() => void newProjectWithDefaults()}
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {projects.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="还没有项目"
            description="新建批次一次出多款，或新建单个项目由 AI 构思英文设计默认值。"
          />
        ) : (
          groups.map((group) => {
            if (group.kind === 'single') return renderProject(group.project, false)
            return (
              <div key={group.id} className="mb-2 rounded-xl border border-line/70 bg-bg/30 p-1.5">
                <div className="flex items-center gap-1.5 px-1.5 py-1">
                  <Layers className="h-3 w-3 shrink-0 text-accent" />
                  <span className="truncate text-[11px] font-semibold text-ink-2">{group.name}</span>
                  <Badge tone="muted">
                    {group.projects.length}/{group.size} 款
                  </Badge>
                </div>
                {group.projects.map((project) => renderProject(project, true))}
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}
