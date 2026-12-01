import '@fontsource/zcool-kuaile/400.css'
import '@fontsource/ma-shan-zheng/400.css'
import { ChevronDown, ChevronUp, FileText, Image as ImageIcon, Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button, Field, Modal, Select } from '@/components/ui'
import { cn } from '@/lib/cn'
import {
  type ComicCandidateCount,
  type ComicCharacter,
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
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { ComicCharacterCard } from './components/ComicCharacterCard'
import { PageCanvas } from './components/PageCanvas'
import { PanelCard } from './components/PanelCard'
import { ScriptWorkspace } from './components/ScriptWorkspace'
import { TitleFontPicker } from './components/TitleFontPicker'
import { generateBeats, generateBrief, generatePagePlan, generateStoryboard, type ScriptStepKey } from './script'
import { useComicWorkspace } from './useComicWorkspace'

export function ComicStudioPage() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [busyStep, setBusyStep] = useState<ScriptStepKey | null>(null)
  const [scriptErrors, setScriptErrors] = useState<Partial<Record<ScriptStepKey, string>>>({})
  const abortRef = useRef<AbortController | null>(null)
  const pushToast = useAppStore((state) => state.pushToast)

  const textConfigured = isEndpointConfigured(ENDPOINTS.text)

  const workspace = useComicWorkspace(busyStep !== null, () => abortRef.current?.abort())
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

  const updateScript = (patch: Partial<ComicDraft['script']>) => {
    setDraft((current) => ({ ...current, script: patchComicScript(current.script, patch) }))
  }

  const updateCharacter = (patch: Partial<ComicCharacter>) => {
    setDraft((current) => ({ ...current, character: { ...current.character, ...patch } }))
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

  const handleSetReference = (dataUrl: string) => {
    updateCharacter({ referenceDataUrl: dataUrl })
    pushToast('success', '已设为角色参考图')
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
        accept({ brief: await generateBrief(context, script.source) })
      } else if (step === 'beats') {
        if (!script.brief) throw new AppError({ kind: 'validation', message: '先生成内容简报' })
        accept({ beats: await generateBeats(context, script.source, script.brief) })
      } else if (step === 'pagePlan') {
        accept({ pagePlan: await generatePagePlan(context, script.beats) })
      } else {
        accept({ storyboard: await generateStoryboard(context, script.source, script.beats, script.pagePlan) })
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

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-6 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold text-ink">分镜生图台</h1>

          <div className="inline-flex rounded-xl border border-line bg-panel p-1">
            <button
              type="button"
              disabled={!loaded}
              aria-pressed={tab === 'script'}
              onClick={() => setTab('script')}
              className={cn(
                'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 md:min-h-0 text-xs font-medium transition-colors',
                tab === 'script' ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
              )}
            >
              <FileText className="h-3.5 w-3.5" />
              1. 脚本拆解
            </button>
            <button
              type="button"
              disabled={!loaded}
              aria-pressed={tab === 'canvas'}
              onClick={() => setTab('canvas')}
              className={cn(
                'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 md:min-h-0 text-xs font-medium transition-colors',
                tab === 'canvas' ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
              )}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              {tab === 'script' ? '跳到画布' : '查看画布'}
              <Badge tone={tab === 'canvas' ? 'accent' : 'muted'}>{draft.pages.length} 页</Badge>
            </button>
          </div>
        </div>

        <div data-testid="comic-save-status" aria-live="polite" className="flex items-center gap-2 text-xs text-ink-3">
          {workspace.saveState === 'saving' ? (
            '保存中…'
          ) : workspace.saveState === 'saved' ? (
            '已存本机'
          ) : workspace.saveState === 'failed' ? (
            <>
              <span className="text-danger">保存失败：{workspace.saveError}</span>
              <Button size="sm" variant="secondary" className="min-h-11" onClick={() => void workspace.flush()}>
                重试保存
              </Button>
            </>
          ) : null}
        </div>
      </header>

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
      ) : tab === 'script' ? (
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
                  {draft.character.referenceDataUrl ? (
                    <img
                      src={draft.character.referenceDataUrl}
                      alt="角色参考缩略图"
                      className="h-9 w-9 shrink-0 rounded-lg border border-line object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle text-ink-3">
                      <Settings2 className="h-4 w-4" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-ink">角色、画风与全局参数</span>
                      <Badge tone={draft.character.referenceDataUrl ? 'success' : 'muted'}>
                        {draft.character.referenceDataUrl ? '已锁参考图' : '无参考图'}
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
                  <ComicCharacterCard
                    character={draft.character}
                    refMode={ENDPOINTS.image.refMode}
                    onChange={updateCharacter}
                  />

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
                </div>
              ) : null}
            </section>

            {page ? (
              <>
                <PanelCard
                  key={`${page.id}-0`}
                  pageId={page.id}
                  panel={page.panels[0]}
                  panelIndex={0}
                  character={draft.character}
                  quality={draft.quality}
                  candidateCount={draft.candidateCount}
                  onPanelChange={(patch) => updatePanel(0, patch)}
                  onSetReference={handleSetReference}
                />
                <PanelCard
                  key={`${page.id}-1`}
                  pageId={page.id}
                  panel={page.panels[1]}
                  panelIndex={1}
                  character={draft.character}
                  quality={draft.quality}
                  candidateCount={draft.candidateCount}
                  onPanelChange={(patch) => updatePanel(1, patch)}
                  onSetReference={handleSetReference}
                />
              </>
            ) : null}
          </div>

          <div className="space-y-3 xl:sticky xl:top-6">
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-panel p-1.5">
              {draft.pages.map((item, index) => {
                const plan = draft.script.pagePlan.find((entry) => entry.id === item.id)
                const complete = Boolean(item.panels[0].selectedImage && item.panels[1].selectedImage)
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
              <PageCanvas
                page={page}
                pageIndex={activePageIndex}
                pageTitle={pageTitle}
                titleFont={draft.titleFont}
                onConfirmTrial={(slot, url) => updatePanel(slot, { selectedImage: url })}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
