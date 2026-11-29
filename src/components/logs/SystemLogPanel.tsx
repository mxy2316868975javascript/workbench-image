/** 系统日志：保留原来的全局文本日志，供非 LLM 的排队/取消/设置/备份消息使用。 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Terminal, Trash2 } from 'lucide-react'
import { store, useStoreSelector } from '../../store/store'
import { copyText } from '../../lib/clipboard'
import { logTime } from '../../lib/image-utils'
import type { LogLevel, LogLine } from '../../lib/types'
import { Select } from '../ui'

const LEVEL_STYLE: Record<LogLevel, { dot: string; text: string }> = {
  info: { dot: 'bg-ink-3', text: 'text-ink-2' },
  success: { dot: 'bg-success', text: 'text-success' },
  warn: { dot: 'bg-warn', text: 'text-warn' },
  error: { dot: 'bg-danger', text: 'text-danger' },
}

export function SystemLogPanel() {
  const logs = useStoreSelector((state) => state.logs)
  const logFilterImageId = useStoreSelector((state) => state.logFilterImageId)
  const logDrawer = useStoreSelector((state) => state.logDrawer)
  const activeTaskId = useStoreSelector((state) => state.activeTaskId)
  const tasks = useStoreSelector((state) => state.tasks)
  const [autoScroll, setAutoScroll] = useState(true)
  const [copied, setCopied] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const lastT = logs[logs.length - 1]?.t

  const candidates = useMemo(() => {
    if (logFilterImageId) return [{ value: logFilterImageId, label: `图片 ${shortId(logFilterImageId)}` }]
    if (activeTaskId && tasks[activeTaskId]) {
      return tasks[activeTaskId].imageIds.map((id) => ({
        value: id,
        label: `#${tasks[activeTaskId].imageIds.indexOf(id) + 1}`,
      }))
    }
    return []
  }, [logFilterImageId, activeTaskId, tasks])

  const shown = useMemo(() => {
    if (!logFilterImageId) return logs
    return logs.filter((line) => line.imageId === logFilterImageId)
  }, [logs, logFilterImageId])

  useEffect(() => {
    if (autoScroll && bodyRef.current && logDrawer !== 'collapsed') {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [lastT, shown.length, autoScroll, logDrawer])

  const copyShown = async () => {
    if (await copyText(shown.map(formatLine).join('\n'))) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-8 shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 text-xs">
        <Terminal className="h-3.5 w-3.5 text-ink-3" />
        <span className="font-medium text-ink-2">系统日志</span>
        <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] tabular-nums text-ink-2">{shown.length}</span>
        <div className="ml-1 w-32">
          <Select
            size="sm"
            value={logFilterImageId ?? ''}
            options={[{ value: '', label: '全部日志' }, ...candidates]}
            onChange={(value) => store.setLogFilterImageId(value || null)}
          />
        </div>
        <label className="flex cursor-pointer items-center gap-1 text-[11px] text-ink-2">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(event) => setAutoScroll(event.target.checked)}
            className="accent-[var(--accent)]"
          />
          自动滚动
        </label>
        <div className="ml-auto flex items-center gap-1">
          <ToolBtn title="复制日志" onClick={() => void copyShown()}>
            <Copy className="h-3.5 w-3.5" />
            {copied ? <span className="text-[9px] text-success">✓</span> : null}
          </ToolBtn>
          <ToolBtn title="清空" onClick={() => store.clearLogs()}>
            <Trash2 className="h-3.5 w-3.5" />
          </ToolBtn>
        </div>
      </div>

      <div
        ref={bodyRef}
        onScroll={(event) => {
          const element = event.currentTarget
          setAutoScroll(element.scrollHeight - element.scrollTop - element.clientHeight < 24)
        }}
        className="log-font min-h-0 flex-1 overflow-y-auto px-3 py-2"
      >
        {shown.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-ink-3">
            {logFilterImageId ? '当前筛选没有系统日志，可在上方切回「全部日志」' : '暂无系统日志。'}
          </div>
        ) : (
          shown.map((line) => <LogRow key={`${line.t}-${line.imageId ?? ''}-${line.text}`} line={line} />)
        )}
      </div>
    </div>
  )
}

function LogRow({ line }: { line: LogLine }) {
  const style = LEVEL_STYLE[line.level]
  return (
    <div className="flex items-start gap-2 py-px">
      <span className="shrink-0 tabular-nums text-ink-3">{logTime(line.t)}</span>
      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
      {line.imageId && (
        <button
          onClick={() => store.setLogFilterImageId(line.imageId!)}
          className="shrink-0 cursor-pointer rounded bg-subtle px-1 text-[10px] leading-4 text-accent hover:bg-accent-soft"
          title="只看这张图的系统日志"
        >
          {shortId(line.imageId)}
        </button>
      )}
      <span className={`break-all ${style.text}`}>{line.text}</span>
    </div>
  )
}

function ToolBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink"
    >
      {children}
    </button>
  )
}

function shortId(id: string) {
  return id.slice(-6)
}

function formatLine(line: LogLine) {
  return `[${logTime(line.t)}] ${line.level.toUpperCase().padEnd(7)} ${line.imageId ? `(${shortId(line.imageId)}) ` : ''}${line.text}`
}
