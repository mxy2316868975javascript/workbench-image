import '@fontsource/zcool-kuaile/400.css'
import '@fontsource/ma-shan-zheng/400.css'
import { useEffect, useRef, useState } from 'react'
import { Badge, Field, Select } from '@/components/ui'
import { cn } from '@/lib/cn'
import {
  type ComicCandidateCount,
  type ComicCharacter,
  type ComicDraft,
  type ComicPanelDraft,
  type ComicQuality,
  createDefaultComicDraft,
  pagesFromStoryboard,
} from '@/lib/comic'
import { loadComicDraft, saveComicDraft } from '@/lib/db/comicDraft'
import { describeEndpoint, ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import { useAppStore } from '@/store/appStore'
import { ComicCharacterCard } from './components/ComicCharacterCard'
import { PageCanvas } from './components/PageCanvas'
import { PanelCard } from './components/PanelCard'
import { ScriptWorkspace } from './components/ScriptWorkspace'
import { TitleFontPicker } from './components/TitleFontPicker'
import { generateBeats, generateBrief, generatePagePlan, generateStoryboard, type ScriptStepKey } from './script'

type Tab = 'script' | 'canvas'

export function ComicStudioPage() {
  const [draft, setDraft] = useState<ComicDraft>(() => createDefaultComicDraft())
  const [loaded, setLoaded] = useState(false)
  const [tab, setTab] = useState<Tab>('script')
  const [activePageIndex, setActivePageIndex] = useState(0)
  const [busyStep, setBusyStep] = useState<ScriptStepKey | null>(null)
  const [scriptErrors, setScriptErrors] = useState<Partial<Record<ScriptStepKey, string>>>({})
  const abortRef = useRef<AbortController | null>(null)
  const pushToast = useAppStore((state) => state.pushToast)

  const imageConfigured = isEndpointConfigured(ENDPOINTS.image)
  const textConfigured = isEndpointConfigured(ENDPOINTS.text)

  useEffect(() => {
    let cancelled = false
    loadComicDraft().then((saved) => {
      if (cancelled) return
      if (saved) setDraft(saved)
      setLoaded(true)
    })
    return () => {
      cancelled = true
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!loaded) return
    const timer = window.setTimeout(() => {
      saveComicDraft(draft).catch(() => {
        pushToast('error', '草稿保存失败：浏览器可能禁用了 IndexedDB')
      })
    }, 800)
    return () => window.clearTimeout(timer)
  }, [draft, loaded, pushToast])

  useEffect(() => {
    if (activePageIndex > draft.pages.length - 1) {
      setActivePageIndex(Math.max(0, draft.pages.length - 1))
    }
  }, [draft.pages.length, activePageIndex])

  const page = draft.pages[activePageIndex] ?? draft.pages[0]
  const pagePlan = page ? draft.script.pagePlan.find((item) => item.id === page.id) : undefined
  const pageTitle = pagePlan?.title ?? ''

  const updateScript = (patch: Partial<ComicDraft['script']>) => {
    setDraft((current) => ({ ...current, script: { ...current.script, ...patch } }))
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
    if (draft.script.storyboard.length === 0) return
    const pages = pagesFromStoryboard(draft.script.storyboard, draft.pages)
    setDraft((current) => ({ ...current, pages }))
    setActivePageIndex(0)
    setTab('canvas')
    pushToast('success', `已应用 ${pages.length} 页分镜`)
  }

  const runScriptStep = async (step: ScriptStepKey) => {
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

    try {
      if (step === 'brief') {
        updateScript({ brief: await generateBrief(context, script.source) })
      } else if (step === 'beats') {
        if (!script.brief) {
          throw new AppError({ kind: 'validation', message: '先生成内容简报' })
        }
        updateScript({ beats: await generateBeats(context, script.source, script.brief) })
      } else if (step === 'pagePlan') {
        updateScript({ pagePlan: await generatePagePlan(context, script.beats) })
      } else {
        updateScript({
          storyboard: await generateStoryboard(context, script.source, script.beats, script.pagePlan),
        })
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
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 py-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-ink">生图工具</h1>
              <Badge>五层脚本</Badge>
              <Badge>两格一页</Badge>
            </div>
            <p className="max-w-3xl text-xs leading-5 text-ink-3">
              长文 → 内容简报 → 情绪曲线 → 页面规划 → 分镜 → 画布。图片模型只画无字画面，标题在应用里叠加。
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-line p-0.5">
            {(['script', 'canvas'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                className={cn(
                  'cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  tab === value ? 'bg-accent-soft text-accent' : 'text-ink-3 hover:bg-hover hover:text-ink',
                )}
              >
                {value === 'script' ? '脚本' : '画面'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <Badge tone={imageConfigured ? 'success' : 'warn'}>图片 {imageConfigured ? '已配置' : '未配置'}</Badge>
          <span className="max-w-64 truncate text-ink-2">
            {describeEndpoint(ENDPOINTS.image.baseUrl)} · {ENDPOINTS.image.model || '未填写模型'}
          </span>
          <span className="text-ink-3">·</span>
          <Badge tone={textConfigured ? 'success' : 'warn'}>文本 {textConfigured ? '已配置' : '未配置'}</Badge>
          <span className="max-w-64 truncate text-ink-2">
            {describeEndpoint(ENDPOINTS.text.baseUrl)} · {ENDPOINTS.text.model || '未填写模型'}
          </span>
          <span className="text-ink-3">·</span>
          <span className="text-ink-3">参考图 {ENDPOINTS.image.refMode}</span>
        </div>
      </header>

      {!loaded ? (
        <p className="text-xs text-ink-3">加载本机草稿…</p>
      ) : tab === 'script' ? (
        <ScriptWorkspace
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
        <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
          <div className="space-y-4">
            <ComicCharacterCard
              character={draft.character}
              refMode={ENDPOINTS.image.refMode}
              onChange={updateCharacter}
            />

            <section className="rounded-xl border border-line bg-panel p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="质量" htmlFor="comic-quality">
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

                <Field label="每次候选" htmlFor="comic-candidates">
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
              <p className="mt-2 text-[11px] leading-5 text-ink-3">每格 1536×1024；候选越多越贵，先用 2 张验证风格。</p>
            </section>

            <TitleFontPicker
              font={draft.titleFont}
              onChange={(titleFont) => setDraft((current) => ({ ...current, titleFont }))}
            />

            {page ? (
              <>
                <PanelCard
                  key={`${page.id}-0`}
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

          <div className="space-y-3">
            <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 rounded-lg bg-bg py-1">
              {draft.pages.map((item, index) => {
                const plan = draft.script.pagePlan.find((entry) => entry.id === item.id)
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActivePageIndex(index)}
                    className={cn(
                      'cursor-pointer rounded-md border px-2.5 py-1 text-[11px] transition-colors',
                      index === activePageIndex
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line text-ink-3 hover:bg-hover hover:text-ink',
                    )}
                  >
                    {index + 1}. {plan?.title || '未命名'}
                  </button>
                )
              })}
            </div>

            {page ? (
              <PageCanvas page={page} pageIndex={activePageIndex} pageTitle={pageTitle} titleFont={draft.titleFont} />
            ) : null}

            <p className="text-[11px] leading-5 text-ink-3">
              提示：重新“应用到画布”会用分镜里的标题和画面描述覆盖当前页，但保留已选的图。
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
