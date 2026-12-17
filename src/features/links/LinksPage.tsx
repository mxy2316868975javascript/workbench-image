import '@xyflow/react/style.css'
import { Eye, History, Link2, Play, Plus, SkipForward, Square } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, Input, PageHeader, Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import { platformLabel } from '@/lib/link/types'
import { HistoryMenu } from './components/HistoryMenu'
import { ResultPreviewModal } from './components/ResultPreviewModal'
import { currentLinkDraftId, useLinkWorkflow } from './useLinkWorkflow'
import { LinkInspector } from './workflow/LinkInspector'
import { LinkWorkflowCanvas } from './workflow/LinkWorkflowCanvas'
import { deriveLinkNodes, nextLinkStep, previewDisabledFor } from './workflow/model'
import './workflow/workflow.css'

export function LinksPage() {
  const draft = useLinkWorkflow((state) => state.draft)
  const run = useLinkWorkflow((state) => state.run)
  const selected = useLinkWorkflow((state) => state.selected)
  const runningZh = useLinkWorkflow((state) => state.runningZh)
  const runningEn = useLinkWorkflow((state) => state.runningEn)
  const pipelineRunning = useLinkWorkflow((state) => state.pipelineRunning)
  const restoring = useLinkWorkflow((state) => state.restoring)
  const pipelineBusy = runningZh || runningEn || pipelineRunning || restoring
  const imageBusy =
    draft.imagePlan.some((plan) => plan.status === 'generating') ||
    draft.enImagePlan.some((plan) => plan.status === 'generating')
  const running = pipelineBusy || imageBusy
  const statusMessage = useLinkWorkflow((state) => state.statusMessage)
  const enStatusMessage = useLinkWorkflow((state) => state.enStatusMessage)
  const error = useLinkWorkflow((state) => state.error)
  const enError = useLinkWorkflow((state) => state.enError)
  const history = useLinkWorkflow((state) => state.history)
  const health = useLinkWorkflow((state) => state.health)
  const images = useLinkWorkflow((state) => state.images)
  const generated = useLinkWorkflow((state) => state.generated)
  const generatedEn = useLinkWorkflow((state) => state.generatedEn)
  const setUrl = useLinkWorkflow((state) => state.setUrl)
  const select = useLinkWorkflow((state) => state.select)
  const start = useLinkWorkflow((state) => state.start)
  const continueRun = useLinkWorkflow((state) => state.continueRun)
  const stop = useLinkWorkflow((state) => state.stop)
  const stopImage = useLinkWorkflow((state) => state.stopImage)
  const retry = useLinkWorkflow((state) => state.retry)
  const regenerateImage = useLinkWorkflow((state) => state.regenerateImage)
  const generateSample = useLinkWorkflow((state) => state.generateSample)
  const runBatch = useLinkWorkflow((state) => state.runBatch)
  const confirmAnalysis = useLinkWorkflow((state) => state.confirmAnalysis)
  const runCover = useLinkWorkflow((state) => state.runCover)
  const selectCoverTitle = useLinkWorkflow((state) => state.selectCoverTitle)
  const updateCoverLine = useLinkWorkflow((state) => state.updateCoverLine)
  const addCoverLine = useLinkWorkflow((state) => state.addCoverLine)
  const removeCoverLine = useLinkWorkflow((state) => state.removeCoverLine)
  const resetCoverLinesFromSource = useLinkWorkflow((state) => state.resetCoverLinesFromSource)
  const restoreOriginalCover = useLinkWorkflow((state) => state.restoreOriginalCover)
  const applyCoverMode = useLinkWorkflow((state) => state.applyCoverMode)
  const confirmCover = useLinkWorkflow((state) => state.confirmCover)
  const confirmSample = useLinkWorkflow((state) => state.confirmSample)
  const updateGenerationConfig = useLinkWorkflow((state) => state.updateGenerationConfig)
  const previewOpen = useLinkWorkflow((state) => state.previewOpen)
  const previewLanguage = useLinkWorkflow((state) => state.previewLanguage)
  const openPreview = useLinkWorkflow((state) => state.openPreview)
  const closePreview = useLinkWorkflow((state) => state.closePreview)
  const dedupeProjects = useLinkWorkflow((state) => state.dedupeProjects)
  const renameProject = useLinkWorkflow((state) => state.renameProject)
  const loadProject = useLinkWorkflow((state) => state.loadProject)
  const deleteProject = useLinkWorkflow((state) => state.deleteProject)
  const deleteProjects = useLinkWorkflow((state) => state.deleteProjects)
  const newDraft = useLinkWorkflow((state) => state.newDraft)
  const checkHealth = useLinkWorkflow((state) => state.checkHealth)
  const saveCurrent = useLinkWorkflow((state) => state.saveCurrent)

  const [historyOpen, setHistoryOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedProject = searchParams.get('project')
  const bootstrapped = useRef(false)
  const nodes = useMemo(() => deriveLinkNodes({ draft, run }), [draft, run])
  const targetLanguage =
    selected === 'translate' || selected === 'en-sample' || selected === 'en-batch' || selected === 'en-preview'
      ? 'en'
      : 'zh'
  const previewDisabled = previewDisabledFor(draft, targetLanguage)
  const nextStep = useMemo(() => nextLinkStep(draft), [draft])
  const nextStepLabel =
    nextStep.kind === 'action'
      ? {
          vision: '解析图片',
          analyze: '内容拆解',
          cover: '生成封面标题',
          sample: '生成样图',
          batch: '批量生成',
        }[nextStep.action]
      : nextStep.kind === 'wait'
        ? nextStep.message
        : '所有步骤已完成'

  useEffect(() => {
    if (bootstrapped.current) return
    bootstrapped.current = true
    void (async () => {
      await dedupeProjects()
      await checkHealth()
      if (requestedProject) {
        await loadProject(requestedProject)
        setSearchParams({}, { replace: true })
        return
      }
      const stored = currentLinkDraftId()
      const state = useLinkWorkflow.getState()
      if (stored && !state.draft.url && !state.draft.source) {
        await loadProject(stored)
      }
    })()
  }, [dedupeProjects, checkHealth, loadProject, requestedProject, setSearchParams])

  useEffect(() => {
    const onPageHide = () => {
      void saveCurrent()
    }
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [saveCurrent])

  const healthLabel = health === null ? '检查环境…' : health.ego ? 'ego-browser 可用' : 'ego-browser 未安装'

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        inline
        className="py-2"
        icon={<Link2 className="h-4 w-4" />}
        title="链接拆解"
        badges={
          <span className="inline-flex items-center gap-1 text-[10px] text-ink-3" title={healthLabel}>
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                health === null ? 'bg-ink-3' : health.ego ? 'bg-success' : 'bg-warn',
              )}
            />
            ego
          </span>
        }
        actions={
          <>
            {draft.analysis ? (
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                disabled={previewDisabled}
                onClick={() => void openPreview(targetLanguage)}
              >
                预览
              </Button>
            ) : null}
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
              onClick={newDraft}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </>
        }
      >
        <div className="flex min-w-0 items-center gap-1.5 rounded-lg border border-line bg-bg/60 py-1 pl-2 pr-1 transition-colors focus-within:border-accent/50 focus-within:ring-2 focus-within:ring-accent/10">
          <Input
            value={draft.url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !running && draft.url) void start()
            }}
            placeholder="粘贴小红书 / 抖音链接或分享文案"
            className="h-7 min-w-[140px] flex-1 border-0 bg-transparent px-0 text-[12px] shadow-none focus:border-transparent focus:ring-0"
            aria-label="链接"
          />
          {draft.platform ? (
            <Badge tone={draft.platform === 'douyin' ? 'info' : 'accent'}>{platformLabel(draft.platform)}</Badge>
          ) : null}
          <span className="h-4 w-px shrink-0 bg-line" aria-hidden="true" />
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Play className="h-3.5 w-3.5" />}
            loading={running}
            disabled={running || !draft.url}
            onClick={() => void start()}
            className="h-7 px-2.5"
          >
            开始
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 px-0"
            aria-label={`继续：${nextStepLabel}`}
            title={`继续：${nextStepLabel}`}
            disabled={running || !draft.url}
            onClick={() => void continueRun()}
          >
            <SkipForward className="h-3.5 w-3.5" />
          </Button>
          {running ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 px-0 text-danger hover:bg-danger-soft"
              aria-label="停止"
              title="停止"
              onClick={() => stop()}
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </PageHeader>

      {statusMessage || enStatusMessage || error || enError || (health && !health.ego) ? (
        <div className="shrink-0 space-y-1 border-b border-line bg-panel/60 px-4 py-1.5">
          {statusMessage ? (
            <p className="flex items-center gap-1.5 text-[10px] text-ink-3">
              <Badge tone="accent">中</Badge>
              {runningZh ? <Spinner className="h-3 w-3" /> : null}
              {statusMessage}
            </p>
          ) : null}
          {enStatusMessage ? (
            <p className="flex items-center gap-1.5 text-[10px] text-ink-3">
              <Badge tone="info">英</Badge>
              {runningEn ? <Spinner className="h-3 w-3" /> : null}
              {enStatusMessage}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[10px] text-danger"
            >
              <span className="flex-1">{error}</span>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 shrink-0 px-1.5 text-[9px] text-danger hover:bg-danger/10"
                disabled={running}
                onClick={() => {
                  if (nextStep.kind !== 'done') select(nextStep.node)
                }}
              >
                去处理
              </Button>
            </p>
          ) : null}
          {enError ? (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[10px] text-danger"
            >
              <span className="flex-1">{enError}</span>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 shrink-0 px-1.5 text-[9px] text-danger hover:bg-danger/10"
                disabled={runningEn}
                onClick={() => select('translate')}
              >
                去处理
              </Button>
            </p>
          ) : null}
          {health && !health.ego ? (
            <p className="text-[10px] text-warn">
              未检测到 ego-browser。先在终端运行 <code className="font-mono">ego-browser skill</code>{' '}
              检查安装，再开始抓取。
            </p>
          ) : null}
        </div>
      ) : null}

      <div data-app-scroll className="flex min-h-0 flex-1 flex-row overflow-hidden">
        <div className="relative min-h-0 min-w-0 flex-1">
          <LinkWorkflowCanvas nodes={nodes} selectedId={selected} onSelect={select} />
        </div>

        <aside className="min-h-0 w-[390px] shrink-0 overflow-y-auto border-l border-line bg-panel/60">
          <LinkInspector
            draft={draft}
            run={run}
            nodes={nodes}
            nodeId={selected}
            runningZh={runningZh}
            runningEn={runningEn}
            busy={running}
            pipelineBusy={pipelineBusy}
            error={error}
            enError={enError}
            health={health}
            historyCount={history.length}
            generationConfig={draft.generationConfig}
            onSetUrl={setUrl}
            onStart={() => void start()}
            onStop={(language) => stop(language)}
            onStopImage={(index, language) => stopImage(index, language)}
            onRetry={retry}
            onRetryImage={(index, language) => void regenerateImage(index, language)}
            onConfirm={() => void confirmAnalysis()}
            onRunCover={() => void runCover()}
            onSelectCoverTitle={(index) => selectCoverTitle(index)}
            onUpdateCoverLine={(index, text) => updateCoverLine(index, text)}
            onAddCoverLine={(role) => addCoverLine(role)}
            onRemoveCoverLine={(index) => removeCoverLine(index)}
            onResetCoverLines={() => resetCoverLinesFromSource()}
            onRestoreOriginalCover={() => restoreOriginalCover()}
            onApplyCoverMode={(mode) => void applyCoverMode(mode)}
            onConfirmCover={() => confirmCover()}
            onGenerateSample={(language) => void generateSample(language)}
            onConfirmSample={(language) => confirmSample(language)}
            onRunBatch={(language) => void runBatch(language)}
            onUpdateConfig={updateGenerationConfig}
            onPreview={(language) => void openPreview(language)}
            onNew={newDraft}
          />
        </aside>
      </div>

      <footer className="shrink-0 border-t border-line bg-panel/80 px-4 py-1.5 text-[9px] text-ink-3">
        仅用于本人内容分析；请遵守平台规则，不要高频抓取或二次分发用户信息。
      </footer>

      <ResultPreviewModal
        open={previewOpen}
        draft={draft}
        images={images}
        generated={generated}
        generatedEn={generatedEn}
        language={previewLanguage}
        onClose={closePreview}
      />

      <HistoryMenu
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        history={history}
        currentId={draft.id}
        onSelect={(id) => {
          setHistoryOpen(false)
          void loadProject(id)
        }}
        onDelete={(id) => void deleteProject(id)}
        onDeleteMany={(ids) => void deleteProjects(ids)}
        onRename={(id, name) => void renameProject(id, name)}
      />
    </div>
  )
}
