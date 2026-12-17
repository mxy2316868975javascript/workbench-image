import '@xyflow/react/style.css'
import { Eye, History, Play, Plus, SkipForward, Square, Target } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, PageHeader } from '@/components/ui'
import { copyText } from '@/lib/clipboard'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { GrowthHistoryMenu } from './components/HistoryMenu'
import { GrowthPreviewModal } from './components/ResultPreviewModal'
import { downloadBlob, exportGrowthPackage } from './exportPackage'
import { currentGrowthDraftId, useGrowthWorkflow } from './useGrowthWorkflow'
import { GrowthInspector } from './workflow/GrowthInspector'
import { GrowthWorkflowCanvas } from './workflow/GrowthWorkflowCanvas'
import { deriveGrowthNodes, nextGrowthStep } from './workflow/model'
import './workflow/workflow.css'

export function GrowthPage() {
  const draft = useGrowthWorkflow((state) => state.draft)
  const run = useGrowthWorkflow((state) => state.run)
  const selected = useGrowthWorkflow((state) => state.selected)
  const restoring = useGrowthWorkflow((state) => state.restoring)
  const statusMessage = useGrowthWorkflow((state) => state.statusMessage)
  const error = useGrowthWorkflow((state) => state.error)
  const history = useGrowthWorkflow((state) => state.history)
  const logoUrl = useGrowthWorkflow((state) => state.logoUrl)
  const postImages = useGrowthWorkflow((state) => state.postImages)
  const imagePartials = useGrowthWorkflow((state) => state.imagePartials)
  const previewOpen = useGrowthWorkflow((state) => state.previewOpen)

  const select = useGrowthWorkflow((state) => state.select)
  const setLanguage = useGrowthWorkflow((state) => state.setLanguage)
  const setNicheInput = useGrowthWorkflow((state) => state.setNicheInput)
  const generateNiche = useGrowthWorkflow((state) => state.generateNiche)
  const confirmNiche = useGrowthWorkflow((state) => state.confirmNiche)
  const updateAccountField = useGrowthWorkflow((state) => state.updateAccountField)
  const generateAccount = useGrowthWorkflow((state) => state.generateAccount)
  const generateLogo = useGrowthWorkflow((state) => state.generateLogo)
  const confirmAccount = useGrowthWorkflow((state) => state.confirmAccount)
  const addReference = useGrowthWorkflow((state) => state.addReference)
  const removeReference = useGrowthWorkflow((state) => state.removeReference)
  const runResearch = useGrowthWorkflow((state) => state.runResearch)
  const confirmResearch = useGrowthWorkflow((state) => state.confirmResearch)
  const setPostCount = useGrowthWorkflow((state) => state.setPostCount)
  const generatePosts = useGrowthWorkflow((state) => state.generatePosts)
  const updatePost = useGrowthWorkflow((state) => state.updatePost)
  const removePost = useGrowthWorkflow((state) => state.removePost)
  const confirmContent = useGrowthWorkflow((state) => state.confirmContent)
  const generatePostImage = useGrowthWorkflow((state) => state.generatePostImage)
  const generateAllImages = useGrowthWorkflow((state) => state.generateAllImages)
  const setStartDate = useGrowthWorkflow((state) => state.setStartDate)
  const buildSchedule = useGrowthWorkflow((state) => state.buildSchedule)
  const updateScheduleItem = useGrowthWorkflow((state) => state.updateScheduleItem)
  const generateMaintenance = useGrowthWorkflow((state) => state.generateMaintenance)
  const generateMonetization = useGrowthWorkflow((state) => state.generateMonetization)
  const selectMonetizationKind = useGrowthWorkflow((state) => state.selectMonetizationKind)
  const continueRun = useGrowthWorkflow((state) => state.continueRun)
  const stop = useGrowthWorkflow((state) => state.stop)
  const openPreview = useGrowthWorkflow((state) => state.openPreview)
  const closePreview = useGrowthWorkflow((state) => state.closePreview)
  const loadHistory = useGrowthWorkflow((state) => state.loadHistory)
  const loadProject = useGrowthWorkflow((state) => state.loadProject)
  const newDraft = useGrowthWorkflow((state) => state.newDraft)
  const deleteProject = useGrowthWorkflow((state) => state.deleteProject)
  const renameProject = useGrowthWorkflow((state) => state.renameProject)
  const saveCurrent = useGrowthWorkflow((state) => state.saveCurrent)

  const pushToast = useAppStore((state) => state.pushToast)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedProject = searchParams.get('project')
  const bootstrapped = useRef(false)

  const nodes = useMemo(() => deriveGrowthNodes({ draft, run }), [draft, run])
  const nextStep = useMemo(() => nextGrowthStep(draft), [draft])
  const busy =
    restoring ||
    Object.values(run).some((entry) => entry?.status === 'running') ||
    draft.logoStatus === 'generating' ||
    draft.posts.some((post) => post.imageStatus === 'generating')

  const nextStepLabel =
    nextStep.kind === 'action'
      ? {
          niche: '生成定位方案',
          account: '生成账号包装',
          research: '拆解并汇总对标',
          remix: '批量生成文案',
          engage: '生成维护方案',
          monetize: '生成变现方案',
        }[nextStep.action]
      : nextStep.kind === 'wait'
        ? nextStep.message
        : '所有步骤已完成'

  const textReady = isEndpointConfigured(ENDPOINTS.text)
  const imageReady = isEndpointConfigured(ENDPOINTS.image)

  useEffect(() => {
    if (bootstrapped.current) return
    bootstrapped.current = true
    void (async () => {
      await loadHistory()
      if (requestedProject) {
        await loadProject(requestedProject)
        setSearchParams({}, { replace: true })
        return
      }
      const stored = currentGrowthDraftId()
      const state = useGrowthWorkflow.getState()
      if (stored && !state.draft.nicheInput.trim() && !state.draft.posts.length) {
        await loadProject(stored)
      }
    })()
  }, [loadHistory, loadProject, requestedProject, setSearchParams])

  useEffect(() => {
    const onPageHide = () => {
      void saveCurrent()
    }
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [saveCurrent])

  const handleExport = async () => {
    try {
      const result = await exportGrowthPackage(draft)
      downloadBlob(result.blob, result.filename)
      pushToast('success', result.missing > 0 ? `已导出内容包，${result.missing} 张配图缺失` : '已导出内容包')
    } catch (exportError) {
      pushToast('error', `导出失败：${messageOf(exportError)}`)
    }
  }

  const handleCopy = async (text: string) => {
    const ok = await copyText(text)
    pushToast(ok ? 'success' : 'error', ok ? '已复制文案' : '复制失败，请手动复制')
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        inline
        className="py-2"
        icon={<Target className="h-4 w-4" />}
        title="内容增长"
        badges={
          <span className="flex items-center gap-2 text-[10px] text-ink-3">
            <span className="inline-flex items-center gap-1" title={textReady ? '文本模型已配置' : '未配置文本模型'}>
              <span className={`h-1.5 w-1.5 rounded-full ${textReady ? 'bg-success' : 'bg-warn'}`} />
              文本
            </span>
            <span className="inline-flex items-center gap-1" title={imageReady ? '图片模型已配置' : '未配置图片模型'}>
              <span className={`h-1.5 w-1.5 rounded-full ${imageReady ? 'bg-success' : 'bg-warn'}`} />
              图片
            </span>
          </span>
        }
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              disabled={draft.posts.length === 0}
              onClick={openPreview}
            >
              预览
            </Button>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<History className="h-3.5 w-3.5" />}
              onClick={() => setHistoryOpen(true)}
            >
              历史{history.length > 0 ? ` ${history.length}` : ''}
            </Button>
            <span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 px-0"
              aria-label="新建"
              title="新建"
              onClick={() => void newDraft()}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </>
        }
      >
        <div className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-bg/60 px-2 py-1">
          <Badge tone={draft.language === 'zh' ? 'info' : 'accent'}>
            {draft.language === 'zh' ? '中文' : 'English'}
          </Badge>
          <span className="min-w-0 flex-1 truncate text-[11px] text-ink-3">{statusMessage || nextStepLabel}</span>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Play className="h-3.5 w-3.5" />}
            loading={busy && Object.values(run).some((entry) => entry?.status === 'running')}
            disabled={busy}
            onClick={() => void continueRun()}
            className="h-7 px-2.5"
          >
            继续
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 px-0"
            aria-label={`下一步：${nextStepLabel}`}
            title={`下一步：${nextStepLabel}`}
            disabled={busy}
            onClick={() => {
              if (nextStep.kind === 'action') select(nextStep.node)
              else if (nextStep.kind === 'wait') {
                select(nextStep.node)
                void continueRun()
              }
            }}
          >
            <SkipForward className="h-3.5 w-3.5" />
          </Button>
          {busy ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 px-0 text-danger hover:bg-danger-soft"
              aria-label="停止"
              title="停止"
              onClick={stop}
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </PageHeader>

      {error ? (
        <div className="shrink-0 border-b border-line bg-panel/60 px-4 py-1.5">
          <p
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[10px] text-danger"
          >
            <span className="flex-1">{error}</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-5 shrink-0 px-1.5 text-[9px] text-danger hover:bg-danger/10"
              onClick={() => {
                const step = nextGrowthStep(useGrowthWorkflow.getState().draft)
                if (step.kind !== 'done') select(step.node)
              }}
            >
              去处理
            </Button>
          </p>
        </div>
      ) : null}

      <div data-app-scroll className="flex min-h-0 flex-1 flex-row overflow-hidden">
        <div className="relative min-h-0 min-w-0 flex-1">
          <GrowthWorkflowCanvas nodes={nodes} selectedId={selected} onSelect={select} />
        </div>
        <aside className="min-h-0 w-[390px] shrink-0 overflow-y-auto border-l border-line bg-panel/60">
          <GrowthInspector
            draft={draft}
            run={run}
            nodes={nodes}
            nodeId={selected}
            busy={busy}
            error={error}
            logoUrl={logoUrl}
            postImages={postImages}
            imagePartials={imagePartials}
            onSetLanguage={setLanguage}
            onSetNicheInput={setNicheInput}
            onGenerateNiche={() => void generateNiche()}
            onConfirmNiche={() => void confirmNiche()}
            onUpdateAccountField={updateAccountField}
            onGenerateAccount={() => void generateAccount()}
            onGenerateLogo={() => void generateLogo()}
            onConfirmAccount={() => void confirmAccount()}
            onAddReference={(input) => void addReference(input)}
            onRemoveReference={(id) => void removeReference(id)}
            onRunResearch={() => void runResearch()}
            onConfirmResearch={() => void confirmResearch()}
            onSetPostCount={setPostCount}
            onGeneratePosts={() => void generatePosts()}
            onUpdatePost={updatePost}
            onRemovePost={(id) => void removePost(id)}
            onConfirmContent={() => void confirmContent()}
            onGeneratePostImage={(postId) => void generatePostImage(postId)}
            onGenerateAllImages={() => void generateAllImages()}
            onStop={stop}
            onSetStartDate={setStartDate}
            onBuildSchedule={(perDay) => void buildSchedule(perDay)}
            onUpdateScheduleItem={updateScheduleItem}
            onGenerateMaintenance={() => void generateMaintenance()}
            onGenerateMonetization={() => void generateMonetization()}
            onSelectMonetizationKind={selectMonetizationKind}
            onPreview={openPreview}
            onExport={() => void handleExport()}
            onCopy={(text) => void handleCopy(text)}
          />
        </aside>
      </div>

      <footer className="shrink-0 border-t border-line bg-panel/80 px-4 py-1.5 text-[9px] text-ink-3">
        本地内容流水线：只做定位、文案、配图和排期导出，不抓取平台数据、不自动发布；请在 Instagram
        手动发布并遵守平台规则。
      </footer>

      <GrowthPreviewModal
        open={previewOpen}
        draft={draft}
        logoUrl={logoUrl}
        postImages={postImages}
        onClose={closePreview}
        onCopy={(text) => void handleCopy(text)}
      />

      <GrowthHistoryMenu
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        history={history}
        currentId={draft.id}
        onSelect={(id) => {
          setHistoryOpen(false)
          void loadProject(id)
        }}
        onDelete={(id) => void deleteProject(id)}
        onRename={(id, name) => void renameProject(id, name)}
      />
    </div>
  )
}
