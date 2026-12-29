import '@xyflow/react/style.css'
import { Eye, History, Link2, Play, Plus, RefreshCw, RotateCcw, Square } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SettingsButton } from '@/app/layout/SettingsButton'
import { Badge, Button, Input, PageHeader, Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import { resolveLinkProjectTarget } from '@/lib/link/project-key'
import { platformLabel } from '@/lib/link/types'
import { parseLinkInput } from '@/lib/link/url'
import { HistoryMenu } from './components/HistoryMenu'
import { ResultPreviewModal } from './components/ResultPreviewModal'
import { currentLinkDraftId, useLinkWorkflow } from './useLinkWorkflow'
import { LinkInspector } from './workflow/LinkInspector'
import { LinkWorkflowCanvas } from './workflow/LinkWorkflowCanvas'
import {
  canConfirmSampleFromNode,
  canContinueGeneration,
  canRegenerateSelection,
  deriveLinkNodes,
  errorNodeId,
  isRoleReplaceMode,
  nextAutoLinkStep,
  previewDisabledFor,
} from './workflow/model'
import './workflow/workflow.css'

export function LinksPage() {
  const draft = useLinkWorkflow((state) => state.draft)
  const run = useLinkWorkflow((state) => state.run)
  const selected = useLinkWorkflow((state) => state.selected)
  const runningZh = useLinkWorkflow((state) => state.runningZh)
  const autoRunning = useLinkWorkflow((state) => state.autoRunning)
  const pipelineRunning = useLinkWorkflow((state) => state.pipelineRunning)
  const batchRunning = useLinkWorkflow((state) => state.batchRunning)
  const restoring = useLinkWorkflow((state) => state.restoring)
  const pipelineBusy = runningZh || autoRunning || pipelineRunning || restoring
  const replaceRunning = run.replace?.status === 'running'
  const imageBusy = draft.imagePlan.some((plan) => plan.status === 'generating')
  const running = pipelineBusy || batchRunning || imageBusy || replaceRunning
  const statusMessage = useLinkWorkflow((state) => state.statusMessage)
  const error = useLinkWorkflow((state) => state.error)
  const history = useLinkWorkflow((state) => state.history)
  const health = useLinkWorkflow((state) => state.health)
  const images = useLinkWorkflow((state) => state.images)
  const generated = useLinkWorkflow((state) => state.generated)
  const setUrl = useLinkWorkflow((state) => state.setUrl)
  const select = useLinkWorkflow((state) => state.select)
  const start = useLinkWorkflow((state) => state.start)
  const restart = useLinkWorkflow((state) => state.restart)
  const continueRun = useLinkWorkflow((state) => state.continueRun)
  const stop = useLinkWorkflow((state) => state.stop)
  const stopImage = useLinkWorkflow((state) => state.stopImage)
  const retry = useLinkWorkflow((state) => state.retry)
  const regenerateImage = useLinkWorkflow((state) => state.regenerateImage)
  const generateSample = useLinkWorkflow((state) => state.generateSample)
  const regenerateSelected = useLinkWorkflow((state) => state.regenerateSelected)
  const confirmAnalysis = useLinkWorkflow((state) => state.confirmAnalysis)
  const runCover = useLinkWorkflow((state) => state.runCover)
  const selectCoverTitle = useLinkWorkflow((state) => state.selectCoverTitle)
  const updateCoverLine = useLinkWorkflow((state) => state.updateCoverLine)
  const addCoverLine = useLinkWorkflow((state) => state.addCoverLine)
  const removeCoverLine = useLinkWorkflow((state) => state.removeCoverLine)
  const resetCoverLinesFromSource = useLinkWorkflow((state) => state.resetCoverLinesFromSource)
  const restoreOriginalCover = useLinkWorkflow((state) => state.restoreOriginalCover)
  const setCoverIncludeIssue = useLinkWorkflow((state) => state.setCoverIncludeIssue)
  const applyCoverMode = useLinkWorkflow((state) => state.applyCoverMode)
  const rebuildCardPlans = useLinkWorkflow((state) => state.rebuildCardPlans)
  const setCoverLayout = useLinkWorkflow((state) => state.setCoverLayout)
  const setContentLayout = useLinkWorkflow((state) => state.setContentLayout)
  const setCardDeliverySelected = useLinkWorkflow((state) => state.setCardDeliverySelected)
  const setAllCardDeliverySelected = useLinkWorkflow((state) => state.setAllCardDeliverySelected)
  const rerollCoverCast = useLinkWorkflow((state) => state.rerollCoverCast)
  const confirmCover = useLinkWorkflow((state) => state.confirmCover)
  const confirmSample = useLinkWorkflow((state) => state.confirmSample)
  const updateGenerationConfig = useLinkWorkflow((state) => state.updateGenerationConfig)
  const updateRoleReplaceConfig = useLinkWorkflow((state) => state.updateRoleReplaceConfig)
  const runRoleReplace = useLinkWorkflow((state) => state.runRoleReplace)
  const updateDeliveryConfig = useLinkWorkflow((state) => state.updateDeliveryConfig)
  const previewOpen = useLinkWorkflow((state) => state.previewOpen)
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
  const [restartArmed, setRestartArmed] = useState(false)
  const [newArmed, setNewArmed] = useState(false)
  const restartTimer = useRef<number | null>(null)
  const newTimer = useRef<number | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedProject = searchParams.get('project')
  const bootstrapped = useRef(false)
  const nodes = useMemo(() => deriveLinkNodes({ draft, run }), [draft, run])
  const previewDisabled = previewDisabledFor(draft)
  const sampleConfirmable = canConfirmSampleFromNode(draft)
  const nextStep = useMemo(() => nextAutoLinkStep(draft), [draft])
  const parsedInput = useMemo(() => parseLinkInput(draft.url), [draft.url])
  const target = useMemo(
    () => (parsedInput.url ? resolveLinkProjectTarget({ draft, url: parsedInput.url, history }) : null),
    [draft, history, parsedInput.url],
  )
  const resumable = Boolean(draft.source && target?.id === draft.id)
  const canContinue = resumable && canContinueGeneration(draft)
  const canRegenerate = resumable && canRegenerateSelection(draft)
  const nextIsPreview = nextStep.kind === 'action' && nextStep.action === 'preview'
  const continueTitle = !canContinue
    ? nextStep.kind === 'wait'
      ? nextStep.message
      : '没有待继续的步骤'
    : nextIsPreview
      ? '全部已选图片已生成，打开结果预览'
      : '从当前进度继续执行剩余步骤（分析、封面、样图、批量生成等），已完成的部分不重做'
  const regenerateTitle = canRegenerate
    ? '重做当前勾选且已完成/失败的内容卡片，不改封面和待生成卡片'
    : '需要先确认文案、封面和样图，并已有已完成或失败的已选内容卡片'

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

  useEffect(
    () => () => {
      if (restartTimer.current !== null) window.clearTimeout(restartTimer.current)
      if (newTimer.current !== null) window.clearTimeout(newTimer.current)
    },
    [],
  )

  useEffect(() => {
    void draft.id
    void draft.url
    if (restartTimer.current !== null) {
      window.clearTimeout(restartTimer.current)
      restartTimer.current = null
    }
    setRestartArmed(false)
    if (newTimer.current !== null) {
      window.clearTimeout(newTimer.current)
      newTimer.current = null
    }
    setNewArmed(false)
  }, [draft.id, draft.url])

  const armRestart = () => {
    if (restartTimer.current !== null) window.clearTimeout(restartTimer.current)
    if (restartArmed) {
      restartTimer.current = null
      setRestartArmed(false)
      void restart()
      return
    }
    setRestartArmed(true)
    restartTimer.current = window.setTimeout(() => {
      restartTimer.current = null
      setRestartArmed(false)
    }, 3000)
  }

  const armNew = () => {
    if (running) return
    if (newTimer.current !== null) window.clearTimeout(newTimer.current)
    if (newArmed) {
      newTimer.current = null
      setNewArmed(false)
      newDraft()
      return
    }
    setNewArmed(true)
    newTimer.current = window.setTimeout(() => {
      newTimer.current = null
      setNewArmed(false)
    }, 3000)
  }

  const submitUrl = () => {
    if (running || !draft.url) return
    if (!resumable) void start(parsedInput.url || draft.url)
    else void continueRun()
  }

  const errorTarget = parsedInput.error
    ? 'link'
    : (errorNodeId(nodes) ?? (nextStep.kind !== 'done' ? nextStep.node : null))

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
            {draft.analysis || isRoleReplaceMode(draft) ? (
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                disabled={previewDisabled || running}
                title={running ? '当前任务运行中，先停止或等待完成' : undefined}
                onClick={() => void openPreview()}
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
              className={cn('h-7 w-7 px-0', newArmed && 'text-danger hover:bg-danger-soft')}
              aria-label={newArmed ? '确认新建' : '新建'}
              title={newArmed ? '再点一次确认新建，当前未保存的界面状态会被清空' : '新建（需要二次确认）'}
              disabled={running}
              onClick={armNew}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <SettingsButton size="sm" className="h-7 w-7" />
          </>
        }
      >
        <div className="flex min-w-0 items-center gap-1.5 rounded-lg border border-line bg-bg/60 py-1 pl-2 pr-1 transition-colors focus-within:border-accent/50 focus-within:ring-2 focus-within:ring-accent/10">
          <Input
            value={draft.url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              submitUrl()
            }}
            placeholder="粘贴小红书 / 抖音链接或分享文案"
            disabled={running}
            className="h-7 min-w-[140px] flex-1 border-0 bg-transparent px-0 text-[12px] shadow-none focus:border-transparent focus:ring-0"
            aria-label="链接"
          />
          {draft.platform ? (
            <Badge tone={draft.platform === 'douyin' ? 'info' : 'accent'}>{platformLabel(draft.platform)}</Badge>
          ) : null}
          <span className="h-4 w-px shrink-0 bg-line" aria-hidden="true" />
          {resumable ? (
            <>
              <Button
                size="sm"
                variant={canContinue ? 'primary' : 'secondary'}
                leftIcon={<Play className="h-3.5 w-3.5" />}
                disabled={running || !draft.url || !canContinue}
                title={continueTitle}
                onClick={() => void continueRun()}
                className="h-7 px-2.5"
              >
                {nextIsPreview ? '打开预览' : '继续生成'}
              </Button>
              <Button
                size="sm"
                variant={!canContinue && canRegenerate ? 'primary' : 'secondary'}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                disabled={running || !draft.url || !canRegenerate}
                title={regenerateTitle}
                onClick={() => void regenerateSelected()}
                className="h-7 px-2.5"
              >
                重新生成
              </Button>
              <Button
                size="sm"
                variant={restartArmed ? 'danger' : 'secondary'}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                disabled={running || !draft.url}
                title={
                  restartArmed
                    ? '再点一次确认清空当前结果并从头抓取'
                    : '清空当前解析、封面、样图和生成结果，从当前链接重新抓取并自动推进'
                }
                onClick={armRestart}
                className="h-7 px-2.5"
              >
                {restartArmed ? '确认重新开始' : '重新开始'}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="primary"
              leftIcon={<Play className="h-3.5 w-3.5" />}
              loading={running}
              disabled={running || !draft.url}
              onClick={() => void start(parsedInput.url || draft.url)}
              className="h-7 px-2.5"
            >
              {running ? '运行中' : '一键运行'}
            </Button>
          )}
          {running ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 px-0 text-danger hover:bg-danger-soft"
              aria-label="停止全部"
              title="停止全部进行中的任务"
              onClick={() => stop()}
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </PageHeader>

      {statusMessage || error || (health && !health.ego) ? (
        <div className="shrink-0 space-y-1 border-b border-line bg-panel/60 px-4 py-1.5">
          {statusMessage ? (
            <p className="flex items-center gap-1.5 text-[10px] text-ink-3">
              {running ? <Spinner className="h-3 w-3" /> : null}
              {statusMessage}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[10px] text-danger"
            >
              <span className="flex-1">{error}</span>
              {errorTarget ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-5 shrink-0 px-1.5 text-[9px] text-danger hover:bg-danger/10"
                  disabled={running}
                  onClick={() => select(errorTarget)}
                >
                  去处理
                </Button>
              ) : null}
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
          <LinkWorkflowCanvas
            nodes={nodes}
            selectedId={selected}
            onSelect={select}
            sampleConfirmable={sampleConfirmable}
            busy={running}
            onConfirmSample={() => {
              confirmSample()
              if (!useLinkWorkflow.getState().error) void continueRun()
            }}
          />
        </div>

        <aside className="min-h-0 w-[390px] shrink-0 overflow-y-auto border-l border-line bg-panel/60">
          <LinkInspector
            draft={draft}
            run={run}
            nodes={nodes}
            nodeId={selected}
            runningZh={runningZh}
            busy={running}
            pipelineBusy={pipelineBusy}
            error={error}
            health={health}
            historyCount={history.length}
            generationConfig={draft.generationConfig}
            onSetUrl={setUrl}
            onStart={() => void start()}
            onRestart={() => void restart()}
            onUrlEnter={submitUrl}
            onStop={() => stop()}
            onStopImage={(index) => stopImage(index)}
            onRetry={retry}
            onRetryImage={(index) => void regenerateImage(index)}
            onConfirm={() => void confirmAnalysis()}
            onRunCover={() => void runCover()}
            onSelectCoverTitle={(index) => selectCoverTitle(index)}
            onUpdateCoverLine={(index, text) => updateCoverLine(index, text)}
            onAddCoverLine={(role) => addCoverLine(role)}
            onRemoveCoverLine={(index) => removeCoverLine(index)}
            onSetCoverIncludeIssue={(enabled) => setCoverIncludeIssue(enabled)}
            onResetCoverLines={() => resetCoverLinesFromSource()}
            onRestoreOriginalCover={() => restoreOriginalCover()}
            onApplyCoverMode={(mode) => void applyCoverMode(mode)}
            onSetCoverLayout={(layout) => setCoverLayout(layout)}
            onSetContentLayout={(layout) => setContentLayout(layout)}
            onRebuildCardPlans={() => void rebuildCardPlans()}
            onSetDeliverySelected={(index, selected) => setCardDeliverySelected(index, selected)}
            onSetAllDeliverySelected={(selected) => setAllCardDeliverySelected(selected)}
            onRerollCoverCast={() => rerollCoverCast()}
            onConfirmCover={() => confirmCover()}
            onGenerateSample={() => void generateSample()}
            onConfirmSample={() => confirmSample()}
            onContinueGeneration={() => void continueRun()}
            onRegenerateSelected={() => void regenerateSelected()}
            onUpdateConfig={updateGenerationConfig}
            onUpdateRoleReplace={(patch) => void updateRoleReplaceConfig(patch)}
            onRunRoleReplace={() => void runRoleReplace()}
            onUpdateDeliveryConfig={(patch) => updateDeliveryConfig(patch)}
            onPreview={() => void openPreview()}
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
        onUpdateDeliveryConfig={(patch) => updateDeliveryConfig(patch)}
        onClose={closePreview}
      />

      <HistoryMenu
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        history={history}
        currentId={draft.id}
        busy={running}
        onSelect={(id) => {
          setHistoryOpen(false)
          if (id === draft.id) return
          void loadProject(id)
        }}
        onDelete={(id) => void deleteProject(id)}
        onDeleteMany={(ids) => void deleteProjects(ids)}
        onRename={(id, name) => void renameProject(id, name)}
      />
    </div>
  )
}
