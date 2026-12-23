import { Check, History, Pencil, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Badge, Button, EmptyState, IconButton, Input, Modal } from '@/components/ui'
import { formatShortDateTime } from '@/lib/date-time'
import type { LinkProjectRecord } from '@/lib/db/types'
import { platformLabel } from '@/lib/link/types'
import { useAppStore } from '@/store/appStore'

export function HistoryMenu({
  open,
  onClose,
  history,
  currentId,
  onSelect,
  onDelete,
  onDeleteMany,
  onRename,
  busy = false,
}: {
  open: boolean
  onClose: () => void
  history: LinkProjectRecord[]
  currentId: string
  busy?: boolean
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

  const clearTimers = useCallback(() => {
    if (singleTimer.current !== null) {
      window.clearTimeout(singleTimer.current)
      singleTimer.current = null
    }
    if (batchTimer.current !== null) {
      window.clearTimeout(batchTimer.current)
      batchTimer.current = null
    }
  }, [])

  const cancelPendingDeletes = () => {
    clearTimers()
    setPendingDeleteId(null)
    setBatchDeletePending(false)
  }

  const toggle = (id: string) => {
    cancelPendingDeletes()
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  const toggleAll = () => {
    cancelPendingDeletes()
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

  useEffect(() => {
    if (open) return
    clearTimers()
    setSelected([])
    setBatchDeletePending(false)
    setPendingDeleteId(null)
    setEditingId(null)
    setEditingName('')
  }, [open, clearTimers])

  useEffect(() => {
    void currentId
    clearTimers()
    setBatchDeletePending(false)
    setPendingDeleteId(null)
    setEditingId(null)
    setEditingName('')
    setSelected((current) => current.filter((id) => history.some((record) => record.id === id)))
  }, [currentId, history, clearTimers])

  const handleSingleDelete = (id: string) => {
    if (busy) return
    if (pendingDeleteId === id) {
      // 二次确认：执行删除
      if (singleTimer.current !== null) window.clearTimeout(singleTimer.current)
      setPendingDeleteId(null)
      setSelected((current) => current.filter((item) => item !== id))
      onDelete(id)
      pushToast('success', '已删除记录')
    } else {
      setPendingDeleteId(id)
      setBatchDeletePending(false)
      if (batchTimer.current !== null) window.clearTimeout(batchTimer.current)
      startSingleTimer(id)
    }
  }

  const handleBatchDelete = () => {
    if (busy) return
    if (batchDeletePending) {
      if (batchTimer.current !== null) window.clearTimeout(batchTimer.current)
      setBatchDeletePending(false)
      const count = validSelected.length
      onDeleteMany(validSelected)
      setSelected([])
      pushToast('success', `已删除 ${count} 条记录`)
    } else {
      setBatchDeletePending(true)
      setPendingDeleteId(null)
      if (singleTimer.current !== null) window.clearTimeout(singleTimer.current)
      startBatchTimer()
    }
  }

  const startEdit = (record: LinkProjectRecord) => {
    if (busy) return
    if (editingId && editingId !== record.id && editingName.trim()) {
      onRename(editingId, editingName.trim())
    }
    setEditingId(record.id)
    setEditingName(record.title || '')
  }

  const commitEdit = () => {
    if (busy) return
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
              <input type="checkbox" checked={allSelected} disabled={busy} onChange={toggleAll} />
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
                disabled={busy || validSelected.length === 0}
                onClick={handleBatchDelete}
              >
                {batchDeletePending ? `确认删除 ${validSelected.length} 条` : '删除选中'}
              </Button>
            </div>
          </div>

          {history.map((record) => {
            const images = record.draft.source?.imageUrls.length ?? 0
            const updated = formatShortDateTime(record.updatedAt)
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
                  disabled={busy}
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
                        disabled={busy}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit()
                          if (e.key === 'Escape') {
                            e.preventDefault()
                            e.stopPropagation()
                            cancelEdit()
                          }
                        }}
                        onBlur={(e) => {
                          const next = e.relatedTarget
                          if (next instanceof HTMLElement && next.getAttribute('aria-label') === '取消') return
                          commitEdit()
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
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy || record.id === currentId}
                        title={record.id === currentId ? '当前项目已打开' : undefined}
                        onClick={() => onSelect(record.id)}
                      >
                        打开
                      </Button>
                      <IconButton size="sm" label="改名" disabled={busy} onClick={() => startEdit(record)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton
                        size="sm"
                        label={isPendingDelete ? '点一次确认删除' : '删除'}
                        disabled={busy}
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
