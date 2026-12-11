import { History } from 'lucide-react'
import { Badge, Button, EmptyState, Modal } from '@/components/ui'
import type { LinkProjectRecord } from '@/lib/db/types'
import { platformLabel } from '@/lib/link/types'

export function HistoryMenu({
  open,
  onClose,
  history,
  currentId,
  onSelect,
  onDelete,
}: {
  open: boolean
  onClose: () => void
  history: LinkProjectRecord[]
  currentId: string
  onSelect: (id: string) => void
  onDelete: (id: string) => void
}) {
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
        <div className="space-y-2">
          {history.map((record) => {
            const visible = record.draft.stats?.visibleTotal ?? record.draft.comments.length
            const updated = new Date(record.updatedAt).toLocaleString('zh-CN')
            return (
              <div
                key={record.id}
                className="flex items-start gap-2 rounded-xl border border-line bg-subtle/25 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={record.platform === 'douyin' ? 'info' : 'accent'}>
                      {platformLabel(record.platform)}
                    </Badge>
                    {record.id === currentId ? <Badge tone="success">当前</Badge> : null}
                    <span className="text-[9px] text-ink-3">{updated}</span>
                  </div>
                  <p className="mt-1 truncate text-[12px] font-medium text-ink">{record.title || '未命名内容'}</p>
                  <p className="mt-0.5 truncate text-[10px] text-ink-3">
                    {record.author || '未知作者'} · {visible} 条评论
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button size="sm" variant="secondary" onClick={() => onSelect(record.id)}>
                    打开
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => {
                      if (window.confirm('删除这条导入记录？')) onDelete(record.id)
                    }}
                  >
                    删除
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
