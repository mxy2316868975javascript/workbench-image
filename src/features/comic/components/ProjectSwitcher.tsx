import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton, Input, Modal, Select } from '@/components/ui'
import type { ProjectRecord } from '@/lib/db/types'

interface ProjectSwitcherProps {
  items: ProjectRecord[]
  activeId: string | null
  disabled?: boolean
  onSelect: (id: string) => void
  onCreate: () => void
  onRename: (id: string, name: string) => void | Promise<void>
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}

export function ProjectSwitcher({
  items,
  activeId,
  disabled,
  onSelect,
  onCreate,
  onRename,
  onDuplicate,
  onDelete,
}: ProjectSwitcherProps) {
  const active = items.find((project) => project.id === activeId) ?? null
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const openRename = () => {
    if (!active) return
    setName(active.name)
    setRenaming(true)
  }

  const confirmRename = async () => {
    if (!active || busy) return
    const next = name.trim()
    if (!next || next === active.name) {
      setRenaming(false)
      return
    }
    setBusy(true)
    try {
      await onRename(active.id, next)
      setRenaming(false)
    } finally {
      setBusy(false)
    }
  }

  const confirmDelete = () => {
    if (!active) return
    onDelete(active.id)
    setDeleting(false)
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <div className="w-44 min-w-0">
        <Select
          aria-label="切换项目"
          value={activeId ?? ''}
          disabled={disabled || items.length === 0}
          onChange={(event) => onSelect(event.target.value)}
          className="h-8 text-xs"
        >
          {items.length === 0 ? <option value="">没有项目</option> : null}
          {items.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </Select>
      </div>
      <IconButton label="新建项目" size="sm" onClick={onCreate} disabled={disabled}>
        <Plus className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton label="重命名项目" size="sm" onClick={openRename} disabled={disabled || !active}>
        <Pencil className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton
        label="复制项目"
        size="sm"
        onClick={() => active && onDuplicate(active.id)}
        disabled={disabled || !active}
      >
        <Copy className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton
        label="删除项目"
        size="sm"
        onClick={() => setDeleting(true)}
        disabled={disabled || !active}
        className="hover:text-danger"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </IconButton>

      <Modal
        open={renaming}
        title="重命名项目"
        onClose={() => setRenaming(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(false)} disabled={busy}>
              取消
            </Button>
            <Button variant="primary" onClick={() => void confirmRename()} loading={busy}>
              保存
            </Button>
          </>
        }
      >
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
          autoFocus
          placeholder="项目名称"
        />
      </Modal>

      <Modal
        open={deleting}
        title="删除项目"
        onClose={() => setDeleting(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(false)}>
              取消
            </Button>
            <Button variant="danger" onClick={confirmDelete}>
              删除
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-2">
          会删除「{active?.name ?? '这个项目'}」的草稿、已选图和生成历史，角色卡不受影响。此操作不能撤销。
        </p>
      </Modal>
    </div>
  )
}
