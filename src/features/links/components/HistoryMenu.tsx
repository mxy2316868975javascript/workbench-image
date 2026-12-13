import { History, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, EmptyState, IconButton, Modal } from '@/components/ui'
import type { LinkProjectRecord } from '@/lib/db/types'
import { platformLabel } from '@/lib/link/types'

export function HistoryMenu({
  open,
  onClose,
  history,
  currentId,
  onSelect,
  onDelete,
  onDeleteMany,
  onRename,
}: {
  open: boolean
  onClose: () => void
  history: LinkProjectRecord[]
  currentId: string
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onDeleteMany: (ids: string[]) => void
  onRename: (id: string, name: string) => void
}) {
  const [selected, setSelected] = useState<string[]>([])
  const validSelected = selected.filter((id) => history.some((record) => record.id === id))
  const allSelected = history.length > 0 && validSelected.length === history.length

  const toggle = (id: string) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  const toggleAll = () => {
    setSelected(allSelected ? [] : history.map((record) => record.id))
  }

  const deleteSelected = () => {
    if (validSelected.length === 0) return
    if (!window.confirm(`删除选中的 ${validSelected.length} 条记录？对应图片也会一起删除。`)) return
    onDeleteMany(validSelected)
    setSelected([])
  }

  return (
    <Modal
      open={open}
      title="导入历史"
      description="抓取结果存在本机 IndexedDB，可以随时回看、重新预览或复制。"
      onClose={onClose}
      widthClassName="max-w-xl"
    >
      {history.length === 0 ? (
        <EmptyState
          icon={<History className="h-6 w-6" />}
          title="还没有历史记录"
          description="抓完一条链接后，这里会自动留下记录。"
        />
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-1.5">
            <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-ink-2">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} />
              全选
            </label>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-ink-3">已选 {validSelected.length} 条</span>
              <Button
                size="sm"
                variant="ghost"
                className="text-danger hover:bg-danger-soft"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                disabled={validSelected.length === 0}
                onClick={deleteSelected}
              >
                删除选中
              </Button>
            </div>
          </div>

          {history.map((record) => {
            const images = record.draft.source?.imageUrls.length ?? 0
            const updated = new Date(record.updatedAt).toLocaleString('zh-CN', {
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })
            return (
              <div
                key={record.id}
                className="flex items-center gap-2 rounded-lg border border-line bg-subtle/25 px-2.5 py-2"
              >
                <input
                  type="checkbox"
                  className="shrink-0"
                  checked={selected.includes(record.id)}
                  onChange={() => toggle(record.id)}
                  aria-label={`选择 ${record.title || '未命名项目'}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Badge tone={record.platform === 'douyin' ? 'info' : 'accent'}>
                      {platformLabel(record.platform)}
                    </Badge>
                    {record.id === currentId ? <Badge tone="success">当前</Badge> : null}
                    <p className="truncate text-[12px] font-medium text-ink" title={record.title}>
                      {record.title || '未命名项目'}
                    </p>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-ink-3">
                    {record.author || '未知作者'} · {images} 张配图 · {updated}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="secondary" onClick={() => onSelect(record.id)}>
                    打开
                  </Button>
                  <IconButton
                    size="sm"
                    label="改名"
                    onClick={() => {
                      const name = window.prompt('项目名称', record.title || '')?.trim()
                      if (name) onRename(record.id, name)
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </IconButton>
                  <IconButton
                    size="sm"
                    label="删除"
                    className="text-danger hover:border-danger/40 hover:bg-danger-soft"
                    onClick={() => {
                      if (!window.confirm('删除这条导入记录？对应图片也会一起删除。')) return
                      setSelected((current) => current.filter((id) => id !== record.id))
                      onDelete(record.id)
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconButton>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
