import '@xyflow/react/style.css'
import { Eye, History, ImagePlus, Images, Link2, Play, Plus, ScanText, SkipForward, Square } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Badge, Button, Input, PageHeader, Spinner } from '@/components/ui'
import { platformLabel } from '@/lib/link/types'
import { HistoryMenu } from './components/HistoryMenu'
import { ResultPreviewModal } from './components/ResultPreviewModal'
import { currentLinkDraftId, useLinkWorkflow } from './useLinkWorkflow'
import { LinkInspector } from './workflow/LinkInspector'
import { LinkWorkflowCanvas } from './workflow/LinkWorkflowCanvas'
import {
  deriveLinkNodes,
  generationProgress,
  hasSampleImage,
  hasStaleAnalysis,
  isConfirmed,
  isSampleConfirmed,
} from './workflow/model'
import './workflow/workflow.css'

export function LinksPage() {
  const draft = useLinkWorkflow((state) => state.draft)
  const run = useLinkWorkflow((state) => state.run)
  const selected = useLinkWorkflow((state) => state.selected)
  const running = useLinkWorkflow((state) => state.running)
  const statusMessage = useLinkWorkflow((state) => state.statusMessage)
  const error = useLinkWorkflow((state) => state.error)
  const history = useLinkWorkflow((state) => state.history)
  const health = useLinkWorkflow((state) => state.health)
  const images = useLinkWorkflow((state) => state.images)
  const generated = useLinkWorkflow((state) => state.generated)
  const generatedPartial = useLinkWorkflow((state) => state.generatedPartial)
  const generationConfig = useLinkWorkflow((state) => state.generationConfig)
  const setUrl = useLinkWorkflow((state) => state.setUrl)
  const select = useLinkWorkflow((state) => state.select)
  const start = useLinkWorkflow((state) => state.start)
  const continueRun = useLinkWorkflow((state) => state.continueRun)
  const stop = useLinkWorkflow((state) => state.stop)
  const retry = useLinkWorkflow((state) => state.retry)
  const regenerateImage = useLinkWorkflow((state) => state.regenerateImage)
  const runVision = useLinkWorkflow((state) => state.runVision)
  const generateSample = useLinkWorkflow((state) => state.generateSample)
  const runBatch = useLinkWorkflow((state) => state.runBatch)
  const confirmAnalysis = useLinkWorkflow((state) => state.confirmAnalysis)
  const confirmSample = useLinkWorkflow((state) => state.confirmSample)
  const updateGenerationConfig = useLinkWorkflow((state) => state.updateGenerationConfig)
  const previewOpen = useLinkWorkflow((state) => state.previewOpen)
  const openPreview = useLinkWorkflow((state) => state.openPreview)
  const closePreview = useLinkWorkflow((state) => state.closePreview)
  const loadHistory = useLinkWorkflow((state) => state.loadHistory)
  const loadProject = useLinkWorkflow((state) => state.loadProject)
  const deleteProject = useLinkWorkflow((state) => state.deleteProject)
  const newDraft = useLinkWorkflow((state) => state.newDraft)
  const checkHealth = useLinkWorkflow((state) => state.checkHealth)
  const saveCurrent = useLinkWorkflow((state) => state.saveCurrent)

  const [historyOpen, setHistoryOpen] = useState(false)
  const nodes = useMemo(() => deriveLinkNodes({ draft, run }), [draft, run])
  const progress = generationProgress(draft)

  useEffect(() => {
    void loadHistory()
    void checkHealth()
    const stored = currentLinkDraftId()
    const state = useLinkWorkflow.getState()
    if (stored && !state.draft.url && !state.draft.source) {
      void loadProject(stored)
    }
  }, [loadHistory, checkHealth, loadProject])

  useEffect(() => {
    const onPageHide = () => {
      void saveCurrent()
    }
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [saveCurrent])

  const healthLabel = health === null ? '检查环境…' : health.ego ? 'ego-browser 可用' : 'ego-browser 未安装'
  const healthTone = health === null ? 'muted' : health.ego ? 'success' : 'warn'

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        icon={<Link2 className="h-4 w-4" />}
        title="链接拆解"
        description="小红书 / 抖音 → 作品信息、配图和可复制预览"
        actions={
          <>
            <Badge tone={healthTone}>{healthLabel}</Badge>
            {draft.analysis ? (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                disabled={!isConfirmed(draft) || hasStaleAnalysis(draft)}
                onClick={() => void openPreview()}
              >
                预览
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<History className="h-3.5 w-3.5" />}
              onClick={() => setHistoryOpen(true)}
            >
              历史{history.length > 0 ? ` ${history.length}` : ''}
            </Button>
            <Button size="sm" variant="ghost" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={newDraft}>
              新建
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            value={draft.url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !running && draft.url) void start()
            }}
            placeholder="粘贴小红书 / 抖音链接或分享文案"
            className="min-w-[220px] flex-1"
            aria-label="链接"
          />
          <Badge tone={draft.platform === 'douyin' ? 'info' : draft.platform === 'xhs' ? 'accent' : 'muted'}>
            {platformLabel(draft.platform)}
          </Badge>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Play className="h-3.5 w-3.5" />}
            loading={running}
            disabled={running || !draft.url}
            onClick={() => void start()}
          >
            开始
          </Button>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<SkipForward className="h-3.5 w-3.5" />}
            disabled={running || !draft.url}
            onClick={() => void continueRun()}
          >
            继续
          </Button>
          {running ? (
            <Button size="sm" variant="secondary" leftIcon={<Square className="h-3.5 w-3.5" />} onClick={stop}>
              停止
            </Button>
          ) : null}
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<ScanText className="h-3.5 w-3.5" />}
            disabled={running || !draft.source || images.length === 0}
            onClick={() => void runVision()}
          >
            {draft.noteContent ? '重新解析图片' : '解析图片'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<ImagePlus className="h-3.5 w-3.5" />}
            disabled={running || !draft.noteContent || !isConfirmed(draft)}
            onClick={() => void generateSample()}
          >
            {hasSampleImage(draft) ? '重新生成样图' : '生成样图'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<Images className="h-3.5 w-3.5" />}
            disabled={running || !isSampleConfirmed(draft)}
            onClick={() => void runBatch()}
          >
            批量生成 {progress.done}/{progress.total}
          </Button>
        </div>

        {statusMessage ? (
          <p className="mt-1.5 flex items-center gap-1.5 text-[10px] text-ink-3">
            {running ? <Spinner className="h-3 w-3" /> : null}
            {statusMessage}
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-1.5 rounded-lg border border-danger/30 bg-danger-soft/60 px-2.5 py-1.5 text-[10px] text-danger"
          >
            {error}
          </p>
        ) : null}
        {health && !health.ego ? (
          <p className="mt-1.5 text-[10px] text-warn">
            未检测到 ego-browser。先在终端运行 <code className="font-mono">ego-browser skill</code>{' '}
            检查安装，再开始抓取。
          </p>
        ) : null}
      </PageHeader>

      <div data-app-scroll className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="relative h-[440px] min-h-0 min-w-0 shrink-0 border-b border-line lg:h-auto lg:flex-1 lg:border-b-0">
          <LinkWorkflowCanvas nodes={nodes} selectedId={selected} onSelect={select} active />
        </div>

        <aside className="min-h-0 bg-panel/60 lg:w-[390px] lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-line">
          <LinkInspector
            draft={draft}
            run={run}
            nodeId={selected}
            running={running}
            error={error}
            hasImageCache={images.length > 0}
            images={images}
            generated={generated}
            generatedPartial={generatedPartial}
            generationConfig={generationConfig}
            onSetUrl={setUrl}
            onStart={() => void start()}
            onStop={stop}
            onRetry={retry}
            onRetryImage={(index) => void regenerateImage(index)}
            onConfirm={() => void confirmAnalysis()}
            onConfirmSample={confirmSample}
            onUpdateConfig={updateGenerationConfig}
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
      />
    </div>
  )
}
