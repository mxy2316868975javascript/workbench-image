import '@fontsource/zcool-kuaile/400.css'
import '@fontsource/ma-shan-zheng/400.css'
import '@fontsource/kalam/400.css'
import { ChevronDown, ChevronUp, Settings2, Wand2, Workflow } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Badge, Button, Field, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui'
import { exportProject } from '@/lib/backup/project'
import { cn } from '@/lib/cn'
import {
  type ComicCandidateCount,
  type ComicDraft,
  type ComicPanelDraft,
  type ComicQuality,
  pagesFromStoryboard,
  TITLE_FONT_OPTIONS,
} from '@/lib/comic'
import {
  canApplyScript,
  canGenerateScriptStep,
  confirmScriptStep,
  patchComicScript,
  upstreamChanges,
} from '@/lib/comicScriptState'
import { updateComicImageKind } from '@/lib/db/comicImages'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { candidateSession, type PanelSlot } from './candidateSession'
import { CastEditor } from './components/CastEditor'
import { PageCanvas } from './components/PageCanvas'
import { PageStoryboard } from './components/PageStoryboard'
import { PanelCard } from './components/PanelCard'
import { ProjectSwitcher } from './components/ProjectSwitcher'
import { ScriptWorkspace } from './components/ScriptWorkspace'
import { StoragePanel } from './components/StoragePanel'
import { TitleFontPicker } from './components/TitleFontPicker'
import { downloadComicPages } from './exportPages'
import { persistComicImage } from './persistCandidate'
import { generateBeats, generateBrief, generatePagePlan, generateStoryboard, type ScriptStepKey } from './script'
import { storyboardHash } from './storyboardQa'
import { reviewStoryboard } from './storyboardReview'
import { useComicWorkspace } from './useComicWorkspace'
import { usePanelQueue } from './usePanelQueue'
import { useProjects } from './useProjects'
import { ComicWorkflowPanel } from './workflow/ComicWorkflowPanel'
import type { ComicNodeId } from './workflow/model'
import { useStoryboardReviewStore } from './workflow/useStoryboardReviewStore'

