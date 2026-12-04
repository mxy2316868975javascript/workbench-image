import {
  CheckCircle2,
  Compass,
  FileText,
  Image as ImageIcon,
  type LucideIcon,
  Play,
  RefreshCw,
  Settings2,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { Badge, type BadgeTone } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { WorkflowNodeState, WorkflowNodeStatus, WorkflowNodeType, WorkflowRun } from '@/lib/content/types'
import type { RunTimelineProps } from '../contracts'

export const WORKFLOW_NODE_STATUS_META: Record<
  WorkflowNodeStatus,
  { label: string; tone: BadgeTone; border: string; dot: string }
> = {
  idle: { label: '未开始', tone: 'muted', border: 'border-line', dot: 'bg-ink-3' },
  running: { label: '进行中', tone: 'accent', border: 'border-accent', dot: 'animate-pulse bg-accent' },
  waiting_human: { label: '待确认', tone: 'warn', border: 'border-warn/50', dot: 'bg-warn' },
  success: { label: '已完成', tone: 'success', border: 'border-success/45', dot: 'bg-success' },
  warning: { label: '有警告', tone: 'warn', border: 'border-warn/55', dot: 'bg-warn' },
  error: { label: '失败', tone: 'danger', border: 'border-danger/55', dot: 'bg-danger' },
  skipped: { label: '已跳过', tone: 'muted', border: 'border-dashed border-line', dot: 'bg-ink-3' },
}

const RUN_STATUS_META: Record<WorkflowRun['status'], { label: string; tone: BadgeTone; dot: string }> = {
  idle: { label: '未开始', tone: 'muted', dot: 'bg-ink-3' },
  running: { label: '运行中', tone: 'accent', dot: 'animate-pulse bg-accent' },
  waiting_human: { label: '待确认', tone: 'warn', dot: 'bg-warn' },
  success: { label: '已完成', tone: 'success', dot: 'bg-success' },
  error: { label: '失败', tone: 'danger', dot: 'bg-danger' },
  canceled: { label: '已取消', tone: 'muted', dot: 'bg-ink-3' },
}

const NODE_ICONS: Record<WorkflowNodeType, LucideIcon> = {
  start: Play,
  end: CheckCircle2,
  llm: Sparkles,
  image: ImageIcon,
  human: UserRound,
  tool: Settings2,
  condition: Compass,
  iteration: RefreshCw,
  code: FileText,
}

function formatDuration(state: WorkflowNodeState | undefined): string | null {
  if (!state || state.startedAt === null) return null
  const end = state.finishedAt ?? Date.now()
  const seconds = Math.max(0, Math.round((end - state.startedAt) / 1000))
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m${seconds % 60}s`
}

export function RunTimeline({
  definition,
  run,
  selectedNodeId,
  onSelectNode,
  onRetry,
  disabled = false,
}: RunTimelineProps) {
  const statusMeta = RUN_STATUS_META[run.status]
  const currentNode = definition.nodes.find((node) => node.id === run.currentNodeId)
  const finishedCount = definition.nodes.filter(
    (node) => run.nodeStates[node.id]?.status === 'success' || run.nodeStates[node.id]?.status === 'skipped',
  ).length

  return (
    <section aria-label="运行时间线" className="shrink-0 border-t border-line bg-panel/70">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-semibold text-ink">运行时间线</h2>
          <span className="inline-flex items-center gap-1.5">
            <span className={cn('h-1.5 w-1.5 rounded-full', statusMeta.dot)} />
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          </span>
          {currentNode ? <span className="text-[11px] text-ink-3">当前：{currentNode.title}</span> : null}
          <span className="text-[11px] text-ink-3">
            {finishedCount}/{definition.nodes.length} 节点完成
          </span>
        </div>
        <span className="text-[10px] text-ink-3">点击节点切换检查项，失败节点可单独重试</span>
      </header>

      {run.error ? (
        <p role="alert" className="mx-4 mt-1 truncate text-[11px] text-danger" title={run.error}>
          {run.error}
        </p>
      ) : null}

      {definition.nodes.length === 0 ? (
        <p className="px-4 py-4 text-[11px] text-ink-3">工作流定义为空，等待注入 WorkflowDefinition。</p>
      ) : (
        <div className="flex gap-2 overflow-x-auto px-4 pb-3 pt-2">
          {definition.nodes.map((node) => {
            const state = run.nodeStates[node.id]
            const status = state?.status ?? 'idle'
            const meta = WORKFLOW_NODE_STATUS_META[status]
            const Icon = NODE_ICONS[node.type]
            const selected = node.id === selectedNodeId
            const canRetry = status === 'error' || status === 'warning'
            const duration = formatDuration(state)

            return (
              <div
                key={node.id}
                className={cn(
                  'flex w-[172px] shrink-0 flex-col rounded-xl border bg-panel p-2',
                  meta.border,
                  selected && 'ring-2 ring-accent/25',
                  node.id === run.currentNodeId && 'bg-accent-soft/25',
                )}
              >
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  title={state?.error ?? state?.summary ?? node.description}
                  onClick={() => onSelectNode(node.id)}
                  className="flex min-h-11 w-full cursor-pointer flex-col items-start gap-1 text-left disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="flex w-full items-center justify-between gap-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-ink-3" />
                      <span className="truncate text-xs font-medium text-ink">{node.title}</span>
                    </span>
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', meta.dot)} />
                  </span>
                  <span className="text-[10px] text-ink-3">
                    {meta.label}
                    {duration ? ` · ${duration}` : ''}
                  </span>
                  {state?.summary ? (
                    <span className="line-clamp-2 text-[10px] leading-4 text-ink-3">{state.summary}</span>
                  ) : null}
                </button>

                {canRetry ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onRetry(node.id)}
                    className="mt-1 min-h-11 cursor-pointer rounded-lg border border-line bg-subtle/70 text-[11px] font-medium text-ink-2 transition-colors hover:border-ink-3/40 hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    重试
                  </button>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
