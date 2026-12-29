import { Download, FolderOpen, History, ImageOff, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatShortDateTime } from '@/lib/date-time'
import { getRedrawHistoryThumbnail } from '@/lib/db/redrawRepo'
import { platformLabel } from '@/lib/link/types'
import { HISTORY_ACTION_LABELS, type RedrawHistorySummary } from '@/lib/redraw/history'
import { useRedrawWorkflow } from './useRedrawWorkflow'

function HistoryThumb({ imageDraftId, title }: { imageDraftId: string; title: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    let url: string | null = null
    setFailed(false)
    setSrc(null)
    void getRedrawHistoryThumbnail(imageDraftId).then((blob) => {
      if (cancelled) return
      if (!blob) {
        setFailed(true)
        return
      }
      url = URL.createObjectURL(blob)
      setSrc(url)
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [imageDraftId])

  if (failed) {
    return (
      <span className="rdx-history-thumb rdx-history-thumb-empty" aria-hidden="true">
        <ImageOff className="h-4 w-4" />
      </span>
    )
  }
  if (!src) {
    return <span className="rdx-history-thumb rdx-history-thumb-loading" aria-hidden="true" />
  }
  return <img className="rdx-history-thumb" src={src} alt={`${title} 缩略图`} />
}

function summaryText(item: RedrawHistorySummary): string {
  if (item.totalImages === 0) return item.hasPublish ? '已解析文案 · 9 平台发布文案' : '尚无两格文案'
  const parts = [`${item.generatedImages}/${item.totalImages} 张已生成`, `${item.composedImages} 张已合成`]
  if (item.coverGenerated) parts.push('封面已生成')
  if (item.hasPublish) parts.push('9 平台文案')
  return parts.join(' · ')
}

export function RedrawHistoryDrawer() {
  const history = useRedrawWorkflow((state) => state.history)
  const open = useRedrawWorkflow((state) => state.historyOpen)
  const busyId = useRedrawWorkflow((state) => state.historyBusyId)
  const batchBusy = useRedrawWorkflow((state) => state.historyBatchBusy)
  const currentId = useRedrawWorkflow((state) => state.draft.historyId)
  const parsing = useRedrawWorkflow((state) => state.parsing)
  const ocrBusy = useRedrawWorkflow((state) => state.ocrBusy)
  const briefBusy = useRedrawWorkflow((state) => state.briefBusy)
  const publishBusy = useRedrawWorkflow((state) => state.publishBusy)
  const tagBusy = useRedrawWorkflow((state) => state.tagBusy)
  const generating = useRedrawWorkflow((state) => state.generating)
  const composing = useRedrawWorkflow((state) => state.composing)
  const exporting = useRedrawWorkflow((state) => state.exporting)
  const closeHistoryDrawer = useRedrawWorkflow((state) => state.closeHistoryDrawer)
  const openHistoryRecord = useRedrawWorkflow((state) => state.openHistoryRecord)
  const exportHistoryRecord = useRedrawWorkflow((state) => state.exportHistoryRecord)
  const deleteHistoryRecord = useRedrawWorkflow((state) => state.deleteHistoryRecord)
  const deleteHistoryRecords = useRedrawWorkflow((state) => state.deleteHistoryRecords)

  const [armedId, setArmedId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [batchArmed, setBatchArmed] = useState(false)
  const armTimer = useRef<number | null>(null)
  const batchTimer = useRef<number | null>(null)
  const workflowBusy = parsing || ocrBusy || briefBusy || publishBusy || tagBusy || generating || composing || exporting
  const actionsDisabled = workflowBusy || Boolean(busyId) || batchBusy
  const selectedSet = new Set(selectedIds)
  const validSelected = history.filter((item) => selectedSet.has(item.id))
  const allSelected = history.length > 0 && validSelected.length === history.length
  const selectionIncludesCurrent = Boolean(currentId) && validSelected.some((item) => item.id === currentId)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeHistoryDrawer()
    }
    document.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [open, closeHistoryDrawer])

  useEffect(() => {
    if (!open) {
      setArmedId(null)
      setSelectedIds([])
      setBatchArmed(false)
      if (armTimer.current !== null) {
        window.clearTimeout(armTimer.current)
        armTimer.current = null
      }
      if (batchTimer.current !== null) {
        window.clearTimeout(batchTimer.current)
        batchTimer.current = null
      }
    }
  }, [open])

  useEffect(() => {
    setSelectedIds((previous) => previous.filter((id) => history.some((item) => item.id === id)))
  }, [history])

  useEffect(() => {
    return () => {
      if (armTimer.current !== null) window.clearTimeout(armTimer.current)
      if (batchTimer.current !== null) window.clearTimeout(batchTimer.current)
    }
  }, [])

  if (!open) return null

  function clearBatchArm() {
    setBatchArmed(false)
    if (batchTimer.current !== null) {
      window.clearTimeout(batchTimer.current)
      batchTimer.current = null
    }
  }

  function armDelete(id: string) {
    if (armedId === id) return
    clearBatchArm()
    setArmedId(id)
    if (armTimer.current !== null) window.clearTimeout(armTimer.current)
    armTimer.current = window.setTimeout(() => {
      setArmedId(null)
      armTimer.current = null
    }, 3000)
  }

  async function confirmDelete(id: string) {
    setArmedId(null)
    if (armTimer.current !== null) {
      window.clearTimeout(armTimer.current)
      armTimer.current = null
    }
    await deleteHistoryRecord(id)
  }

  function toggleSelected(id: string) {
    clearBatchArm()
    setSelectedIds((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]))
  }

  function toggleSelectAll() {
    clearBatchArm()
    setSelectedIds(allSelected ? [] : history.map((item) => item.id))
  }

  function armBatchDelete() {
    if (validSelected.length === 0) return
    setArmedId(null)
    if (armTimer.current !== null) {
      window.clearTimeout(armTimer.current)
      armTimer.current = null
    }
    if (batchArmed) return
    setBatchArmed(true)
    if (batchTimer.current !== null) window.clearTimeout(batchTimer.current)
    batchTimer.current = window.setTimeout(() => {
      setBatchArmed(false)
      batchTimer.current = null
    }, 3000)
  }

  async function confirmBatchDelete() {
    const ids = validSelected.map((item) => item.id)
    if (ids.length === 0) return
    clearBatchArm()
    await deleteHistoryRecords(ids)
  }

  return (
    <div className="rdx-history-overlay">
      <button
        type="button"
        className="rdx-history-backdrop"
        aria-label="关闭历史记录遮罩"
        onClick={closeHistoryDrawer}
      />
      <aside className="rdx-history-drawer" role="dialog" aria-modal="true" aria-label="历史记录">
        <header className="rdx-history-head">
          <div className="rdx-history-head-title">
            <span className="rdx-history-head-icon" aria-hidden="true">
              <History className="h-4 w-4" />
            </span>
            <div>
              <h2>历史记录</h2>
              <p>当前任务在解析、生成、封面、导出时自动保存；打开会切换工作台，删除会同时清理图片。</p>
            </div>
          </div>
          <button type="button" className="rdx-history-close" aria-label="关闭历史记录" onClick={closeHistoryDrawer}>
            <X className="h-4 w-4" />
          </button>
        </header>

        {workflowBusy ? (
          <div className="rdx-history-notice">
            当前有解析、生成或打包任务在进行，完成或停止后再切换、导出或删除历史记录。
          </div>
        ) : null}

        {history.length === 0 ? (
          <div className="rdx-history-empty">
            <History className="h-6 w-6" />
            <b>还没有历史记录</b>
            <p>粘贴链接解析完成后，会自动保存第一条完整任务快照（文案分镜、形象、成图、封面与 9 平台文案）。</p>
          </div>
        ) : (
          <>
            <div className="rdx-history-toolbar">
              <label className="rdx-check">
                <input
                  type="checkbox"
                  checked={allSelected}
                  disabled={actionsDisabled || history.length === 0}
                  onChange={toggleSelectAll}
                />
                全选
              </label>
              <span className="rdx-history-selected-count">已选 {validSelected.length} 条</span>
              <Button
                size="sm"
                variant={batchArmed ? 'danger' : 'ghost'}
                disabled={validSelected.length === 0 || actionsDisabled}
                loading={batchBusy}
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => (batchArmed ? void confirmBatchDelete() : armBatchDelete())}
              >
                {batchArmed
                  ? `确认删除 ${validSelected.length} 条${selectionIncludesCurrent ? '（含当前）' : ''}`
                  : '删除选中'}
              </Button>
            </div>
            <div className="rdx-history-list">
              {history.map((item) => {
                const isCurrent = item.id === currentId
                const isBusy = busyId === item.id
                const armed = armedId === item.id
                const canExport = item.composedImages > 0
                return (
                  <article key={item.id} className={cn('rdx-history-row', isCurrent && 'rdx-history-row-current')}>
                    <div className="rdx-history-row-main">
                      <label className="rdx-check rdx-history-check">
                        <input
                          type="checkbox"
                          checked={selectedSet.has(item.id)}
                          disabled={actionsDisabled}
                          aria-label={`选择 ${item.title}`}
                          onChange={() => toggleSelected(item.id)}
                        />
                      </label>
                      <HistoryThumb
                        key={`${item.imageDraftId}-${item.composedImages}-${item.coverGenerated ? 'c' : 'n'}`}
                        imageDraftId={item.imageDraftId}
                        title={item.title}
                      />
                      <div className="rdx-history-info">
                        <div className="rdx-history-title-line">
                          <b title={item.title}>{item.title}</b>
                          {isCurrent ? <Badge tone="accent">当前</Badge> : null}
                          <Badge tone={item.lastAction === 'exported' ? 'success' : 'muted'}>
                            {HISTORY_ACTION_LABELS[item.lastAction]}
                          </Badge>
                        </div>
                        <div className="rdx-history-meta">
                          <span>
                            {item.platform
                              ? platformLabel(item.platform)
                              : item.inputType === 'question'
                                ? '来自一句话'
                                : '未解析'}
                          </span>
                          {item.author ? <span>{item.author}</span> : null}
                          <span>{formatShortDateTime(item.updatedAt)}</span>
                        </div>
                        <div className="rdx-history-summary">{summaryText(item)}</div>
                        {item.lastExport ? (
                          <div className="rdx-history-export-file" title={item.lastExport.filename}>
                            已导出：{item.lastExport.filename}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="rdx-history-actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isCurrent || actionsDisabled}
                        loading={isBusy && !armed}
                        leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                        onClick={() => void openHistoryRecord(item.id)}
                      >
                        {isCurrent ? '当前任务' : '打开'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!canExport || actionsDisabled}
                        loading={isBusy && canExport}
                        leftIcon={<Download className="h-3.5 w-3.5" />}
                        onClick={() => void exportHistoryRecord(item.id)}
                      >
                        导出
                      </Button>
                      <Button
                        size="sm"
                        variant={armed ? 'danger' : 'ghost'}
                        disabled={actionsDisabled}
                        leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => (armed ? void confirmDelete(item.id) : armDelete(item.id))}
                      >
                        {armed ? '确认删除' : '删除'}
                      </Button>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
