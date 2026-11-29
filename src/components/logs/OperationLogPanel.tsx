import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, RotateCcw, Trash2 } from 'lucide-react'
import {
  DEFAULT_OPERATION_FILTERS,
  type OperationFilters,
  type OperationGroup,
  type OperationLevel,
  type OperationRecord,
  countOperationStatus,
  groupOperations,
  matchesOperation,
} from '../../lib/operation-log'
import { operationLog, useOperationLog } from '../../store/operationLog'
import { store } from '../../store/store'
import { copyText } from '../../lib/clipboard'
import { downloadBlobAs } from '../../lib/image-utils'
import { Badge, Button, ProgressBar } from '../ui'
import { OperationFiltersBar } from './OperationFilters'
import { OperationRow } from './OperationRow'
import { STATUS_LABELS, WORKSPACE_LABELS } from './labels'

export function OperationLogPanel() {
  const state = useOperationLog()
  const [filters, setFilters] = useState<OperationFilters>(DEFAULT_OPERATION_FILTERS)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [autoFollow, setAutoFollow] = useState(true)
  const [copied, setCopied] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const operations = useMemo(
    () =>
      state.order
        .map((id) => state.operations[id])
        .filter((operation): operation is OperationRecord => !!operation),
    [state.order, state.operations],
  )

  const effectiveFilters = useMemo<OperationFilters>(
    () => ({ ...filters, focus: state.focus }),
    [filters, state.focus],
  )
  const filtered = useMemo(
    () => operations.filter((operation) => matchesOperation(operation, effectiveFilters)),
    [operations, effectiveFilters],
  )
  const groups = useMemo(() => groupOperations(filtered), [filtered])
  const counts = useMemo(() => countOperationStatus(operations), [operations])

  useEffect(() => {
    if (autoFollow) scrollRef.current?.scrollTo({ top: 0 })
  }, [state.revision, autoFollow])

  const toggle = (id: string) => {
    if (!expanded.has(id)) {
      // 查看明细时暂停跟随，避免新事件把列表拉回顶部
      setAutoFollow(false)
    }
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const resetFilters = () => {
    setFilters(DEFAULT_OPERATION_FILTERS)
    operationLog.clearFocus()
  }

  const copyFiltered = async () => {
    const text = filtered
      .map((operation) => {
        const head = [
          `[${STATUS_LABELS[operation.status]}]`,
          operation.groupTitle,
          operation.title,
          operation.model ?? '',
          operation.durationMs !== undefined ? `${operation.durationMs}ms` : '',
        ]
          .filter(Boolean)
          .join(' · ')
        const events = operation.events
          .map((event) => `  ${new Date(event.t).toISOString()} ${event.level} ${event.phase} ${event.message}`)
          .join('\n')
        return `${head}\n${events}`
      })
      .join('\n\n')
    if (await copyText(text)) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    }
  }

  const exportJson = () => {
    downloadBlobAs(
      new Blob([operationLog.exportJson()], { type: 'application/json;charset=utf-8' }),
      `operation-log-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
    )
  }

  const clear = () => {
    store.requestConfirm({
      title: '清空操作日志',
      message: '将删除全部操作记录与事件明细，不影响任务、图片和设置。',
      confirmText: '清空',
      run: () => operationLog.clear(),
    })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <span className="text-xs font-medium text-ink">操作日志</span>
        <span className="text-[10px] text-ink-3">
          {counts.running > 0 ? `${counts.running} 进行中 · ` : ''}
          {counts.errors > 0 ? `${counts.errors} 错误 · ` : ''}
          {filtered.length}/{operations.length}
        </span>
        <label className="ml-1 flex cursor-pointer items-center gap-1 text-[10px] text-ink-2">
          <input
            type="checkbox"
            checked={autoFollow}
            onChange={(event) => {
              setAutoFollow(event.target.checked)
              if (event.target.checked) scrollRef.current?.scrollTo({ top: 0 })
            }}
            className="accent-[var(--accent)]"
          />
          跟随最新
        </label>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="xs" onClick={() => void copyFiltered()} disabled={filtered.length === 0}>
            <Copy className="h-3 w-3" /> {copied ? '已复制' : '复制'}
          </Button>
          <Button variant="ghost" size="xs" onClick={exportJson} disabled={operations.length === 0}>
            <Download className="h-3 w-3" /> 导出
          </Button>
          <Button variant="ghost" size="xs" onClick={clear} disabled={operations.length === 0}>
            <Trash2 className="h-3 w-3" /> 清空
          </Button>
        </div>
      </div>

      <OperationFiltersBar
        filters={filters}
        onChange={setFilters}
        onReset={resetFilters}
        focus={state.focus}
        onClearFocus={() => operationLog.clearFocus()}
        shown={filtered.length}
        total={operations.length}
      />

      {state.persistError && (
        <div className="border-b border-danger/20 bg-danger-soft px-3 py-1 text-[10px] text-danger">
          {state.persistError}
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={(event) => setAutoFollow(event.currentTarget.scrollTop <= 24)}
        className="min-h-0 flex-1 overflow-y-auto p-2"
      >
        {!state.loaded ? (
          <Empty text="正在加载操作日志…" />
        ) : operations.length === 0 ? (
          <Empty text="还没有操作日志。调用任意文本、视觉或生图接口后，这里会实时显示。" />
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-[11px] text-ink-3">
            没有匹配的操作
            <Button variant="ghost" size="xs" onClick={resetFilters}>
              <RotateCcw className="h-3 w-3" /> 重置筛选
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {groups.map((group) => (
              <OperationGroupView
                key={group.key}
                group={group}
                expanded={expanded}
                level={filters.level}
                onToggle={toggle}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function OperationGroupView({
  group,
  expanded,
  level,
  onToggle,
}: {
  group: OperationGroup
  expanded: Set<string>
  level: OperationLevel | 'all'
  onToggle: (id: string) => void
}) {
  return (
    <section className="rounded-xl border border-line/70 bg-subtle/20">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line/60 px-2.5 py-1.5">
        <span className="min-w-0 truncate text-[11px] font-medium text-ink">{group.title}</span>
        <Badge tone="muted">{WORKSPACE_LABELS[group.workspace]}</Badge>
        {group.running > 0 && <Badge tone="accent">{group.running} 进行中</Badge>}
        {group.errors > 0 && <Badge tone="danger">{group.errors} 错误</Badge>}
        {group.progress !== undefined && group.running > 0 && (
          <span className="flex w-28 items-center gap-1">
            <ProgressBar value={group.progress} />
            <span className="shrink-0 text-[9px] tabular-nums text-ink-3">{group.progress}%</span>
          </span>
        )}
        <span className="ml-auto text-[9px] text-ink-3">{group.operations.length} 次请求</span>
      </div>
      <div className="space-y-1.5 p-1.5">
        {group.operations.map((operation) => (
          <OperationRow
            key={operation.id}
            operation={operation}
            expanded={expanded.has(operation.id)}
            levelFilter={level}
            onToggle={onToggle}
          />
        ))}
      </div>
    </section>
  )
}

function Empty({ text }: { text: string }) {
  return <div className="flex h-full items-center justify-center px-4 py-10 text-center text-[11px] text-ink-3">{text}</div>
}
