/**
 * 工作流节点检查器：只读展示输入、输出、错误和耗时。
 * 失败/警告节点提供单节点重试入口，由外部绑定 store.retryNode。
 */

import { AlertTriangle, RotateCcw, Waypoints } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import type { WorkflowDefinition, WorkflowRun } from '@/lib/content/types'
import { DEFAULT_CONTENT_WORKFLOW } from '@/lib/content/workflow/defaultWorkflow'
import {
  CONTENT_NODE_STATUS_META,
  CONTENT_NODE_TYPE_LABEL,
  formatDetail,
  formatDuration,
  isRetryableStatus,
} from './status'

export interface NodeInspectorProps {
  definition: WorkflowDefinition | null
  run: WorkflowRun | null
  nodeId: string | null
  /** 通常绑定 useWorkbenchStore 的 retryNode。 */
  onRetry?: (nodeId: string) => void
  /** 运行中时禁用重试，避免重复触发。 */
  retrying?: boolean
}

export function NodeInspector({ definition, run, nodeId, onRetry, retrying = false }: NodeInspectorProps) {
  const activeDefinition = definition ?? DEFAULT_CONTENT_WORKFLOW
  const node = nodeId ? activeDefinition.nodes.find((item) => item.id === nodeId) : undefined

  if (!node) {
    return (
      <section aria-label="节点详情" className="flex h-full flex-col">
        <header className="border-b border-line px-4 py-2.5">
          <h2 className="text-xs font-semibold text-ink">节点详情</h2>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
          <Waypoints className="h-5 w-5 text-ink-3" />
          <p className="text-xs text-ink-2">未选中节点</p>
          <p className="max-w-xs text-[11px] leading-5 text-ink-3">
            点击画布上的节点，查看它的输入、输出、错误和耗时。
          </p>
        </div>
      </section>
    )
  }

  const state = run?.nodeStates[node.id]
  const status = state?.status ?? 'idle'
  const meta = CONTENT_NODE_STATUS_META[status]
  const duration = formatDuration(state?.startedAt ?? null, state?.finishedAt ?? null)
  const index = activeDefinition.nodes.findIndex((item) => item.id === node.id) + 1
  const upstream = activeDefinition.edges
    .filter((edge) => edge.target === node.id)
    .map((edge) => activeDefinition.nodes.find((item) => item.id === edge.source)?.title)
    .filter((title): title is string => Boolean(title))
  const canRetry = isRetryableStatus(status) && Boolean(onRetry)
  const configText = Object.keys(node.config).length > 0 ? formatDetail(node.config) : null
  const outputText = formatDetail(state?.output)
  const errorText = formatDetail(state?.error)

  return (
    <section aria-label="节点详情" className="flex h-full flex-col">
      <header className="border-b border-line px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="font-mono text-[11px] tabular-nums text-ink-3">{String(index).padStart(2, '0')}</span>
            <h2 className="truncate text-sm font-semibold text-ink">{node.title}</h2>
          </div>
          <Badge tone={meta.tone} className="shrink-0">
            <span className={`mr-1 h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
          </Badge>
        </div>
        <p className="mt-0.5 text-[10px] text-ink-3">
          {CONTENT_NODE_TYPE_LABEL[node.type]}节点 · {node.id}
        </p>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {node.description ? <p className="text-xs leading-5 text-ink-2">{node.description}</p> : null}

        {state?.summary ? (
          <p className="rounded-lg border-l-2 border-accent/50 bg-accent-soft/25 px-2.5 py-1.5 text-[11px] leading-5 text-ink-2">
            {state.summary}
          </p>
        ) : null}

        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-line bg-subtle/45 px-2.5 py-1.5">
            <dt className="text-[10px] text-ink-3">耗时</dt>
            <dd className="mt-0.5 font-mono text-xs text-ink">{duration ?? '—'}</dd>
          </div>
          <div className="rounded-lg border border-line bg-subtle/45 px-2.5 py-1.5">
            <dt className="text-[10px] text-ink-3">运行状态</dt>
            <dd className="mt-0.5 text-xs text-ink">{meta.label}</dd>
          </div>
        </dl>

        <div>
          <h3 className="text-[11px] font-semibold text-ink">输入</h3>
          {node.type === 'start' ? (
            <p className="mt-1 text-[11px] leading-5 text-ink-2">
              工作流输入：
              {activeDefinition.inputs.length > 0 ? activeDefinition.inputs.join('、') : '无'}
            </p>
          ) : null}
          <p className="mt-1 text-[11px] leading-5 text-ink-2">
            上游节点：{upstream.length > 0 ? upstream.join('、') : '无'}
          </p>
        </div>

        {configText ? (
          <div>
            <h3 className="text-[11px] font-semibold text-ink">配置</h3>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-subtle/55 px-2.5 py-2 font-mono text-[11px] leading-4 text-ink-2">
              {configText}
            </pre>
          </div>
        ) : null}

        <div>
          <h3 className="text-[11px] font-semibold text-ink">输出</h3>
          {outputText ? (
            <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-subtle/55 px-2.5 py-2 font-mono text-[11px] leading-4 text-ink-2">
              {outputText}
            </pre>
          ) : (
            <p className="mt-1 text-[11px] text-ink-3">暂无输出</p>
          )}
        </div>

        {errorText ? (
          <div>
            <h3 className="flex items-center gap-1 text-[11px] font-semibold text-danger">
              <AlertTriangle className="h-3.5 w-3.5" />
              错误
            </h3>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2 font-mono text-[11px] leading-4 text-danger">
              {errorText}
            </pre>
          </div>
        ) : null}

        {canRetry ? (
          <div className="mt-auto space-y-1.5 border-t border-line pt-3">
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11 w-full sm:min-h-8"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              loading={retrying}
              disabled={retrying}
              onClick={() => onRetry?.(node.id)}
            >
              重试此节点
            </Button>
            <p className="text-[10px] leading-4 text-ink-3">只重新执行当前节点，不会重置整条工作流。</p>
          </div>
        ) : null}
      </div>
    </section>
  )
}
