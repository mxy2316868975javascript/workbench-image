import { Download, FileText, GitBranch, Play, Save, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, EmptyState, Spinner } from '@/components/ui'
import { DEFAULT_TWO_PANEL_TEMPLATE } from '@/lib/content/constants'
import type { IPProfile, QARecord } from '@/lib/content/types'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { CanvasPreview } from './components/CanvasPreview'
import { ExportDialog } from './components/ExportDialog'
import { InspectorPanel } from './components/InspectorPanel'
import { PageSequence } from './components/PageSequence'
import { PanelCandidates } from './components/PanelCandidates'
import { RunTimeline } from './components/RunTimeline'
import { loadIPProfile } from './ipProfile'
import { useContentImageUrls } from './useContentImageUrls'
import { POST_STATUS_META, useWorkbenchStore } from './useWorkbenchStore'

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export interface WorkbenchPageProps {
  /** 路由 /posts/:id 的 id；不传时使用 store 里已经打开或示例的图文。 */
  postId?: string
}

export function WorkbenchPage({ postId }: WorkbenchPageProps) {
  const navigate = useNavigate()
  const pushToast = useAppStore((state) => state.pushToast)
  const post = useWorkbenchStore((state) => state.post)
  const run = useWorkbenchStore((state) => state.run)
  const definition = useWorkbenchStore((state) => state.definition)
  const selectedPageId = useWorkbenchStore((state) => state.selectedPageId)
  const selectedPanelId = useWorkbenchStore((state) => state.selectedPanelId)
  const activeTab = useWorkbenchStore((state) => state.activeTab)
  const selectedNodeId = useWorkbenchStore((state) => state.selectedNodeId)
  const loading = useWorkbenchStore((state) => state.loading)
  const saving = useWorkbenchStore((state) => state.saving)
  const running = useWorkbenchStore((state) => state.running)
  const dirty = useWorkbenchStore((state) => state.dirty)
  const isMockData = useWorkbenchStore((state) => state.isMockData)
  const error = useWorkbenchStore((state) => state.error)
  const qa = useWorkbenchStore((state) => state.qa)
  const qaRunning = useWorkbenchStore((state) => state.qaRunning)

  const selectPage = useWorkbenchStore((state) => state.selectPage)
  const selectPanel = useWorkbenchStore((state) => state.selectPanel)
  const setActiveTab = useWorkbenchStore((state) => state.setActiveTab)
  const selectNode = useWorkbenchStore((state) => state.selectNode)
  const updateScript = useWorkbenchStore((state) => state.updateScript)
  const updatePagePlan = useWorkbenchStore((state) => state.updatePagePlan)
  const updatePanelSpec = useWorkbenchStore((state) => state.updatePanelSpec)
  const updateTextBlock = useWorkbenchStore((state) => state.updateTextBlock)
  const clearError = useWorkbenchStore((state) => state.clearError)
  const save = useWorkbenchStore((state) => state.save)
  const runWorkflow = useWorkbenchStore((state) => state.runWorkflow)
  const retryNode = useWorkbenchStore((state) => state.retryNode)
  const loadPost = useWorkbenchStore((state) => state.loadPost)
  const runQA = useWorkbenchStore((state) => state.runQA)
  const saveQA = useWorkbenchStore((state) => state.saveQA)

  const [exportOpen, setExportOpen] = useState(false)
  const [ipProfile, setIpProfile] = useState<IPProfile | null>(null)

  const selectedPage = useMemo(() => {
    if (!post) return null
    return (
      post.pages.find((page) => page.id === selectedPageId) ??
      [...post.pages].sort((left, right) => left.order - right.order)[0] ??
      null
    )
  }, [post, selectedPageId])

  const selectedImageIds = useMemo(
    () =>
      selectedPage
        ? selectedPage.panels.flatMap((panel) => (panel.selectedImageId ? [panel.selectedImageId] : []))
        : [],
    [selectedPage],
  )
  const imageUrls = useContentImageUrls(selectedImageIds)

  useEffect(() => {
    let active = true
    if (!post?.ipCharacterId) {
      setIpProfile(null)
      return
    }
    void loadIPProfile(post.ipCharacterId).then(
      (profile) => {
        if (active) setIpProfile(profile)
      },
      () => {
        if (active) setIpProfile(null)
      },
    )
    return () => {
      active = false
    }
  }, [post?.ipCharacterId])

  const currentPostId = post?.id ?? null
  useEffect(() => {
    if (!postId || postId === currentPostId) return
    void loadPost(postId).catch(() => {})
  }, [postId, currentPostId, loadPost])

  if (loading && !post) {
    return (
      <div className="grid h-full place-items-center">
        <p className="flex items-center gap-2 text-xs text-ink-3">
          <Spinner className="h-4 w-4" />
          正在读取图文…
        </p>
      </div>
    )
  }

  if (!post) {
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="没有打开的图文"
          description={error ?? '从图文列表打开一条图文，或新建一条后再进入工作台。'}
        />
      </div>
    )
  }

  const statusMeta = POST_STATUS_META[post.status]
  const panelCount = post.pages.reduce((total, page) => total + page.panels.length, 0)
  const syncLabel = saving ? '保存中…' : isMockData ? '示例数据未持久化' : dirty ? '有未保存修改' : '已保存'

  const handleSave = async () => {
    try {
      await save()
      pushToast('success', '图文已保存')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const handleRun = async () => {
    try {
      await runWorkflow()
      pushToast('success', '工作流运行完成')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const handleRetry = async (nodeId: string) => {
    try {
      await retryNode(nodeId)
      pushToast('success', '节点已重新执行')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const handleExport = () => setExportOpen(true)

  const handleRunQA = async () => {
    try {
      await runQA()
      pushToast('success', 'QA 自动检查已完成')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const handleChangeQA = async (next: QARecord) => {
    try {
      await saveQA(next)
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/80 px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-sm font-semibold text-ink">{post.title}</h1>
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            {isMockData ? <Badge tone="warn">示例数据</Badge> : null}
            <span className="text-[10px] text-ink-3">{syncLabel}</span>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-ink-3">
            版本 v{post.version} · {post.pages.length} 页 · {panelCount} 格 · 更新于 {formatDate(post.updatedAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            className="min-h-11 sm:min-h-8"
            variant="secondary"
            leftIcon={<Save className="h-3.5 w-3.5" />}
            loading={saving}
            disabled={saving}
            onClick={() => void handleSave()}
          >
            保存
          </Button>
          <Button
            size="sm"
            className="min-h-11 sm:min-h-8"
            variant="primary"
            leftIcon={<Play className="h-3.5 w-3.5" />}
            loading={running}
            disabled={running}
            onClick={() => void handleRun()}
          >
            运行
          </Button>
          <Button
            size="sm"
            className="min-h-11 sm:min-h-8"
            variant="secondary"
            leftIcon={<GitBranch className="h-3.5 w-3.5" />}
            onClick={() => navigate(`/posts/${post.id}/workflow`)}
          >
            流程
          </Button>
          <Button
            size="sm"
            className="min-h-11 sm:min-h-8"
            variant="secondary"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={handleExport}
          >
            导出
          </Button>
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

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="shrink-0 border-b border-line bg-panel/55 lg:min-h-0 lg:w-60 lg:overflow-hidden lg:border-b-0 lg:border-r">
          <PageSequence post={post} selectedPageId={selectedPage?.id ?? null} onSelectPage={selectPage} />
        </div>

        <div className="flex min-h-[460px] min-w-0 flex-1 items-start justify-center overflow-y-auto bg-bg/40 p-4 lg:min-h-0">
          {selectedPage ? (
            <div className="mx-auto flex w-full max-w-[620px] flex-col gap-4">
              <CanvasPreview
                post={post}
                page={selectedPage}
                template={DEFAULT_TWO_PANEL_TEMPLATE}
                ipProfile={ipProfile}
                imageUrls={imageUrls}
                fontFamily={DEFAULT_TWO_PANEL_TEMPLATE.tokens.titleFont}
                onError={(message) => pushToast('error', message)}
              />
              <PanelCandidates page={selectedPage} selectedPanelId={selectedPanelId} onSelectPanel={selectPanel} />
            </div>
          ) : (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="这一页还没有内容"
              description="先从剧本生成页面规划，或者手动补一页。"
            />
          )}
        </div>

        <div className="shrink-0 border-t border-line bg-panel/60 lg:min-h-0 lg:w-[390px] lg:overflow-hidden lg:border-t-0 lg:border-l">
          <InspectorPanel
            post={post}
            activeTab={activeTab}
            selectedPageId={selectedPage?.id ?? null}
            selectedPanelId={selectedPanelId}
            qa={qa}
            qaRunning={qaRunning}
            onTabChange={setActiveTab}
            onUpdateScript={updateScript}
            onUpdatePagePlan={updatePagePlan}
            onUpdatePanelSpec={updatePanelSpec}
            onUpdateTextBlock={updateTextBlock}
            onRunQA={() => void handleRunQA()}
            onChangeQA={(next) => void handleChangeQA(next)}
          />
        </div>
      </div>

      <ExportDialog
        open={exportOpen}
        post={post}
        qa={qa}
        template={DEFAULT_TWO_PANEL_TEMPLATE}
        imageUrls={imageUrls}
        onClose={() => setExportOpen(false)}
        onExported={(packageId) => {
          setExportOpen(false)
          pushToast('success', `导出包已生成：${packageId}`)
          void loadPost(post.id).catch(() => {})
        }}
      />

      {run && definition ? (
        <RunTimeline
          definition={definition}
          run={run}
          selectedNodeId={selectedNodeId}
          onSelectNode={selectNode}
          onRetry={(nodeId) => void handleRetry(nodeId)}
          disabled={running}
        />
      ) : (
        <div className="shrink-0 border-t border-line bg-panel/70 px-4 py-3 text-[11px] text-ink-3">
          运行记录尚未载入，等待 WorkflowRun 和 WorkflowDefinition。
        </div>
      )}
    </div>
  )
}
