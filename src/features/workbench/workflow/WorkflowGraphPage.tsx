/**
 * 图文工作流的只读图页面。
 * 路由建议：/posts/:postId/flow 或 /posts/:postId/graph，由 router 读取 useParams 后传入 postId。
 */

import '@xyflow/react/style.css'
import { AlertTriangle, ArrowLeft, FileText, Play, X } from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, EmptyState, Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import { DEFAULT_CONTENT_WORKFLOW } from '@/lib/content/workflow/defaultWorkflow'
import { POST_STATUS_META, useWorkbenchStore } from '../useWorkbenchStore'
import { ContentWorkflowCanvas } from './ContentWorkflowCanvas'
import { NodeInspector } from './NodeInspector'
import { CONTENT_RUN_STATUS_META } from './status'
import './workflow.css'

export interface WorkflowGraphPageProps {
  /** 路由 /posts/:postId/flow 的 postId；不传时使用 store 里已经打开的图文。 */
  postId?: string
}

function GraphLoading({ label }: { label: string }) {
  return (
    <div className="grid h-full place-items-center px-6">
      <p className="flex items-center gap-2 text-xs text-ink-3">
        <Spinner className="h-4 w-4" />
        {label}
      </p>
    </div>
  )
}

export function WorkflowGraphPage({ postId }: WorkflowGraphPageProps) {
  const post = useWorkbenchStore((state) => state.post)
  const run = useWorkbenchStore((state) => state.run)
  const definition = useWorkbenchStore((state) => state.definition)
  const selectedNodeId = useWorkbenchStore((state) => state.selectedNodeId)
  const loading = useWorkbenchStore((state) => state.loading)
  const running = useWorkbenchStore((state) => state.running)
  const isMockData = useWorkbenchStore((state) => state.isMockData)
  const error = useWorkbenchStore((state) => state.error)
  const loadPost = useWorkbenchStore((state) => state.loadPost)
  const runWorkflow = useWorkbenchStore((state) => state.runWorkflow)
  const retryNode = useWorkbenchStore((state) => state.retryNode)
  const selectNode = useWorkbenchStore((state) => state.selectNode)
  const clearError = useWorkbenchStore((state) => state.clearError)

  const storePostId = post?.id ?? null
  const mismatched = Boolean(postId && postId !== storePostId)

  useEffect(() => {
    if (!postId || postId === storePostId) return
    void loadPost(postId).catch(() => {})
  }, [postId, storePostId, loadPost])

  if (mismatched) {
    if (loading || !error) return <GraphLoading label="正在读取图文工作流…" />
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState icon={<FileText className="h-6 w-6" />} title="无法打开这篇图文" description={error} />
      </div>
    )
  }

  if (!post) {
    if (loading) return <GraphLoading label="正在读取图文工作流…" />
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="没有打开的图文"
          description={error ?? '从图文列表打开一条图文，再查看它的工作流。'}
        />
      </div>
    )
  }

  const activeDefinition = definition ?? DEFAULT_CONTENT_WORKFLOW
  const runStatus = run?.status ?? 'idle'
  const runMeta = CONTENT_RUN_STATUS_META[runStatus]
  const postMeta = POST_STATUS_META[post.status]
  const currentNode = run?.currentNodeId
    ? activeDefinition.nodes.find((node) => node.id === run.currentNodeId)
    : undefined
  const errorNode = activeDefinition.nodes.find((node) => run?.nodeStates[node.id]?.status === 'error')
  const finishedCount = activeDefinition.nodes.filter((node) => {
    const status = run?.nodeStates[node.id]?.status
    return status === 'success' || status === 'skipped'
  }).length
  const effectiveSelectedNodeId =
    selectedNodeId && activeDefinition.nodes.some((node) => node.id === selectedNodeId)
      ? selectedNodeId
      : (run?.currentNodeId ?? null)

  const canRun = !running && !loading && runStatus !== 'success' && runStatus !== 'canceled'
  const runLabel =
    runStatus === 'waiting_human'
      ? '继续运行'
      : runStatus === 'error'
        ? '重试失败节点'
        : runStatus === 'success'
          ? '运行已完成'
          : runStatus === 'canceled'
            ? '运行已取消'
            : '运行工作流'

  let hint = '尚未运行。点击“运行工作流”从第一个节点开始。'
  if (runStatus === 'running') hint = '工作流运行中，节点状态会自动刷新。'
  else if (runStatus === 'waiting_human') hint = '有节点等待人工确认，点击“继续运行”推进。'
  else if (runStatus === 'error') hint = '运行中断，可在节点详情里单独重试失败节点。'
  else if (runStatus === 'success') hint = '工作流已运行完成，可返回图文查看结果。'
  else if (runStatus === 'canceled') hint = '本次运行已取消。'

  const handleRun = () => {
    void runWorkflow().catch(() => {})
  }

  const handleRetry = (nodeId: string) => {
    void retryNode(nodeId).catch(() => {})
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="shrink-0 border-b border-line bg-panel/80 px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Link
              to={`/posts/${post.id}`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1.5 text-[11px] text-ink-2 transition-colors hover:bg-hover hover:text-ink sm:min-h-8"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回图文
            </Link>
            <span className="h-4 w-px shrink-0 bg-line" aria-hidden="true" />
            <h1 className="truncate text-sm font-semibold text-ink">{post.title}</h1>
            <Badge tone={postMeta.tone}>{postMeta.label}</Badge>
            {isMockData ? <Badge tone="warn">示例数据</Badge> : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={runMeta.tone}>
              <span className={cn('mr-1 h-1.5 w-1.5 rounded-full', runMeta.dot)} />
              {runMeta.label}
            </Badge>
            <Button
              size="sm"
              className="min-h-11 sm:min-h-8"
              variant="primary"
              leftIcon={<Play className="h-3.5 w-3.5" />}
              loading={running}
              disabled={!canRun}
              onClick={handleRun}
            >
              {runLabel}
            </Button>
          </div>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-3">
          <span>
            {activeDefinition.name} · v{activeDefinition.version}
          </span>
          <span>
            {finishedCount}/{activeDefinition.nodes.length} 节点完成
          </span>
          {currentNode ? <span>当前：{currentNode.title}</span> : null}
          <span className="min-w-0 flex-1">{hint}</span>
          <span className="shrink-0 text-ink-3/80">画布只读 · 拖动只调整布局</span>
        </div>
      </header>

      {error ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-danger/30 bg-danger-soft px-4 py-1.5 text-[11px] text-danger">
          <p role="alert" className="min-w-0 flex-1 truncate" title={error}>
            {error}
          </p>
          <button
            type="button"
            onClick={clearError}
            aria-label="关闭错误提示"
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-md px-1.5 transition-colors hover:bg-danger/10 sm:min-h-7"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {run?.error ? (
        <p
          role="alert"
          className="shrink-0 border-b border-danger/25 bg-danger-soft/45 px-4 py-1.5 text-[11px] text-danger"
          title={run.error}
        >
          {run.error}
        </p>
      ) : null}

      {errorNode && runStatus !== 'running' ? (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-danger/30 bg-danger-soft/70 px-4 py-1.5 text-[11px] text-danger">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <p className="min-w-0 flex-1">节点「{errorNode.title}」失败。点击画布选中该节点，在节点详情里重试。</p>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="h-[460px] w-full shrink-0 border-b border-line bg-bg/40 lg:h-auto lg:min-h-0 lg:flex-1 lg:border-b-0">
          <ContentWorkflowCanvas
            definition={definition}
            run={run}
            selectedNodeId={effectiveSelectedNodeId}
            onSelectNode={selectNode}
          />
        </div>

        <div className="shrink-0 bg-panel/55 lg:w-[360px] lg:min-h-0 lg:overflow-hidden lg:border-l lg:border-line">
          <NodeInspector
            definition={definition}
            run={run}
            nodeId={effectiveSelectedNodeId}
            onRetry={handleRetry}
            retrying={running}
          />
        </div>
      </div>
    </div>
  )
}
