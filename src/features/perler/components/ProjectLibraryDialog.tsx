/** 作品库：本机保存的拼豆作品列表，支持打开、改名和二次确认删除。 */
import { Check, Grip, Pencil, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, EmptyState, IconButton, Input, Modal, Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PerlerProjectRecord } from '@/lib/db/types'
import { usePerlerStore } from '../usePerlerStore'

function formatTime(value: number): string {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function ProjectCard({
  project,
  current,
  onOpen,
  onRename,
  onDelete,
}: {
  project: PerlerProjectRecord
  current: boolean
  onOpen: () => void
  onRename: (name: string) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(project.name)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    setDraft(project.name)
  }, [project.name])

  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), 4000)
    return () => window.clearTimeout(timer)
  }, [confirming])

  const commitRename = () => {
    const name = draft.trim()
    setRenaming(false)
    if (!name) {
      setDraft(project.name)
      return
    }
    if (name !== project.name) void onRename(name)
  }

  const grid = project.config.grid
  const colors = project.summary?.colors ?? 0
  const beads = project.summary?.beads ?? grid * grid

  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border bg-panel transition-colors',
        current ? 'border-accent/55' : 'border-line hover:border-ink-3/35',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex aspect-square w-full cursor-pointer items-center justify-center overflow-hidden bg-subtle/40"
        aria-label={`打开作品 ${project.name}`}
      >
        {project.thumbDataUrl ? (
          <img src={project.thumbDataUrl} alt="" className="h-full w-full object-cover" draggable={false} />
        ) : (
          <Grip className="h-8 w-8 text-ink-3" />
        )}
      </button>

      <div className="space-y-2 p-2.5">
        <div className="flex items-start gap-1.5">
          {renaming ? (
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <Input
                value={draft}
                autoFocus
                maxLength={80}
                aria-label="作品名"
                className="h-7 min-w-0 flex-1 px-1.5 text-xs"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commitRename()
                  if (event.key === 'Escape') {
                    setDraft(project.name)
                    setRenaming(false)
                  }
                }}
              />
              <IconButton label="确认改名" size="sm" onClick={commitRename}>
                <Check className="h-3.5 w-3.5" />
              </IconButton>
              <IconButton
                label="取消改名"
                size="sm"
                onClick={() => {
                  setDraft(project.name)
                  setRenaming(false)
                }}
              >
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpen}
                className="min-w-0 flex-1 cursor-pointer text-left"
                title={project.name}
              >
                <p className="truncate text-xs font-medium text-ink">{project.name}</p>
              </button>
              {current ? <Badge tone="accent">当前</Badge> : null}
            </>
          )}
        </div>

        <p className="text-[10px] leading-4 text-ink-3">
          {grid}×{grid} · {colors || '—'} 色 · {beads} 颗
        </p>
        <p className="text-[10px] text-ink-3">{formatTime(project.updatedAt)}</p>

        {confirming ? (
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="danger" onClick={() => void onDelete()}>
              确认删除
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              取消
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <IconButton label="重命名" size="sm" onClick={() => setRenaming(true)}>
              <Pencil className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton
              label="删除作品"
              size="sm"
              className="text-danger hover:border-danger/40 hover:bg-danger-soft"
              onClick={() => setConfirming(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        )}
      </div>
    </div>
  )
}

export function ProjectLibraryDialog() {
  const open = usePerlerStore((state) => state.libraryOpen)
  const closeLibrary = usePerlerStore((state) => state.closeLibrary)
  const projects = usePerlerStore((state) => state.projects)
  const loading = usePerlerStore((state) => state.projectsLoading)
  const currentId = usePerlerStore((state) => state.project?.id ?? null)
  const openProject = usePerlerStore((state) => state.openProject)
  const newProject = usePerlerStore((state) => state.newProject)
  const renameProject = usePerlerStore((state) => state.renameProject)
  const removeProject = usePerlerStore((state) => state.removeProject)

  const startNew = () => {
    closeLibrary()
    void newProject()
  }

  return (
    <Modal
      open={open}
      title="作品库"
      description="作品只保存在当前浏览器；原图会压缩到最长边 2048 再入库。"
      onClose={closeLibrary}
      widthClassName="max-w-4xl"
      footer={
        <>
          <Button variant="secondary" onClick={closeLibrary}>
            关闭
          </Button>
          <Button variant="primary" onClick={startNew}>
            新建作品
          </Button>
        </>
      }
    >
      {loading && projects.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-ink-3">
          <Spinner className="h-4 w-4" />
          读取作品…
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<Grip className="h-5 w-5" />}
          title="还没有作品"
          description="上传一张图片，调整网格和色板后会自动保存到这里。"
          action={
            <Button variant="primary" onClick={startNew}>
              新建作品
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              current={project.id === currentId}
              onOpen={() => void openProject(project.id)}
              onRename={(name) => renameProject(project.id, name)}
              onDelete={() => removeProject(project.id)}
            />
          ))}
        </div>
      )}
    </Modal>
  )
}
