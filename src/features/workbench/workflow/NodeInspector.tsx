/**
 * 工作流节点检查器：只读展示输入、输出、错误和耗时。
 * 失败/警告节点提供单节点重试入口，由外部绑定 store.retryNode。
 */

import { AlertTriangle, RotateCcw, Waypoints } from 'lucide-react'
import { Button, StructuredResult } from '@/components/ui'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import type { WorkflowDefinition, WorkflowRun } from '@/lib/content/types'
import { DEFAULT_CONTENT_WORKFLOW } from '@/lib/content/workflow/defaultWorkflow'
import { CONTENT_NODE_ICONS } from './nodeIcons'
import { CONTENT_NODE_STATUS_META, CONTENT_NODE_TYPE_LABEL, formatDuration, isRetryableStatus } from './status'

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
        <div className="grid flex-1 place-items-center px-6 py-10">
          <div className="max-w-[240px] text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-line bg-subtle/60 text-ink-3">
              <Waypoints className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-medium text-ink">未选中节点</p>
            <p className="mt-1 text-[11px] leading-5 text-ink-3">点击画布上的节点，查看它的输入、输出、错误和耗时。</p>
          </div>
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
  const hasConfig = Object.keys(node.config).length > 0
  const hasOutput = state?.output !== null && state?.output !== undefined
  const isError = status === 'error'
  const showError = Boolean(state?.error) || (isError && hasOutput)

  return (
    <section aria-label="节点详情" className="flex h-full flex-col">
      <WorkflowInspectorHeader
        index={index}
        title={node.title}
        icon={CONTENT_NODE_ICONS[node.type]}
        status={status}
        statusLabel={meta.label}
        hint={`${CONTENT_NODE_TYPE_LABEL[node.type]}节点 · ${node.id}`}
        meta={duration}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {node.description ? <p className="text-xs leading-5 text-ink-2">{node.description}</p> : null}

        {state?.summary ? (
          <p className="rounded-xl border border-accent/20 bg-accent-soft/20 px-3 py-2 text-[11px] leading-5 text-ink-2">
            {state.summary}
          </p>
        ) : null}

        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-line bg-subtle/45 px-2.5 py-1.5">
            <dt className="text-[10px] text-ink-3">耗时</dt>
            <dd className="mt-0.5 font-mono text-xs text-ink">{duration ?? '—'}</dd>
          </div>
          <div className="rounded-lg border border-line bg-subtle/45 px-2.5 py-1.5">
            <dt className="text-[10px] text-ink-3">节点类型</dt>
            <dd className="mt-0.5 truncate text-xs text-ink">{CONTENT_NODE_TYPE_LABEL[node.type]}</dd>
          </div>
        </dl>

        <WorkflowInspectorSection title="输入">
          {node.type === 'start' ? (
            <p className="text-[11px] leading-5 text-ink-2">
              工作流输入：
              {activeDefinition.inputs.length > 0 ? activeDefinition.inputs.join('、') : '无'}
            </p>
          ) : null}
          <p className="mt-1 text-[11px] leading-5 text-ink-2">
            上游节点：{upstream.length > 0 ? upstream.join('、') : '无'}
          </p>
        </WorkflowInspectorSection>

        {hasConfig ? (
          <WorkflowInspectorSection title="配置">
            <div className="rounded-lg border border-line bg-subtle/45 px-2.5 py-2">
              <StructuredResult value={node.config} />
            </div>
          </WorkflowInspectorSection>
        ) : null}

        {!showError ? (
          <WorkflowInspectorSection title="输出">
            {hasOutput ? (
              <div className="rounded-lg border border-line bg-subtle/45 px-2.5 py-2">
                <StructuredResult value={state?.output} />
              </div>
            ) : (
              <p className="text-[11px] text-ink-3">暂无输出</p>
            )}
          </WorkflowInspectorSection>
        ) : null}

        {showError ? (
          <WorkflowInspectorSection title="错误结果">
            <div className="space-y-2 rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2">
              <h4 className="flex items-center gap-1 text-[11px] font-semibold text-danger">
                <AlertTriangle className="h-3.5 w-3.5" />
                执行失败
              </h4>
              {state?.error ? (
                <p className="whitespace-pre-wrap break-words text-[11px] leading-5 text-danger">{state.error}</p>
              ) : null}
              {hasOutput ? <StructuredResult value={state?.output} tone="danger" /> : null}
            </div>
          </WorkflowInspectorSection>
        ) : null}
      </div>

      {canRetry ? (
        <div className="space-y-1.5 border-t border-line bg-panel/95 px-4 py-3 backdrop-blur">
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
    </section>
  )
}