export function ComicStudioPage() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [focusNode, setFocusNode] = useState<ComicNodeId | null>(null)
  const [exporting, setExporting] = useState(false)
  const [busyStep, setBusyStep] = useState<ScriptStepKey | null>(null)
  const [scriptErrors, setScriptErrors] = useState<Partial<Record<ScriptStepKey, string>>>({})
  const abortRef = useRef<AbortController | null>(null)
  const pushToast = useAppStore((state) => state.pushToast)

  const textConfigured = isEndpointConfigured(ENDPOINTS.text)
  const projects = useProjects()
  const [flowRunning, setFlowRunning] = useState(false)
  const flowStopRef = useRef<(() => void) | null>(null)
  const queue = usePanelQueue(projects.activeId)
  const generationRunning = busyStep !== null || flowRunning || queue.state.running
  const workspace = useComicWorkspace(projects.activeId, generationRunning, () => {
    abortRef.current?.abort()
    flowStopRef.current?.()
    queue.stop()
  })
  const handleFlowRunning = useCallback((running: boolean, stop: () => void) => {
    setFlowRunning(running)
    flowStopRef.current = stop
  }, [])
  const { draft, loaded, setDraft, position, setPosition } = workspace
  const tab = position.tab
  const setTab = (tab: typeof position.tab) => setPosition({ tab })
  const activePageIndex = Math.max(
    0,
    draft.pages.findIndex((item) => item.id === position.pageId),
  )
  useEffect(() => () => abortRef.current?.abort(), [])

  const page = draft.pages[activePageIndex] ?? draft.pages[0]
  const pagePlan = page ? draft.script.pagePlan.find((item) => item.id === page.id) : undefined
  const pageTitle = pagePlan?.title ?? ''
  const fontLabel = TITLE_FONT_OPTIONS.find((item) => item.value === draft.titleFont.family)?.label ?? '快乐体'
  const referenceCount = draft.cast.reduce((sum, member) => sum + member.referenceIds.length, 0)
  const storageBlocked = workspace.saveState === 'failed'
  const savedAtLabel = workspace.savedAt
    ? new Date(workspace.savedAt).toLocaleTimeString('zh-CN', { hour12: false })
    : ''

  const updateScript = (patch: Partial<ComicDraft['script']>) => {
    setDraft((current) => ({ ...current, script: patchComicScript(current.script, patch) }))
  }

  const updateStyle = (style: string) => {
    setDraft((current) => ({ ...current, style }))
  }

  const updateCast = (cast: ComicDraft['cast']) => {
    setDraft((current) => ({ ...current, cast }))
  }

  const updateImageOptions = (patch: Partial<ComicDraft['imageOptions']>) => {
    setDraft((current) => ({ ...current, imageOptions: { ...current.imageOptions, ...patch } }))
  }

  const updatePanel = (panelIndex: number, patch: Partial<ComicPanelDraft>) => {
    setDraft((current) => ({
      ...current,
      pages: current.pages.map((item, index) =>
        index === activePageIndex
          ? {
              ...item,
              panels: item.panels.map((panel, slot) =>
                slot === panelIndex ? { ...panel, ...patch } : panel,
              ) as ComicDraft['pages'][number]['panels'],
            }
          : item,
      ),
    }))
  }

  const updatePanelById = (targetPageId: string, panelIndex: number, patch: Partial<ComicPanelDraft>) => {
    setDraft((current) => ({
      ...current,
      pages: current.pages.map((item) =>
        item.id === targetPageId
          ? {
              ...item,
              panels: item.panels.map((panel, slot) =>
                slot === panelIndex ? { ...panel, ...patch } : panel,
              ) as ComicDraft['pages'][number]['panels'],
            }
          : item,
      ),
    }))
  }

  const handleConfirmTrial = async (slot: PanelSlot, url: string, imageId: string | null): Promise<boolean> => {
    const projectId = projects.activeId
    const targetPage = page
    if (!projectId || !targetPage) return false

    let nextImageId = imageId
    if (!nextImageId) {
      const saved = await persistComicImage({
        projectId,
        pageId: targetPage.id,
        slot,
        kind: 'selected',
        source: url,
      })
      if (!saved.ok) {
        pushToast('error', `选用图保存失败：${saved.message}`)
        return false
      }
      nextImageId = saved.record.id
    }

    const previousId = targetPage.panels[slot].selectedImageId
    updatePanelById(targetPage.id, slot, { selectedImageId: nextImageId, selectedImage: null })
    if (!imageId) {
      candidateSession.getState().registerImage(`${projectId}:${targetPage.id}`, slot, url, nextImageId)
    }
    if (previousId && previousId !== nextImageId) void updateComicImageKind(previousId, 'candidate')
    void updateComicImageKind(nextImageId, 'selected')
    return true
  }

  const guardGeneration = (action: string) => {
    if (!generationRunning) return false
    pushToast('error', `正在生成，先停止再${action}`)
    return true
  }

  const switchProject = async (id: string) => {
    if (id === projects.activeId) return
    if (guardGeneration('切换项目')) return
    const ok = await workspace.flush()
    if (!ok) {
      pushToast('error', '当前项目还没保存成功，先重试保存')
      return
    }
    projects.select(id)
  }

  const createProject = async () => {
    if (guardGeneration('新建项目')) return
    const ok = await workspace.flush()
    if (!ok) {
      pushToast('error', '当前项目还没保存成功，先重试保存')
      return
    }
    try {
      await projects.create('未命名项目')
      pushToast('success', '已新建项目')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const renameProject = async (id: string, name: string) => {
    try {
      await projects.rename(id, name)
      pushToast('success', '项目已重命名')
    } catch (cause) {
      pushToast('error', messageOf(cause))
      throw cause
    }
  }

  const duplicateProject = async (id: string) => {
    if (guardGeneration('复制项目')) return
    const ok = await workspace.flush()
    if (!ok) {
      pushToast('error', '当前项目还没保存成功，先重试保存')
      return
    }
    try {
      await projects.duplicate(id)
      pushToast('success', '已复制项目')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const removeProject = async (id: string) => {
    if (guardGeneration('删除项目')) return
    const ok = await workspace.flush()
    if (!ok) {
      pushToast('error', '当前项目还没保存成功，先重试保存')
      return
    }
    try {
      await projects.remove(id)
      pushToast('success', '项目已删除')
    } catch (cause) {
      pushToast('error', messageOf(cause))
    }
  }

  const handleSetReference = (dataUrl: string) => {
    if (!projects.activeId) return
    void (async () => {
      const saved = await persistComicImage({
        projectId: projects.activeId as string,
        kind: 'reference',
        source: dataUrl,
      })
      if (!saved.ok) {
        pushToast('error', `参考图保存失败：${saved.message}`)
        return
      }
      setDraft((current) => {
        const primary = current.cast[0]
        if (!primary) return current
        return {
          ...current,
          cast: [
            { ...primary, referenceIds: [saved.record.id, ...primary.referenceIds].slice(0, 2) },
            ...current.cast.slice(1),
          ],
        }
      })
      pushToast('success', '已设为第一个角色的参考图')
    })()
  }

  const handleApply = () => {
    if (!canApplyScript(draft.script)) return
    const pages = pagesFromStoryboard(draft.script.storyboard, draft.pages)
    setDraft((current) => ({ ...current, pages }))
    setPosition({
      tab: 'canvas',
      pageId: pages.find((item) => item.id === position.pageId)?.id ?? pages[0]?.id ?? position.pageId,
    })
    pushToast('success', `已载入 ${pages.length} 页分镜到画布`)
  }

  const runScriptStep = async (step: ScriptStepKey) => {
    if (!textConfigured || busyStep || !canGenerateScriptStep(draft.script, step)) return
    const controller = new AbortController()
    abortRef.current?.abort()
    abortRef.current = controller
    setBusyStep(step)
    setScriptErrors((current) => ({ ...current, [step]: undefined }))

    const context = {
      endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
      model: ENDPOINTS.text.model,
      signal: controller.signal,
      language: draft.contentLanguage,
    }
    const script = draft.script
    const accept = (patch: Partial<ComicDraft['script']>) => {
      if (controller.signal.aborted || abortRef.current !== controller) return
      setDraft((current) =>
        upstreamChanges(script, current.script, step).length
          ? current
          : { ...current, script: patchComicScript(current.script, patch, 'generated') },
      )
    }
    try {
      if (step === 'brief') {
        accept({ brief: await generateBrief(context, script.source, draft.distribution) })
      } else if (step === 'beats') {
        if (!script.brief) throw new AppError({ kind: 'validation', message: '先生成内容简报' })
        accept({ beats: await generateBeats(context, script.source, script.brief) })
      } else if (step === 'pagePlan') {
        accept({ pagePlan: await generatePagePlan(context, script.beats) })
      } else {
        const storyboard = await generateStoryboard(
          context,
          script.source,
          script.beats,
          script.pagePlan,
          draft.cast.map((member) => member.name),
        )
        accept({ storyboard })
        const rawHash = storyboardHash(storyboard)
        const review = await reviewStoryboard(
          context,
          { ...script, storyboard },
          {
            mode: 'auto',
            textConfigured,
            castNames: draft.cast.map((member) => member.name),
          },
        )
        if (controller.signal.aborted || abortRef.current !== controller) return
        if (review.fixedCount > 0) {
          setDraft((current) => {
            if (storyboardHash(current.script.storyboard) !== rawHash) return current
            return {
              ...current,
              script: patchComicScript(current.script, { storyboard: review.storyboard }, 'generated'),
            }
          })
        }
        if (projects.activeId) {
          useStoryboardReviewStore.getState().setReport({
            projectId: projects.activeId,
            storyboardHash: review.storyboardHash,
            issues: review.issues,
            summary: review.summary,
            fixedCount: review.fixedCount,
            preFixStoryboard: review.preFixStoryboard,
            scannedAt: Date.now(),
            mode: 'auto',
          })
          useStoryboardReviewStore.getState().setError(review.error)
        }
        const toast = `分镜体检：${review.summary}${review.fixedCount > 0 ? ` · 已修正 ${review.fixedCount} 格` : ''}`
        pushToast(review.error ? 'error' : 'success', toast.length > 160 ? `${toast.slice(0, 160)}…` : toast)
      }
    } catch (error) {
      if (error instanceof AppError && error.kind === 'aborted') return
      const detail = error instanceof AppError && error.detail ? `\n${error.detail}` : ''
      setScriptErrors((current) => ({ ...current, [step]: `${messageOf(error)}${detail}` }))
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setBusyStep(null)
      }
    }
  }

  const handleStop = () => {
    abortRef.current?.abort()
  }

  const handleExportAll = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const result = await downloadComicPages(draft, draft.titleFont)
      if (result.exported === 0) {
        pushToast('error', '没有可导出的页面：先给两格都选用图片')
      } else if (result.missing.length > 0) {
        pushToast('success', `已导出 ${result.exported} 页；${result.missing.join('、')} 缺图跳过`)
      } else {
        pushToast('success', `已导出 ${result.exported} 页 ZIP`)
      }
    } catch (cause) {
      pushToast('error', `导出失败：${messageOf(cause)}`)
    } finally {
      setExporting(false)
    }
  }

  const projectSwitcher = (
    <ProjectSwitcher
      items={projects.items}
      activeId={projects.activeId}
      disabled={!loaded || workspace.saveState === 'saving' || generationRunning}
      onSelect={(id) => void switchProject(id)}
      onCreate={() => void createProject()}
      onRename={renameProject}
      onDuplicate={(id) => void duplicateProject(id)}
      onDelete={(id) => void removeProject(id)}
    />
  )

  const saveStatus = (
    <div data-testid="comic-save-status" aria-live="polite" className="flex items-center gap-2 text-xs text-ink-3">
      {workspace.saveState === 'saving' ? (
        '保存中…'
      ) : workspace.saveState === 'saved' ? (
        `已存本机${savedAtLabel ? ` · ${savedAtLabel}` : ''}`
      ) : workspace.saveState === 'failed' ? (
        <>
          <span className="text-danger">保存失败：{workspace.saveError}</span>
          <Button size="sm" variant="secondary" className="min-h-11" onClick={() => void workspace.flush()}>
            重试保存
          </Button>
        </>
      ) : null}
    </div>
  )

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      {tab !== 'flow' ? (
        <PageHeader
          icon={<Wand2 className="h-4 w-4" />}
          title="漫画工作台"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {projectSwitcher}

              <div className="inline-flex rounded-xl border border-line bg-panel p-1">
                <button
                  type="button"
                  disabled={!loaded}
                  aria-pressed={false}
                  onClick={() => setTab('flow')}
                  className={cn(
                    'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 md:min-h-0 text-xs font-medium transition-colors',
                    'text-ink-3 hover:bg-hover hover:text-ink',
                  )}
                >
                  <Workflow className="h-3.5 w-3.5" />
                  返回工作流
                </button>
              </div>

              <Button
                size="sm"
                variant="secondary"
                disabled={!loaded || queue.state.running || storageBlocked}
                onClick={() => void queue.enqueueAll(draft)}
              >
                生成全部页面
              </Button>
              {queue.state.running ? (
                <Button size="sm" variant="secondary" onClick={queue.stop}>
                  停止队列
                </Button>
              ) : null}
              {queue.state.total > 0 ? (
                <Badge tone={queue.state.running ? 'accent' : queue.state.error ? 'danger' : 'success'}>
                  {queue.state.done}/{queue.state.total}
                </Badge>
              ) : null}
              {queue.state.interrupted > 0 && !queue.state.running ? (
                <span className="text-[11px] text-warn">有 {queue.state.interrupted} 个中断任务</span>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                loading={exporting}
                disabled={!loaded || exporting}
                onClick={() => void handleExportAll()}
              >
                导出整册 ZIP
              </Button>

              {saveStatus}
            </div>
          }
        />
      ) : null}

      <div className="shrink-0 space-y-2 px-4 pt-3 empty:hidden">
        {storageBlocked ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
          >
            <span>本机草稿保存失败：{workspace.saveError}。继续生成可能覆盖未保存内容，先导出备份或重试保存。</span>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="secondary" className="min-h-11" onClick={() => void workspace.flush()}>
                重试保存
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="min-h-11"
                disabled={!projects.activeId}
                onClick={() => {
                  if (projects.activeId) void exportProject(projects.activeId)
                }}
              >
                导出项目备份
              </Button>
            </div>
          </div>
        ) : null}

        {queue.state.error ? (
          <div
            role="alert"
            className="rounded-xl border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
          >
            队列：{queue.state.error}
          </div>
        ) : null}

        {projects.migrationError ? (
          <div role="alert" className="rounded-xl border border-warn/35 bg-warn-soft px-3.5 py-2.5 text-xs text-warn">
            旧草稿迁移失败：{projects.migrationError}。旧数据仍保留在 IndexedDB，没有被覆盖；可以先导出旧草稿 JSON
            再重试。
          </div>
        ) : null}

        {projects.status === 'error' ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
          >
            <span>读取项目失败：{projects.error}</span>
            <Button size="sm" variant="ghost" onClick={() => void projects.refresh()}>
              重试
            </Button>
          </div>
        ) : null}
      </div>

      {workspace.departure && (
        <Modal
          open
          title={workspace.departure.failed ? '草稿尚未保存' : '停止生成并离开？'}
          onClose={workspace.departure.stay}
          footer={
            <>
              <Button
                data-dialog-initial-focus
                className="min-h-11"
                variant="primary"
                onClick={workspace.departure.stay}
              >
                留在这里
              </Button>
              <Button className="min-h-11" onClick={workspace.departure.leave}>
                {workspace.departure.failed ? '重试保存并离开' : '停止并离开'}
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-2">
            {workspace.departure.failed
              ? `保存失败：${workspace.saveError}。修改仍保留在本页。`
              : '离开会中断当前脚本生成。已经完成的内容会先保存。'}
          </p>
        </Modal>
      )}
      {workspace.loadError ? (
        <div role="alert">
          读取草稿失败：{workspace.loadError} <Button onClick={workspace.retryLoad}>重试读取</Button>
        </div>
      ) : !loaded ? (
        <p className="py-8 text-xs text-ink-3">读取本地草稿…</p>
      ) : (
        <>
          <div className={cn('min-h-0 flex-1 overflow-hidden', tab !== 'flow' && 'hidden')}>
            <ComicWorkflowPanel
              active={tab === 'flow'}
              onRunningChange={handleFlowRunning}
              projectId={projects.activeId}
              projectName={projects.active?.name ?? ''}
              draft={draft}
              loaded={loaded}
              storageBlocked={storageBlocked}
              setDraft={setDraft}
              onFlush={workspace.flush}
              onRenameProject={async (name) => {
                if (projects.activeId) await projects.rename(projects.activeId, name)
              }}
              onOpenCanvas={(pageId) => {
                setFocusNode(null)
                setPosition({ tab: 'canvas', pageId: pageId ?? position.pageId })
              }}
              onOpenPublish={() => {
                setTab('flow')
                setFocusNode('publishMeta')
              }}
              onOpenScript={() => {
                setFocusNode(null)
                setTab('script')
              }}
              focusNode={focusNode}
              onFocusHandled={() => setFocusNode(null)}
              toolbarLeading={tab === 'flow' ? projectSwitcher : undefined}
              toolbarStatus={tab === 'flow' ? saveStatus : undefined}
            />
          </div>
          {tab !== 'flow' ? (
            <div data-app-scroll className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              <div className="flex flex-col gap-5">
                {tab === 'script' ? (
                  <ScriptWorkspace
                    pages={draft.pages}
                    onConfirmStep={(step) =>
                      setDraft((current) => ({ ...current, script: confirmScriptStep(current.script, step) }))
                    }
                    script={draft.script}
                    textConfigured={textConfigured}
                    busyStep={busyStep}
                    errors={scriptErrors}
                    onSourceChange={(source) => updateScript({ source })}
                    onBriefChange={(brief) => updateScript({ brief })}
                    onBeatsChange={(beats) => updateScript({ beats })}
                    onPagePlanChange={(pagePlan) => updateScript({ pagePlan })}
                    onStoryboardChange={(storyboard) => updateScript({ storyboard })}
                    onGenerate={(step) => void runScriptStep(step)}
                    onStop={handleStop}
                    onApply={handleApply}
                  />
                ) : (
                  <div className="grid items-start gap-6 xl:grid-cols-[440px_minmax(0,1fr)]">
                    <div className="space-y-4">
                      <section className="rounded-2xl border border-line bg-panel">
                        <button
                          type="button"
                          onClick={() => setSettingsOpen((prev) => !prev)}
                          aria-expanded={settingsOpen}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/50"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle text-ink-3">
                              <Settings2 className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-ink">角色、画风与全局参数</span>
                                <Badge tone={referenceCount > 0 ? 'success' : 'muted'}>
                                  {draft.cast.length} 个角色 · {referenceCount} 张参考
                                </Badge>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-ink-3">
                                质量 {draft.quality} · 每次 {draft.candidateCount} 张 · {fontLabel}
                              </p>
                            </div>
                          </div>
                          {settingsOpen ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-ink-3" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-ink-3" />
                          )}
                        </button>

                        {settingsOpen ? (
                          <div className="space-y-4 border-t border-line p-4">
                            <CastEditor
                              cast={draft.cast}
                              style={draft.style}
                              onCastChange={updateCast}
                              onStyleChange={updateStyle}
                            />

                            <details className="rounded-xl border border-line bg-bg/50 px-3.5 py-2.5">
                              <summary className="cursor-pointer text-xs text-ink-2">
                                出图参数：负向词 / seed / 一致性
                              </summary>
                              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <Field label="负向词" htmlFor="comic-negative">
                                  <Textarea
                                    id="comic-negative"
                                    className="min-h-20 text-xs"
                                    value={draft.imageOptions.negativePrompt}
                                    onChange={(event) => updateImageOptions({ negativePrompt: event.target.value })}
                                  />
                                </Field>
                                <div className="space-y-2">
                                  <Field label="seed" htmlFor="comic-seed-mode">
                                    <Select
                                      id="comic-seed-mode"
                                      value={draft.imageOptions.seedMode}
                                      onChange={(event) =>
                                        updateImageOptions({
                                          seedMode: event.target.value === 'fixed' ? 'fixed' : 'random',
                                        })
                                      }
                                      className="h-8 text-xs"
                                    >
                                      <option value="random">随机</option>
                                      <option value="fixed">固定</option>
                                    </Select>
                                  </Field>
                                  {draft.imageOptions.seedMode === 'fixed' ? (
                                    <Field label="seed 值" htmlFor="comic-seed">
                                      <Input
                                        id="comic-seed"
                                        type="number"
                                        min={0}
                                        className="h-8 font-mono text-xs"
                                        value={draft.imageOptions.seed ?? ''}
                                        onChange={(event) => {
                                          const value = Number(event.target.value)
                                          updateImageOptions({
                                            seed: Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : null,
                                          })
                                        }}
                                      />
                                    </Field>
                                  ) : null}
                                  <Field label="一致性" htmlFor="comic-consistency">
                                    <Select
                                      id="comic-consistency"
                                      value={draft.imageOptions.consistency.mode}
                                      onChange={(event) =>
                                        updateImageOptions({
                                          consistency: {
                                            ...draft.imageOptions.consistency,
                                            mode:
                                              event.target.value === 'off'
                                                ? 'off'
                                                : event.target.value === 'score'
                                                  ? 'score'
                                                  : 'auto-retry',
                                          },
                                        })
                                      }
                                      className="h-8 text-xs"
                                    >
                                      <option value="auto-retry">评分，低于阈值重试</option>
                                      <option value="score">只评分</option>
                                      <option value="off">关闭</option>
                                    </Select>
                                  </Field>
                                  {draft.imageOptions.consistency.mode !== 'off' ? (
                                    <div className="grid grid-cols-2 gap-2">
                                      <Field label="阈值" htmlFor="comic-threshold">
                                        <Input
                                          id="comic-threshold"
                                          type="number"
                                          min={0}
                                          max={100}
                                          className="h-8 text-xs"
                                          value={draft.imageOptions.consistency.threshold}
                                          onChange={(event) =>
                                            updateImageOptions({
                                              consistency: {
                                                ...draft.imageOptions.consistency,
                                                threshold: Math.max(0, Math.min(100, Number(event.target.value) || 0)),
                                              },
                                            })
                                          }
                                        />
                                      </Field>
                                      <Field label="重试" htmlFor="comic-retries">
                                        <Input
                                          id="comic-retries"
                                          type="number"
                                          min={0}
                                          max={3}
                                          className="h-8 text-xs"
                                          value={draft.imageOptions.consistency.maxRetries}
                                          onChange={(event) =>
                                            updateImageOptions({
                                              consistency: {
                                                ...draft.imageOptions.consistency,
                                                maxRetries: Math.max(0, Math.min(3, Number(event.target.value) || 0)),
                                              },
                                            })
                                          }
                                        />
                                      </Field>
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </details>

                            <div className="grid gap-3 rounded-xl border border-line bg-bg/50 p-3.5 sm:grid-cols-2">
                              <Field label="出图质量" htmlFor="comic-quality">
                                <Select
                                  id="comic-quality"
                                  value={draft.quality}
                                  onChange={(event) =>
                                    setDraft((current) => ({
                                      ...current,
                                      quality: event.target.value as ComicQuality,
                                    }))
                                  }
                                >
                                  <option value="high">精细 high</option>
                                  <option value="medium">标准 medium</option>
                                  <option value="low">快速 low</option>
                                  <option value="auto">自动 auto</option>
                                </Select>
                              </Field>

                              <Field label="单次候选数" htmlFor="comic-candidates">
                                <Select
                                  id="comic-candidates"
                                  value={draft.candidateCount}
                                  onChange={(event) =>
                                    setDraft((current) => ({
                                      ...current,
                                      candidateCount: Number(event.target.value) as ComicCandidateCount,
                                    }))
                                  }
                                >
                                  <option value={2}>2 张</option>
                                  <option value={4}>4 张</option>
                                </Select>
                              </Field>
                            </div>

                            <TitleFontPicker
                              font={draft.titleFont}
                              onChange={(titleFont) => setDraft((current) => ({ ...current, titleFont }))}
                            />

                            <StoragePanel
                              projectId={projects.activeId}
                              refreshToken={`${queue.state.done}:${queue.state.running}`}
                            />
                          </div>
                        ) : null}
                      </section>

                      {page ? (
                        <>
                          <div id={`comic-panel-${page.id}-0`}>
                            <PanelCard
                              key={`${projects.activeId}:${page.id}-0`}
                              projectId={projects.activeId ?? ''}
                              pageId={page.id}
                              panel={page.panels[0]}
                              panelIndex={0}
                              cast={draft.cast}
                              style={draft.style}
                              imageOptions={draft.imageOptions}
                              quality={draft.quality}
                              candidateCount={draft.candidateCount}
                              contentLanguage={draft.contentLanguage}
                              onPanelChange={(patch) => updatePanel(0, patch)}
                              onSetReference={handleSetReference}
                              storageBlocked={storageBlocked}
                            />
                          </div>
                          <div id={`comic-panel-${page.id}-1`}>
                            <PanelCard
                              key={`${projects.activeId}:${page.id}-1`}
                              projectId={projects.activeId ?? ''}
                              pageId={page.id}
                              panel={page.panels[1]}
                              panelIndex={1}
                              cast={draft.cast}
                              style={draft.style}
                              imageOptions={draft.imageOptions}
                              quality={draft.quality}
                              candidateCount={draft.candidateCount}
                              contentLanguage={draft.contentLanguage}
                              onPanelChange={(patch) => updatePanel(1, patch)}
                              onSetReference={handleSetReference}
                              storageBlocked={storageBlocked}
                            />
                          </div>
                        </>
                      ) : null}
                    </div>

                    <div className="space-y-3 xl:sticky xl:top-6">
                      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-panel p-1.5">
                        {draft.pages.map((item, index) => {
                          const plan = draft.script.pagePlan.find((entry) => entry.id === item.id)
                          const complete = Boolean(
                            Boolean(item.panels[0].selectedImageId) && Boolean(item.panels[1].selectedImageId),
                          )
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-pressed={index === activePageIndex}
                              onClick={() => setPosition({ pageId: item.id })}
                              className={cn(
                                'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 md:min-h-0 text-xs font-medium transition-colors',
                                index === activePageIndex
                                  ? 'bg-accent-soft text-accent'
                                  : 'text-ink-3 hover:bg-hover hover:text-ink',
                              )}
                            >
                              <span
                                className={cn(
                                  'h-1.5 w-1.5 rounded-full',
                                  complete ? 'bg-success' : index === activePageIndex ? 'bg-accent' : 'bg-ink-3/40',
                                )}
                              />
                              <span>
                                P{index + 1} {plan?.title ? `· ${plan.title}` : ''}
                              </span>
                            </button>
                          )
                        })}
                      </div>

                      {page ? (
                        <PageStoryboard
                          projectId={projects.activeId ?? ''}
                          page={page}
                          pageIndex={activePageIndex}
                          pageCount={draft.pages.length}
                          cast={draft.cast}
                          onFocusPanel={(slot: PanelSlot) => {
                            document
                              .getElementById(`comic-panel-${page.id}-${slot}`)
                              ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          }}
                        />
                      ) : null}

                      {page ? (
                        <PageCanvas
                          projectId={projects.activeId ?? ''}
                          page={page}
                          pageIndex={activePageIndex}
                          pageTitle={pageTitle}
                          titleFont={draft.titleFont}
                          onConfirmTrial={handleConfirmTrial}
                        />
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
