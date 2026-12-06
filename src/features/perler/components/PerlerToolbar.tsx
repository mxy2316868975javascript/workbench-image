/** 顶部工具栏：作品名、保存状态、作品库、新建和导出。 */
import { Download, Library, Plus } from 'lucide-react'
import { Badge, Button, Input } from '@/components/ui'
import { usePerlerStore } from '../usePerlerStore'

function savedLabel(savedAt: number | null): string {
  if (!savedAt) return '已保存'
  const time = new Date(savedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  return `已保存 ${time}`
}

export function PerlerToolbar() {
  const project = usePerlerStore((state) => state.project)
  const result = usePerlerStore((state) => state.result)
  const busy = usePerlerStore((state) => state.busy)
  const saveState = usePerlerStore((state) => state.saveState)
  const savedAt = usePerlerStore((state) => state.savedAt)
  const setProjectName = usePerlerStore((state) => state.setProjectName)
  const openLibrary = usePerlerStore((state) => state.openLibrary)
  const newProject = usePerlerStore((state) => state.newProject)
  const openExport = usePerlerStore((state) => state.openExport)
  const retrySave = usePerlerStore((state) => state.retrySave)
  const locked = busy !== null

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel/60 px-3 py-2 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <h1 className="hidden shrink-0 text-sm font-semibold text-ink sm:block">拼豆</h1>
        {project ? (
          <Input
            value={project.name}
            aria-label="作品名"
            maxLength={80}
            onChange={(event) => setProjectName(event.target.value)}
            onBlur={() => {
              if (!project.name.trim()) setProjectName('未命名拼豆')
            }}
            className="h-8 w-36 border-transparent bg-transparent px-2 text-sm font-medium hover:border-line focus:bg-bg/80 sm:w-56"
          />
        ) : (
          <p className="truncate text-[11px] text-ink-3">上传图片生成图纸，作品自动保存在本机</p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {project ? (
          saveState === 'error' ? (
            <Button size="sm" variant="ghost" className="text-danger" onClick={retrySave}>
              保存失败 · 重试
            </Button>
          ) : (
            <Badge tone={saveState === 'saved' ? 'success' : saveState === 'saving' ? 'accent' : 'muted'}>
              {saveState === 'saving' ? '保存中…' : saveState === 'dirty' ? '待保存' : savedLabel(savedAt)}
            </Badge>
          )
        ) : null}

        <Button
          size="sm"
          variant="secondary"
          leftIcon={<Library className="h-3.5 w-3.5" />}
          disabled={locked}
          onClick={openLibrary}
        >
          作品库
        </Button>
        <Button
          size="sm"
          variant="secondary"
          leftIcon={<Plus className="h-3.5 w-3.5" />}
          disabled={locked}
          onClick={() => void newProject()}
        >
          新建
        </Button>
        <Button
          size="sm"
          variant="primary"
          leftIcon={<Download className="h-3.5 w-3.5" />}
          disabled={!result || locked}
          onClick={openExport}
        >
          导出
        </Button>
      </div>
    </header>
  )
}
