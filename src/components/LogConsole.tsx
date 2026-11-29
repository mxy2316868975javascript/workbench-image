/** 底部日志抽屉：操作日志（结构化）与系统日志双 Tab，跨工作区常驻。 */
import { useEffect, useState } from 'react'
import { ChevronDown, ChevronsUp, Loader2, Terminal } from 'lucide-react'
import { store, useStoreSelector } from '../store/store'
import { useOperationLogSelector } from '../store/operationLog'
import { countOperationStatus } from '../lib/operation-log'
import { OperationLogPanel } from './logs/OperationLogPanel'
import { SystemLogPanel } from './logs/SystemLogPanel'

type LogTab = 'operations' | 'system'

export function LogConsole() {
  const logDrawer = useStoreSelector((state) => state.logDrawer)
  const systemCount = useStoreSelector((state) => state.logs.length)
  const counts = useOperationLogSelector(
    (state) => countOperationStatus(Object.values(state.operations)),
    (previous, next) => previous.running === next.running && previous.errors === next.errors,
  )
  const focus = useOperationLogSelector((state) => state.focus)
  const [tab, setTab] = useState<LogTab>('operations')

  useEffect(() => {
    if (focus) setTab('operations')
  }, [focus])

  if (logDrawer === 'collapsed') {
    return (
      <div className="shrink-0 border-t border-line bg-panel">
        <button
          onClick={() => store.setLogDrawer('open')}
          className="flex h-9 w-full cursor-pointer items-center gap-2 px-4 text-xs text-ink-2 hover:bg-hover"
        >
          <Terminal className="h-3.5 w-3.5" />
          <span className="font-medium">操作日志</span>
          {counts.running > 0 && (
            <span className="flex items-center gap-1 text-[10px] text-accent">
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              {counts.running}
            </span>
          )}
          {counts.errors > 0 && (
            <span className="rounded-md bg-danger-soft px-1.5 py-0.5 text-[10px] font-medium text-danger">
              {counts.errors} 错误
            </span>
          )}
          <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] tabular-nums text-ink-3">
            系统 {systemCount}
          </span>
          <ChevronUpIcon />
        </button>
      </div>
    )
  }

  return (
    <div
      className={`flex shrink-0 flex-col border-t border-line bg-panel transition-[height] duration-200 ${
        logDrawer === 'full' ? 'h-[70vh]' : 'h-64'
      }`}
    >
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-line px-2">
        <TabButton active={tab === 'operations'} onClick={() => setTab('operations')}>
          操作
          {counts.running > 0 && <span className="ml-1 text-[9px] text-accent">{counts.running}</span>}
          {counts.errors > 0 && <span className="ml-1 text-[9px] text-danger">{counts.errors}</span>}
        </TabButton>
        <TabButton active={tab === 'system'} onClick={() => setTab('system')}>
          系统
          <span className="ml-1 text-[9px] text-ink-3">{systemCount}</span>
        </TabButton>
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            title={logDrawer === 'full' ? '退出全屏' : '全屏'}
            onClick={() => store.setLogDrawer(logDrawer === 'full' ? 'open' : 'full')}
          >
            <ChevronsUp className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton title="收起" onClick={() => store.setLogDrawer('collapsed')}>
            <ChevronDown className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {tab === 'operations' ? <OperationLogPanel /> : <SystemLogPanel />}
      </div>
    </div>
  )
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-6 items-center rounded-md px-2 text-[11px] font-medium transition-colors ${
        active ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

function IconButton({
  title,
  onClick,
  children,
}: {
  title: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="flex h-6.5 w-6.5 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink"
    >
      {children}
    </button>
  )
}

function ChevronUpIcon() {
  return <ChevronDown className="ml-auto h-3.5 w-3.5 rotate-180" />
}
