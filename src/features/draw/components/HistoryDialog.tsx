/** 历史记录弹窗：查看、回填参数、删除单条或清空。 */

import { History, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, EmptyState, Modal, Spinner } from '@/components/ui'
import type { DrawGenerationRecord } from '@/lib/db/types'

interface HistoryDialogProps {
  open: boolean
  history: DrawGenerationRecord[]
  loading: boolean
  selectedId: string | null
  onClose: () => void
  onView: (id: string) => void
  onReuse: (id: string) => void
  onContinue: (id: string) => void
  onDelete: (id: string) => void
  onClear: () => void
}

export function HistoryDialog({
  open,
  history,
  loading,
  selectedId,
  onClose,
  onView,
  onReuse,
  onContinue,
  onDelete,
  onClear,
}: HistoryDialogProps) {
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  const close = () => {
    setConfirmDelete(null)
    setConfirmClear(false)
    onClose()
  }

  return (
    <Modal
      open={open}
      title="生图历史"
      description="本机最多保留最近 24 组生成，清理浏览器数据会一并删除。"
      onClose={close}
      widthClassName="max-w-4xl"
      footer={
        <>
          {history.length > 0 ? (
            <Button
              variant={confirmClear ? 'danger' : 'ghost'}
              size="sm"
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true)
                  return
                }
                setConfirmClear(false)
                onClear()
              }}
            >
              {confirmClear ? '确认清空全部历史' : '清空历史'}
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={close}>
            关闭
          </Button>
        </>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-ink-3">
          <Spinner /> 读取历史…
        </div>
      ) : history.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="还没有生图历史"
          description="成功生成并保存后，这里会按时间排列最近的结果。"
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {history.map((record) => (
            <div key={record.id} className="flex flex-col overflow-hidden rounded-xl border border-line bg-bg/40">
              <div className="relative aspect-[4/3] bg-subtle">
                {record.coverThumb ? (
                  <img
                    src={record.coverThumb}
                    alt="历史封面"
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-ink-3">
                    <Sparkles className="h-5 w-5" />
                  </div>
                )}
                {selectedId === record.id ? (
                  <Badge tone="accent" className="absolute top-2 left-2">
                    当前查看
                  </Badge>
                ) : null}
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
                <p className="line-clamp-2 min-h-8 text-xs leading-4 text-ink">{record.prompt || '无提示词'}</p>
                <p className="text-[11px] text-ink-3">{new Date(record.createdAt).toLocaleString('zh-CN')}</p>
                <p className="text-[11px] text-ink-3">
                  {record.imageIds.length} 张 · {record.params.size} · {record.params.quality}
                  {record.referenceIds.length > 0 ? ` · ${record.referenceIds.length} 张参考` : ''}
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                  <Button size="sm" variant="secondary" onClick={() => onView(record.id)}>
                    查看
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => onContinue(record.id)}>
                    基于此图
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onReuse(record.id)}>
                    回填
                  </Button>
                  <Button
                    size="sm"
                    variant={confirmDelete === record.id ? 'danger' : 'ghost'}
                    className={confirmDelete === record.id ? '' : 'text-danger'}
                    onClick={() => {
                      if (confirmDelete !== record.id) {
                        setConfirmDelete(record.id)
                        return
                      }
                      setConfirmDelete(null)
                      onDelete(record.id)
                    }}
                  >
                    {confirmDelete === record.id ? '确认删除' : '删除'}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
