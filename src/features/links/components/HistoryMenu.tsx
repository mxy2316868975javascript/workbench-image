import { Check, History, Pencil, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button, EmptyState, IconButton, Input, Modal } from '@/components/ui'
import { useAppStore } from '@/store/appStore'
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
  const pushToast = useAppStore((state) => state.pushToast)
  const [selected, setSelected] = useState<string[]>([])
  // 两段式批量删除：null = 未激活，'pending' = 等待二次确认
  const [batchDeletePending, setBatchDeletePending] = useState(false)
  const batchTimer = useRef<number | null>(null)
  // 两段式单条删除：记录正在等待确认的 id
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const singleTimer = useRef<number | null>(null)
  // 行内改名：记录正在编辑的 id 和草稿名
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  const validSelected = selected.filter((id) => history.some((record) => record.id === id))
  const allSelected = history.length > 0 && validSelected.length === history.length

  const toggle = (id: string) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  const toggleAll = () => {
    setSelected(allSelected ? [] : history.map((record) => record.id))
  }

  // 重置两段式删除计时器（3 秒无操作自动取消）
  const startSingleTimer = (id: string) => {
    if (singleTimer.current !== null) window.clearTimeout(singleTimer.current)
    singleTimer.current = window.setTimeout(() => {
      setPendingDeleteId((cur) => (cur === id ? null : cur))
    }, 3000)
  }

  const startBatchTimer = () => {
    if (batchTimer.current !== null) window.clearTimeout(batchTimer.current)
    batchTimer.current = window.setTimeout(() => setBatchDeletePending(false), 3000)
  }

  useEffect(() => {
    return () => {
      if (singleTimer.current !== null) window.clearTimeout(singleTimer.current)
      if (batchTimer.current !== null) window.clearTimeout(batchTimer.current)
    }
  }, [])

  const handleSingleDelete = (id: string) => {
    if (pendingDeleteId === id) {
      // 二次确认：执行删除
      if (singleTimer.current !== null) window.clearTimeout(singleTimer.current)
      setPendingDeleteId(null)
      setSelected((current) => current.filter((item) => item !== id))
      onDelete(id)
      pushToast('success', '已删除记录')
    } else {
      setPendingDeleteId(id)
      startSingleTimer(id)
    }
  }

  const handleBatchDelete = () => {
    if (batchDeletePending) {
      if (batchTimer.current !== null) window.clearTimeout(batchTimer.current)
      setBatchDeletePending(false)
      const count = validSelected.length
      onDeleteMany(validSelected)
      setSelected([])
      pushToast('success', `已删除 ${count} 条记录`)
    } else {
      setBatchDeletePending(true)
      startBatchTimer()
    }
  }

  const startEdit = (record: LinkProjectRecord) => {
    setEditingId(record.id)
    setEditingName(record.title || '')
  }

  const commitEdit = () => {
    if (editingId && editingName.trim()) {
      onRename(editingId, editingName.trim())
    }
    setEditingId(null)
    setEditingName('')
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditingName('')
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
                className={
                  batchDeletePending
                    ? 'border border-danger/40 bg-danger-soft text-danger hover:bg-danger/20'
                    : 'text-danger hover:bg-danger-soft'
                }
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                disabled={validSelected.length === 0}
                onClick={handleBatchDelete}
              >
                {batchDeletePending ? `确认删除 ${validSelected.length} 条` : '删除选中'}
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
            const isEditing = editingId === record.id
            const isPendingDelete = pendingDeleteId === record.id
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
                    {isEditing ? (
                      <Input
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit()
                          if (e.key === 'Escape') cancelEdit()
                        }}
                        autoFocus
                        className="h-6 min-w-0 flex-1 px-1.5 text-[11px]"
                        aria-label="项目名称"
                      />
                    ) : (
                      <p className="truncate text-[12px] font-medium text-ink" title={record.title}>
                        {record.title || '未命名项目'}
                      </p>
                    )}
                  </div>
                  {!isEditing ? (
                    <p className="mt-0.5 truncate text-[10px] text-ink-3">
                      {record.author || '未知作者'} · {images} 张配图 · {updated}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {isEditing ? (
                    <>
                      <IconButton size="sm" label="确认改名" onClick={commitEdit}>
                        <Check className="h-3.5 w-3.5 text-success" />
                      </IconButton>
                      <IconButton size="sm" label="取消" onClick={cancelEdit}>
                        <X className="h-3.5 w-3.5" />
                      </IconButton>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => onSelect(record.id)}>
                        打开
                      </Button>
                      <IconButton size="sm" label="改名" onClick={() => startEdit(record)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton
                        size="sm"
                        label={isPendingDelete ? '点一次确认删除' : '删除'}
                        className={
                          isPendingDelete
                            ? 'border border-danger/40 bg-danger-soft text-danger hover:bg-danger/20'
                            : 'text-danger hover:border-danger/40 hover:bg-danger-soft'
                        }
                        onClick={() => handleSingleDelete(record.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
