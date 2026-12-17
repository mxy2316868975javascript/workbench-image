import { Check, History, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, EmptyState, Input, Modal } from '@/components/ui'
import type { GrowthProjectRecord } from '@/lib/db/types'
import { useAppStore } from '@/store/appStore'

function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${month}-${day} ${hour}:${minute}`
}

export function GrowthHistoryMenu({
  open,
  onClose,
  history,
  currentId,
  onSelect,
  onDelete,
  onRename,
}: {
  open: boolean
  onClose: () => void
  history: GrowthProjectRecord[]
  currentId: string
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onRename: (id: string, name: string) => void
}) {
  const pushToast = useAppStore((state) => state.pushToast)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const deleteTimer = useRef<number | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  useEffect(() => {
    return () => {
      if (deleteTimer.current !== null) window.clearTimeout(deleteTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!open) {
      setPendingDeleteId(null)
      setEditingId(null)
    }
  }, [open])

  const handleDelete = (id: string) => {
    if (pendingDeleteId === id) {
      if (deleteTimer.current !== null) window.clearTimeout(deleteTimer.current)
      setPendingDeleteId(null)
      onDelete(id)
      pushToast('success', '已删除记录')
      return
    }
    setPendingDeleteId(id)
    if (deleteTimer.current !== null) window.clearTimeout(deleteTimer.current)
    deleteTimer.current = window.setTimeout(
      () => setPendingDeleteId((current) => (current === id ? null : current)),
      3000,
    )
  }

  const startRename = (record: GrowthProjectRecord) => {
    setEditingId(record.id)
    setEditingName(record.title)
  }

  const submitRename = (record: GrowthProjectRecord) => {
    const name = editingName.trim()
    setEditingId(null)
    if (!name || name === record.title) return
    onRename(record.id, name)
    pushToast('success', '已重命名')
  }

  return (
    <Modal
      open={open}
      title="历史项目"
      description="内容增长项目保存在当前浏览器"
      onClose={onClose}
      widthClassName="max-w-xl"
    >
      {history.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="还没有历史项目"
          description="开始第一步后会在这里出现"
        />
      ) : (
        <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto pr-1">
          {history.map((record) => {
            const active = record.id === currentId
            const editing = editingId === record.id
            const pendingDelete = pendingDeleteId === record.id
            return (
              <li
                key={record.id}
                className={`rounded-lg border p-2.5 transition-colors ${
                  active ? 'border-accent/40 bg-accent-soft/30' : 'border-line bg-bg/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  {editing ? (
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <Input
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') submitRename(record)
                          if (event.key === 'Escape') setEditingId(null)
                        }}
                        className="h-7 text-xs"
                        aria-label="项目名"
                        autoFocus
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 px-0"
                        onClick={() => submitRename(record)}
                        aria-label="保存名称"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onSelect(record.id)}>
                      <p className="truncate text-xs font-medium text-ink">{record.title}</p>
                      <p className="mt-1 text-[10px] text-ink-3">
                        {record.language === 'en' ? 'English' : '中文'} · {formatTime(record.updatedAt)}
                      </p>
                    </button>
                  )}
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 px-0"
                      aria-label="重命名"
                      onClick={() => startRename(record)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className={`h-7 px-1.5 text-[10px] ${pendingDelete ? 'text-danger' : ''}`}
                      aria-label="删除"
                      onClick={() => handleDelete(record.id)}
                    >
                      {pendingDelete ? '确认删除' : <Trash2 className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
