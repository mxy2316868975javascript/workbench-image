import { AlertTriangle, Check, ExternalLink, Play, RefreshCw, RotateCcw, Square, Wand2 } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Button, Field, Input, Modal, Select, Textarea } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { SubstepTimeline } from '@/components/workflow/SubstepTimeline'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { type CharacterCard, listCharacters } from '@/lib/characters'
import {
  CONTENT_LANGUAGES,
  type ComicDistribution,
  type ComicDraft,
  type ComicScript,
  type ContentLanguage,
  collectPanelTargets,
  comicContentHash,
  comicDraftForLanguage,
  createComicId,
  isQaConfirmed,
  MAX_NOTE_TAGS,
  MAX_SCRIPT_SOURCE,
  pagesFromStoryboard,
  panelHasStoredImage,
  patchDraftPublish,
  publishLimits,
  type StoryboardPage,
  switchContentLanguage,
} from '@/lib/comic'
import { canConfirmScriptStep, confirmScriptStep, patchComicScript, storyboardApplyDiff } from '@/lib/comicScriptState'
import { castFromCharacterCard } from '@/lib/creativePlanCharacter'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import { extractXhsNote } from '@/lib/xhs'
import { useAppStore } from '@/store/appStore'
import { BeatsEditor } from '../components/BeatsEditor'
import { BriefEditor } from '../components/BriefEditor'
import { PagePlanEditor } from '../components/PagePlanEditor'
import { StoryboardApplyDialog } from '../components/StoryboardApplyDialog'
import { StoryboardEditor } from '../components/StoryboardEditor'
import { downloadXhsPackage, downloadXhsPackages } from '../exportPages'
import { generateCover } from '../publish'
import { checkPublish, type PublishQaCheck } from '../publishQa'
import { verifyComicPages } from '../renderPages'
import { runPanelBatch } from '../runPanelBatch'
import { generateBeats, generateBrief, generatePagePlan, generatePublishMeta, generateStoryboard } from '../script'
import {
  diffStoryboard,
  type StoryboardIssue,
  type StoryboardIssueField,
  storyboardHash,
  summarizeScan,
} from '../storyboardQa'
import { reviewStoryboard } from '../storyboardReview'
import { useComicImage } from '../useComicImage'
import { ComicDoneInfo } from './ComicDoneInfo'
import { ComicWorkflowCanvas } from './ComicWorkflowCanvas'
import {
  COMIC_NODE_IDS,
  COMIC_STATUS_META,
  type ComicNodeId,
  type ComicNodeRun,
  type ComicRunMap,
  comicNodeHasData,
  comicNodeNeedsReview,
  comicNodeRunnable,
  comicNodeStale,
  deriveComicNodes,
  isReviewNode,
} from './model'
import { useStoryboardReviewStore } from './useStoryboardReviewStore'

const SLOT_KEYS = ['top', 'bottom'] as const

const REVIEW_FIELD_LABEL: Record<StoryboardIssueField, string> = {
  headline: '标题',
  scene: '场景',
  action: '动作',
  expression: '表情',
  shot: '景别',
  composition: '构图',
  props: '道具',
}

const REVIEW_SEVERITY = {
  error: { label: '阻断', tone: 'danger' as const },
  fix: { label: '可修正', tone: 'accent' as const },
  warn: { label: '提醒', tone: 'warn' as const },
}

function panelLocation(pageId: string, slot: 0 | 1 | null, storyboard: ComicDraft['script']['storyboard']): string {
  const index = storyboard.findIndex((page) => page.pageId === pageId)
  if (index < 0) return pageId
  return `第 ${index + 1} 页${slot === 0 ? '上格' : slot === 1 ? '下格' : ''}`
}

function issueLocation(issue: StoryboardIssue, storyboard: ComicDraft['script']['storyboard']): string {
  return panelLocation(issue.pageId, issue.slot, storyboard)
}

function issueMessage(issue: StoryboardIssue): string {
  return issue.message.replace(/^第 \d+ 页(?:[上下]格)?：/, '')
}

/** 节点详情正文的分区标题；按节点类型归并，避免每个节点换一个说法。 */
const BODY_TITLE: Record<ComicNodeId, string> = {
  source: '来源设置',
  brief: '内容编辑',
  beats: '内容编辑',
  pagePlan: '内容编辑',
  storyboard: '内容编辑',
  publishMeta: '内容编辑',
  cover: '画面与排版',
  pages: '画面与排版',
  layout: '画面与排版',
  qa: '检查结果',
  export: '发布包',
  done: '完成',
}

/** 工作流内页自动选用时写回草稿；保存失败会中断当前批次。 */

export interface ComicWorkflowPanelProps {
  projectId: string | null
  projectName: string
  draft: ComicDraft
  loaded: boolean
  active: boolean
  storageBlocked: boolean
  setDraft: (recipe: (current: ComicDraft) => ComicDraft) => void
  onFlush: () => Promise<boolean>
  onRenameProject: (name: string) => Promise<void> | void
  onOpenCanvas: (pageId?: string) => void
  onOpenPublish: () => void
  onOpenScript: () => void
  onRunningChange?: (running: boolean, stop: () => void) => void
  focusNode?: ComicNodeId | null
  onFocusHandled?: () => void
  /** 工作流页把项目切换和保存状态并入这一层 header，避免上下两层页头。 */
  toolbarLeading?: ReactNode
  toolbarStatus?: ReactNode
}

function emptyRun(): ComicNodeRun {
  return { status: 'done', substep: null, done: null, total: null, error: null, startedAt: null, hash: null }
}

function CoverPreview({ imageId }: { imageId: string | null }) {
  const url = useComicImage(imageId)
  if (!url) {
    return (
      <div className="grid aspect-[3/4] w-full max-w-52 place-items-center rounded-xl border border-dashed border-line bg-subtle/40 text-xs text-ink-3">
        还没有封面
      </div>
    )
  }
  return (
    <img
      src={url}
      alt="小红书封面"
      className="aspect-[3/4] w-full max-w-52 rounded-xl border border-line object-cover"
    />
  )
}

function PanelThumb({ imageId, label }: { imageId: string | null; label: string }) {
  const url = useComicImage(imageId)
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-subtle/40">
      <div className="grid aspect-[3/2] place-items-center">
        {url ? (
          <img src={url} alt={label} className="h-full w-full object-cover" />
        ) : (
          <span className="text-[10px] text-ink-3">待生成</span>
        )}
      </div>
      <p className="truncate border-t border-line px-1.5 py-1 text-[10px] text-ink-3">{label}</p>
    </div>
  )
}

function qaFixNode(checkId: string): ComicNodeId | null {
  if (checkId === 'note-title' || checkId === 'note-caption' || checkId === 'note-tags') return 'publishMeta'
  if (checkId === 'note-cover') return 'cover'
  if (checkId === 'note-pages' || checkId === 'page-panels') return 'layout'
  if (checkId === 'page-images' || checkId === 'page-performance') return 'pages'
  return null
}

function SearchTermsInput({
  value,
  onChange,
  onBlur,
}: {
  value: string[]
  onChange: (next: string[]) => void
  onBlur: () => void
}) {
  const [text, setText] = useState(value.join(' '))
  useEffect(() => {
    setText(value.join(' '))
  }, [value])
  return (
    <Input
      id="comic-flow-search-terms"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={(event) => {
        onChange(
          event.target.value
            .split(/[\s,，、]+/)
            .map((term) => term.trim())
            .filter(Boolean)
            .slice(0, 5),
        )
        onBlur()
      }}
      placeholder="打工人 发薪日 周一"
      autoComplete="off"
    />
  )
}

function QaList({ checks, onFix }: { checks: PublishQaCheck[]; onFix?: (node: ComicNodeId) => void }) {
  return (
    <ul className="space-y-1.5">
      {checks.map((item) => {
        const target = item.status !== 'passed' ? qaFixNode(item.id) : null
        return (
          <li
            key={item.id}
            className="flex items-start gap-2 rounded-lg border border-line bg-panel px-2.5 py-2 text-[11px]"
          >
            <span
              className={
                item.status === 'passed'
                  ? 'mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-success'
                  : item.status === 'warn'
                    ? 'mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warn'
                    : 'mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-danger'
              }
            />
            <span className="min-w-0 flex-1">
              <span className="block text-ink">{item.label}</span>
              {item.detail ? <span className="mt-0.5 block text-ink-3">{item.detail}</span> : null}
            </span>
            {target && onFix ? (
              <Button size="sm" variant="ghost" className="shrink-0 px-1.5" onClick={() => onFix(target)}>
                去修复
              </Button>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

export function ComicWorkflowPanel({
  projectId,
  projectName,
  draft,
  loaded,
  active,
  storageBlocked,
  setDraft,
  onFlush,
  onRenameProject,
  onOpenCanvas,
  onOpenPublish,
  onOpenScript,
  onRunningChange,
  focusNode,
  onFocusHandled,
  toolbarLeading,
  toolbarStatus,
}: ComicWorkflowPanelProps) {
  const pushToast = useAppStore((state) => state.pushToast)
  const [selected, setSelected] = useState<ComicNodeId>('source')
  const [run, setRun] = useState<ComicRunMap>({})
  const [url, setUrl] = useState('')
  const [tone, setTone] = useState('保留原笔记的摆烂/丧萌感')
  const [characters, setCharacters] = useState<CharacterCard[]>([])
  const [reading, setReading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [diffOpen, setDiffOpen] = useState(false)
  const [pendingStoryboard, setPendingStoryboard] = useState<StoryboardPage[] | null>(null)
  const report = useStoryboardReviewStore((state) => state.report)
  const reviewStatus = useStoryboardReviewStore((state) => state.status)
  const reviewError = useStoryboardReviewStore((state) => state.error)

  const latest = useRef(draft)
  const runRef = useRef(run)
  const abortRef = useRef<AbortController | null>(null)
  const reviewAbortRef = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      abortRef.current?.abort()
      reviewAbortRef.current?.abort()
    },
    [],
  )

  const activeReport = report && report.projectId === projectId ? report : null
  const reportStale = activeReport ? activeReport.storyboardHash !== storyboardHash(draft.script.storyboard) : false

  useEffect(() => {
    latest.current = draft
  }, [draft])
  useEffect(() => {
    runRef.current = run
  }, [run])

  useEffect(() => {
    if (focusNode) {
      setSelected(focusNode)
      onFocusHandled?.()
    }
  }, [focusNode, onFocusHandled])

  useEffect(() => {
    let active = true
    void listCharacters()
      .then((cards) => {
        if (active) setCharacters(cards.filter((card) => card.archived !== 1))
      })
      .catch((error) => console.warn('[漫画工作流] 读取角色库失败', error))
    return () => {
      active = false
    }
  }, [])

  const apply = useCallback(
    (recipe: (current: ComicDraft) => ComicDraft) => {
      const next = recipe(latest.current)
      latest.current = next
      setDraft(() => next)
    },
    [setDraft],
  )

  const updateScript = useCallback(
    (patch: Partial<Omit<ComicScript, 'stale'>>, mode: 'edit' | 'generated' = 'edit') => {
      apply((current) => ({ ...current, script: patchComicScript(current.script, patch, mode) }))
    },
    [apply],
  )

  const updateDistribution = useCallback(
    (patch: Partial<ComicDistribution>) => {
      apply((current) => ({ ...current, distribution: { ...current.distribution, ...patch } }))
    },
    [apply],
  )

  const nodes = useMemo(() => deriveComicNodes({ draft, run }), [draft, run])
  const activeNode = (nodes.find((node) => node.id === selected) ?? nodes[0]) as (typeof nodes)[number]
  const running = nodes.some((node) => node.status === 'running')
  const textConfigured = isEndpointConfigured(ENDPOINTS.text)
  const imageConfigured = isEndpointConfigured(ENDPOINTS.image)
  const qa = checkPublish(draft, { manualConfirmed: isQaConfirmed(draft) })
  const alternateLanguage: ContentLanguage = draft.contentLanguage === 'zh' ? 'en' : 'zh'
  const alternateDraft = comicDraftForLanguage(draft, alternateLanguage)
  const alternateQa = alternateDraft
    ? checkPublish(alternateDraft, { manualConfirmed: isQaConfirmed(alternateDraft) })
    : null
  const alternateReady = Boolean(alternateDraft && alternateQa?.passed && isQaConfirmed(alternateDraft))

  const switchLanguage = useCallback(
    (next: ContentLanguage) => {
      if (running) {
        pushToast('error', '运行中不能切换生成语言，先停止或等当前节点完成')
        return
      }
      if (next === latest.current.contentLanguage) return
      apply((current) => switchContentLanguage(current, next))
      // 阶段 1 只有一个运行态，切换时清空，避免节点状态串语言。
      setRun({})
      void onFlush()
      pushToast('success', next === 'en' ? '已切换到 English 生成' : '已切换到中文生成')
    },
    [apply, onFlush, pushToast, running],
  )

  const textCtx = (signal: AbortSignal) => {
    if (!textConfigured) throw new AppError({ kind: 'validation', message: '文本端点未配置，请检查 .env' })
    return {
      endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
      model: ENDPOINTS.text.model,
      signal,
      language: latest.current.contentLanguage,
    }
  }

  const handleManualReview = useCallback(async () => {
    if (!projectId || !loaded || storageBlocked || running || reviewStatus !== 'idle') return
    const controller = new AbortController()
    reviewAbortRef.current = controller
    const store = useStoryboardReviewStore.getState()
    store.setStatus('scanning')
    store.setError(null)
    try {
      const script = latest.current.script
      const ctx = textConfigured
        ? {
            endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
            model: ENDPOINTS.text.model,
            signal: controller.signal,
          }
        : null
      const result = await reviewStoryboard(ctx, script, {
        mode: 'manual',
        textConfigured,
        castNames: latest.current.cast.map((member) => member.name),
      })
      useStoryboardReviewStore.getState().setReport({
        projectId,
        storyboardHash: result.storyboardHash,
        issues: result.issues,
        summary: result.summary,
        fixedCount: 0,
        preFixStoryboard: null,
        scannedAt: Date.now(),
        mode: 'manual',
      })
      useStoryboardReviewStore.getState().setError(result.error)
      pushToast(result.error ? 'error' : 'success', `分镜体检：${result.summary}`)
    } catch (cause) {
      if (cause instanceof AppError && cause.kind === 'aborted') return
      const message = messageOf(cause)
      useStoryboardReviewStore.getState().setError(message)
      pushToast('error', message)
    } finally {
      if (reviewAbortRef.current === controller) reviewAbortRef.current = null
      useStoryboardReviewStore.getState().setStatus('idle')
    }
  }, [projectId, loaded, storageBlocked, running, reviewStatus, textConfigured, pushToast])

  const handleRestoreAutoFix = useCallback(() => {
    const currentReport = useStoryboardReviewStore.getState().report
    const restored = currentReport?.preFixStoryboard
    if (!restored) return
    updateScript({ storyboard: restored }, 'edit')
    useStoryboardReviewStore.getState().setReport({
      ...currentReport,
      storyboardHash: storyboardHash(restored),
      fixedCount: 0,
      preFixStoryboard: null,
      summary: '已恢复自动修正前的版本',
    })
    setDiffOpen(false)
    pushToast('success', '已恢复自动修正前的分镜')
  }, [updateScript, pushToast])

  const reviewDiff = useMemo(
    () =>
      activeReport?.preFixStoryboard ? diffStoryboard(activeReport.preFixStoryboard, draft.script.storyboard) : [],
    [activeReport, draft.script.storyboard],
  )
  const reviewSummary = activeReport ? summarizeScan(activeReport.issues) : null

  const runPages = async (signal: AbortSignal, activeProjectId: string) => {
    const current = latest.current
    const total = collectPanelTargets(current).length
    if (total === 0) return
    setRun((previous) => ({
      ...previous,
      pages: {
        status: 'running',
        substep: 'generate',
        done: 0,
        total,
        error: null,
        startedAt: Date.now(),
        hash: null,
      },
    }))

    const result = await runPanelBatch({
      projectId: activeProjectId,
      draft: current,
      signal,
      mode: 'workflow',
      autoSelect: true,
      candidateCount: 1,
      // 一键流程默认不跑视觉评分，避免每格多一次模型调用；手动画布仍按项目设置。
      imageOptions: {
        ...current.imageOptions,
        consistency: { ...current.imageOptions.consistency, mode: 'off' },
      },
      quality: current.quality,
      onProgress: ({ done, total: nextTotal }) =>
        setRun((previous) => ({
          ...previous,
          pages: {
            ...(previous.pages ?? emptyRun()),
            status: 'running',
            substep: 'generate',
            done,
            total: nextTotal,
          },
        })),
      onSelect: async (target, imageId) => {
        apply((currentDraft) => ({
          ...currentDraft,
          pages: currentDraft.pages.map((page) =>
            page.id === target.pageId
              ? {
                  ...page,
                  panels: page.panels.map((panel, slot) =>
                    slot === target.slot ? { ...panel, selectedImageId: imageId, selectedImage: null } : panel,
                  ) as ComicDraft['pages'][number]['panels'],
                }
              : page,
          ),
        }))
        if (!(await onFlush())) {
          throw new AppError({ kind: 'storage', message: '草稿保存失败，已暂停内页生成' })
        }
      },
    })

    if (result.aborted) throw new AppError({ kind: 'aborted', message: '已停止' })
    if (result.failures.length > 0) {
      throw new AppError({
        kind: 'http',
        message: `内页完成 ${result.done}/${result.total}，${result.failures.length} 格失败：${result.failures
          .slice(0, 3)
          .map((item) => `${item.label} ${item.message}`)
          .join('；')}${result.failures.length > 3 ? '…' : ''}`,
      })
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: runPages/textCtx 依赖当前 draft 与端点配置，运行时重新读取。
  const runNode = useCallback(
    async (id: ComicNodeId): Promise<'done' | 'error' | 'aborted' | 'skipped'> => {
      if (!projectId || !loaded || storageBlocked) return 'skipped'
      if (runRef.current[id]?.status === 'running') return 'skipped'
      const controller = new AbortController()
      abortRef.current = controller
      const startedAt = Date.now()
      setRun((previous) => ({
        ...previous,
        [id]: { status: 'running', substep: 'generate', done: null, total: null, error: null, startedAt, hash: null },
      }))

      try {
        const signal = controller.signal
        const current = latest.current
        switch (id) {
          case 'source': {
            setRun((previous) => ({
              ...previous,
              source: { ...(previous.source ?? emptyRun()), status: 'running', substep: 'validate' },
            }))
            if (!current.script.source.trim()) {
              throw new AppError({ kind: 'validation', message: '先粘贴小红书链接或正文' })
            }
            if (!current.cast.some((member) => member.description.trim())) {
              throw new AppError({ kind: 'validation', message: '先选择一个角色卡' })
            }
            break
          }
          case 'brief': {
            if (!current.script.source.trim()) throw new AppError({ kind: 'validation', message: '先填写来源文案' })
            const brief = await generateBrief(textCtx(signal), current.script.source, current.distribution)
            updateScript({ brief }, 'generated')
            break
          }
          case 'beats': {
            if (!current.script.brief) throw new AppError({ kind: 'validation', message: '先生成内容简报' })
            const beats = await generateBeats(textCtx(signal), current.script.source, current.script.brief)
            updateScript({ beats }, 'generated')
            break
          }
          case 'pagePlan': {
            if (current.script.beats.length === 0) throw new AppError({ kind: 'validation', message: '先生成情绪曲线' })
            const pagePlan = await generatePagePlan(textCtx(signal), current.script.beats)
            updateScript({ pagePlan }, 'generated')
            break
          }
          case 'storyboard': {
            if (current.script.pagePlan.length === 0) {
              throw new AppError({ kind: 'validation', message: '先生成页面规划' })
            }
            const storyboard = await generateStoryboard(
              textCtx(signal),
              current.script.source,
              current.script.beats,
              current.script.pagePlan,
              current.cast.map((member) => member.name),
            )
            updateScript({ storyboard }, 'generated')
            const rawHash = storyboardHash(storyboard)

            setRun((previous) => ({
              ...previous,
              storyboard: {
                ...(previous.storyboard ?? emptyRun()),
                status: 'running',
                substep: 'review',
                startedAt,
              },
            }))
            const reviewStore = useStoryboardReviewStore.getState()
            reviewStore.setStatus('scanning')
            reviewStore.setError(null)
            try {
              const review = await reviewStoryboard(
                textConfigured ? textCtx(signal) : null,
                { ...current.script, storyboard },
                {
                  mode: 'auto',
                  textConfigured,
                  castNames: current.cast.map((member) => member.name),
                },
              )
              let applied = review
              if (review.fixedCount > 0) {
                if (storyboardHash(latest.current.script.storyboard) === rawHash) {
                  updateScript({ storyboard: review.storyboard }, 'generated')
                } else {
                  applied = {
                    ...review,
                    storyboard,
                    fixedCount: 0,
                    preFixStoryboard: null,
                    storyboardHash: rawHash,
                    error: review.error ?? '分镜已改动，已跳过自动修正',
                  }
                }
              }
              useStoryboardReviewStore.getState().setReport({
                projectId,
                storyboardHash: applied.storyboardHash,
                issues: applied.issues,
                summary: applied.summary,
                fixedCount: applied.fixedCount,
                preFixStoryboard: applied.preFixStoryboard,
                scannedAt: Date.now(),
                mode: 'auto',
              })
              useStoryboardReviewStore.getState().setError(applied.error)
              const toast = `分镜体检：${applied.summary}${
                applied.fixedCount > 0 ? ` · 已修正 ${applied.fixedCount} 格` : ''
              }`
              pushToast(applied.error ? 'error' : 'success', toast.length > 160 ? `${toast.slice(0, 160)}…` : toast)
            } catch (cause) {
              if (cause instanceof AppError && cause.kind === 'aborted') throw cause
              useStoryboardReviewStore.getState().setError(messageOf(cause))
            } finally {
              useStoryboardReviewStore.getState().setStatus('idle')
            }
            break
          }
          case 'publishMeta': {
            if (current.script.storyboard.length === 0) {
              throw new AppError({ kind: 'validation', message: '先生成分镜' })
            }
            const meta = await generatePublishMeta(textCtx(signal), {
              source: current.script.source,
              note: current.note,
              brief: current.script.brief,
              beats: current.script.beats,
              storyboard: current.script.storyboard,
              tone,
              distribution: current.distribution,
            })
            apply((currentDraft) => ({
              ...currentDraft,
              publish: { ...currentDraft.publish, ...meta, generatedAt: Date.now() },
            }))
            if (!projectName.trim() || projectName === '未命名项目') {
              try {
                await onRenameProject(meta.title)
              } catch (error) {
                pushToast('error', messageOf(error))
              }
            }
            break
          }
          case 'cover': {
            if (!imageConfigured) throw new AppError({ kind: 'validation', message: '图片端点未配置' })
            const result = await generateCover({ projectId, draft: current, signal })
            apply((currentDraft) => ({
              ...currentDraft,
              publish: { ...currentDraft.publish, coverImageId: result.record.id, generatedAt: Date.now() },
            }))
            break
          }
          case 'pages': {
            if (!imageConfigured) throw new AppError({ kind: 'validation', message: '图片端点未配置' })
            const storyboard = current.script.storyboard
            if (storyboard.length === 0) {
              throw new AppError({ kind: 'validation', message: '先生成分镜并确认' })
            }
            if (current.script.storyboardReviewedHash !== storyboardHash(storyboard)) {
              setSelected('storyboard')
              throw new AppError({ kind: 'validation', message: '分镜还没有确认，先在分镜节点确认' })
            }
            if (current.script.stale?.storyboard) {
              setSelected('storyboard')
              throw new AppError({ kind: 'validation', message: '分镜上游还有待复核内容，先处理再生成内页' })
            }
            const applyDiff = storyboardApplyDiff(storyboard, current.pages)
            if (applyDiff.removedPages.length > 0 || applyDiff.movedPages > 0) {
              setSelected('storyboard')
              throw new AppError({
                kind: 'validation',
                message: '分镜与画布不一致，先在分镜节点确认应用，避免移除已选图',
              })
            }
            if (storyboard.length > 0) {
              const currentReport = useStoryboardReviewStore.getState().report
              const hash = storyboardHash(current.script.storyboard)
              if (!currentReport || currentReport.projectId !== projectId || currentReport.storyboardHash !== hash) {
                setRun((previous) => ({
                  ...previous,
                  pages: { ...(previous.pages ?? emptyRun()), status: 'running', substep: 'plan', startedAt },
                }))
                useStoryboardReviewStore.getState().setStatus('scanning')
                try {
                  const review = await reviewStoryboard(textConfigured ? textCtx(signal) : null, current.script, {
                    mode: 'pre-page',
                    textConfigured,
                    castNames: current.cast.map((member) => member.name),
                  })
                  if (projectId) {
                    useStoryboardReviewStore.getState().setReport({
                      projectId,
                      storyboardHash: review.storyboardHash,
                      issues: review.issues,
                      summary: review.summary,
                      fixedCount: 0,
                      preFixStoryboard: null,
                      scannedAt: Date.now(),
                      mode: 'pre-page',
                    })
                  }
                  useStoryboardReviewStore.getState().setError(review.error)
                } catch (cause) {
                  if (cause instanceof AppError && cause.kind === 'aborted') throw cause
                  const message = messageOf(cause)
                  useStoryboardReviewStore.getState().setError(message)
                  pushToast('error', `分镜体检失败，已跳过，不影响生图：${message}`)
                } finally {
                  useStoryboardReviewStore.getState().setStatus('idle')
                }
              }
              const pages = pagesFromStoryboard(current.script.storyboard, current.pages)
              apply((currentDraft) => ({ ...currentDraft, pages }))
            }
            await runPages(signal, projectId)
            break
          }
          case 'layout': {
            setRun((previous) => ({
              ...previous,
              layout: { ...(previous.layout ?? emptyRun()), status: 'running', substep: 'render' },
            }))
            if (!current.pages.every((page) => page.panels.every((panel) => panelHasStoredImage(panel)))) {
              throw new AppError({ kind: 'validation', message: '还有画格没有选图，先完成内页生成' })
            }
            const verified = await verifyComicPages(current, current.titleFont, {
              onProgress: (done, total) =>
                setRun((previous) => ({
                  ...previous,
                  layout: { ...(previous.layout ?? emptyRun()), status: 'running', substep: 'render', done, total },
                })),
            })
            if (verified.missing.length > 0) {
              throw new AppError({
                kind: 'validation',
                message: `第 ${verified.missing.join('、')} 页缺图或图片无法读取`,
              })
            }
            setRun((previous) => ({
              ...previous,
              layout: {
                ...(previous.layout ?? emptyRun()),
                status: 'running',
                substep: 'render',
                done: verified.rendered,
                total: current.pages.length,
                hash: comicContentHash(current),
              },
            }))
            break
          }
          case 'qa': {
            setRun((previous) => ({
              ...previous,
              qa: { ...(previous.qa ?? emptyRun()), status: 'running', substep: 'rules' },
            }))
            if (!current.pages.every((page) => page.panels.every((panel) => panelHasStoredImage(panel)))) {
              throw new AppError({ kind: 'validation', message: '还有画格没有选图，先完成内页生成' })
            }
            const verified = await verifyComicPages(current, current.titleFont)
            if (verified.missing.length > 0) {
              throw new AppError({
                kind: 'validation',
                message: `第 ${verified.missing.join('、')} 页缺图或图片无法读取`,
              })
            }
            const result = checkPublish(current, { manualConfirmed: isQaConfirmed(current) })
            if (result.blockers.length > 0) {
              throw new AppError({
                kind: 'validation',
                message: `发布检查未通过：${result.blockers.map((item) => item.label).join('、')}`,
              })
            }
            break
          }
          case 'export':
          case 'done':
            break
        }

        setRun((previous) => ({
          ...previous,
          [id]: { ...(previous[id] ?? emptyRun()), status: 'done', substep: null, error: null },
        }))
        if (!(await onFlush())) throw new AppError({ kind: 'storage', message: '草稿保存失败' })
        return 'done'
      } catch (error) {
        const aborted = error instanceof AppError && error.kind === 'aborted'
        const detail = error instanceof AppError && error.detail ? `\n${error.detail}` : ''
        setRun((previous) => ({
          ...previous,
          [id]: {
            ...(previous[id] ?? emptyRun()),
            status: aborted ? 'aborted' : 'error',
            error: `${messageOf(error)}${detail}`,
          },
        }))
        if (!aborted) {
          const toast = messageOf(error)
          pushToast('error', toast.length > 160 ? `${toast.slice(0, 160)}…` : toast)
        }
        return aborted ? 'aborted' : 'error'
      } finally {
        if (abortRef.current === controller) abortRef.current = null
      }
    },
    [
      projectId,
      projectName,
      loaded,
      storageBlocked,
      imageConfigured,
      tone,
      apply,
      onFlush,
      onRenameProject,
      pushToast,
      textConfigured,
      updateScript,
    ],
  )

  const runAll = useCallback(async () => {
    if (!projectId || !loaded || storageBlocked) return
    if (Object.values(runRef.current).some((item) => item?.status === 'running')) return
    for (const id of COMIC_NODE_IDS) {
      if (id === 'export' || id === 'done') {
        setSelected(id)
        return
      }
      const hasData = comicNodeHasData(id, latest.current, runRef.current)
      if (hasData && comicNodeStale(id, latest.current)) {
        setSelected(id)
        return
      }
      if (hasData) {
        if (comicNodeNeedsReview(id, latest.current)) {
          setSelected(id)
          return
        }
        continue
      }
      if (!comicNodeRunnable(id, latest.current)) {
        setSelected(id)
        return
      }
      const result = await runNode(id)
      if (result !== 'done') {
        setSelected(id)
        return
      }
      if (id !== 'layout' && !comicNodeHasData(id, latest.current, runRef.current)) {
        setSelected(id)
        return
      }
      if (isReviewNode(id)) {
        setSelected(id)
        return
      }
    }
  }, [projectId, loaded, storageBlocked, runNode])

  const stop = useCallback(() => {
    abortRef.current?.abort()
    reviewAbortRef.current?.abort()
  }, [])

  useEffect(() => {
    onRunningChange?.(running, stop)
  }, [running, onRunningChange, stop])

  const applyStoryboard = useCallback(
    (storyboard: StoryboardPage[]) => {
      const hash = storyboardHash(storyboard)
      apply((current) => ({
        ...current,
        pages: pagesFromStoryboard(storyboard, current.pages),
        script: { ...confirmScriptStep(current.script, 'storyboard'), storyboardReviewedHash: hash },
      }))
      setPendingStoryboard(null)
      setSelected('storyboard')
    },
    [apply],
  )

  const confirmNode = useCallback(
    (id: ComicNodeId) => {
      if (id === 'storyboard' && latest.current.script.storyboard.length > 0) {
        const storyboard = latest.current.script.storyboard
        if (
          comicNodeStale('storyboard', latest.current) &&
          !canConfirmScriptStep(latest.current.script, 'storyboard')
        ) {
          pushToast('error', '上游步骤还有待复核内容，先处理上游再确认分镜')
          return
        }
        const diff = storyboardApplyDiff(storyboard, latest.current.pages)
        if (diff.removedPages.length > 0 || diff.movedPages > 0) {
          setPendingStoryboard(storyboard)
          setSelected(id)
          return
        }
        applyStoryboard(storyboard)
        return
      }
      if (id === 'qa') {
        apply((current) => ({
          ...current,
          publish: {
            ...current.publish,
            qaConfirmedAt: Date.now(),
            qaConfirmedHash: comicContentHash(current),
          },
        }))
        setSelected(id)
        return
      }
      if (comicNodeStale(id, latest.current)) {
        apply((current) => ({
          ...current,
          script: confirmScriptStep(current.script, id as 'brief' | 'beats' | 'pagePlan' | 'storyboard'),
        }))
      }
      setSelected(id)
    },
    [apply, applyStoryboard, pushToast],
  )

  const retryFailed = useCallback(() => {
    const failed = COMIC_NODE_IDS.find((id) => runRef.current[id]?.status === 'error')
    if (!failed) return
    setSelected(failed)
    void runNode(failed)
  }, [runNode])

  const reset = useCallback(() => {
    abortRef.current?.abort()
    setRun({})
    setSelected('source')
    pushToast('success', '流程状态已重置，草稿内容保留')
  }, [pushToast])

  const readNote = useCallback(async () => {
    if (!url.trim()) {
      pushToast('error', '先粘贴小红书链接')
      return
    }
    setReading(true)
    try {
      const extracted = await extractXhsNote(url.trim())
      const nextNote = { title: extracted.title, desc: extracted.desc, tags: extracted.tags }
      apply((current) => ({
        ...current,
        note: nextNote,
        script: patchComicScript(current.script, { source: extracted.desc || extracted.title }, 'edit'),
      }))
      void onFlush()
      pushToast('success', `已读取《${extracted.title || '未命名笔记'}》`)
    } catch (error) {
      pushToast('error', messageOf(error))
    } finally {
      setReading(false)
    }
  }, [apply, onFlush, pushToast, url])

  const selectCharacter = useCallback(
    (cardId: string) => {
      const card = characters.find((item) => item.id === cardId)
      if (!card) return
      const cast = castFromCharacterCard(card, createComicId('cast'))
      apply((current) => ({
        ...current,
        cast: current.cast.length === 0 ? [cast] : [cast, ...current.cast.slice(1)],
        style: current.style.trim() ? current.style : card.style.trim() || current.style,
      }))
      void onFlush()
    },
    [apply, characters, onFlush],
  )

  const handleExport = useCallback(async () => {
    if (!projectId || exporting) return
    setExporting(true)
    try {
      const exportedDraft = latest.current
      const result = await downloadXhsPackage(exportedDraft, exportedDraft.titleFont)
      const exportedHash = comicContentHash(exportedDraft)
      apply((current) => ({
        ...current,
        publish: { ...current.publish, exportedAt: result.exportedAt, exportedHash },
      }))
      pushToast('success', `已导出 ${result.exported} 页小红书发布包`)
    } catch (error) {
      pushToast('error', messageOf(error))
    } finally {
      setExporting(false)
    }
  }, [apply, exporting, projectId, pushToast])

  const handleExportBoth = useCallback(async () => {
    if (!projectId || exporting) return
    setExporting(true)
    try {
      const exportedDraft = latest.current
      const packages = await downloadXhsPackages(exportedDraft)
      apply((current) => {
        let next = current
        for (const { language, result } of packages) {
          const target = comicDraftForLanguage(next, language) ?? next
          next = patchDraftPublish(next, language, {
            exportedAt: result.exportedAt,
            exportedHash: comicContentHash(target),
          })
        }
        return next
      })
      pushToast(
        'success',
        `已导出 ${packages.length} 个语言包：${packages
          .map((item) => (item.language === 'en' ? '英文' : '中文'))
          .join('、')}`,
      )
    } catch (error) {
      pushToast('error', messageOf(error))
    } finally {
      setExporting(false)
    }
  }, [apply, exporting, projectId, pushToast])

  const hasSelectedData = comicNodeHasData(selected, draft, run)
  const canResolveStale =
    comicNodeStale(selected, draft) &&
    canConfirmScriptStep(draft.script, selected as 'brief' | 'beats' | 'pagePlan' | 'storyboard')
  const canConfirmSelected = comicNodeNeedsReview(selected, draft) || canResolveStale
  const canRunSelected =
    loaded &&
    !storageBlocked &&
    !running &&
    activeNode.status !== 'idle' &&
    selected !== 'export' &&
    selected !== 'done'
  const selectedMeta = COMIC_STATUS_META[activeNode.status]
  const completedSubsteps = activeNode.substeps.filter(
    (substep) => substep.status === 'success' || substep.status === 'skipped',
  ).length

  const renderBody = () => {
    switch (selected) {
      case 'source':
        return (
          <div className="space-y-4">
            <Field label="角色卡" htmlFor="comic-flow-character">
              <Select
                id="comic-flow-character"
                value={draft.cast[0]?.cardId ?? ''}
                onChange={(event) => selectCharacter(event.target.value)}
              >
                <option value="">选择角色卡…</option>
                {characters.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="小红书链接"
              htmlFor="comic-flow-url"
              hint={
                draft.note ? `已读取：${draft.note.title || '未命名'} · ${draft.note.tags.length} 个标签` : undefined
              }
            >
              <div className="flex gap-2">
                <Input
                  id="comic-flow-url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://xhslink.cn/..."
                  className="min-w-0 flex-1"
                  autoComplete="off"
                />
                <Button size="sm" variant="secondary" loading={reading} onClick={() => void readNote()}>
                  读取
                </Button>
              </div>
            </Field>

            <Field label="正文 / 文案" htmlFor="comic-flow-source">
              <Textarea
                id="comic-flow-source"
                className="min-h-36 text-[13px]"
                maxLength={MAX_SCRIPT_SOURCE}
                value={draft.script.source}
                onChange={(event) => updateScript({ source: event.target.value })}
                onBlur={() => void onFlush()}
                placeholder="粘贴小红书正文，或从链接读取…"
              />
            </Field>

            <Field label="发布文案语气" htmlFor="comic-flow-tone">
              <Select id="comic-flow-tone" value={tone} onChange={(event) => setTone(event.target.value)}>
                <option value="保留原笔记的摆烂/丧萌感">保留原味</option>
                <option value="更丧、更自嘲">更丧</option>
                <option value="更暖、更治愈">更暖</option>
                <option value="更犀利、更有反转">更犀利</option>
              </Select>
            </Field>

            <div className="space-y-3 rounded-lg border border-line bg-subtle/30 p-2.5">
              <div>
                <p className="text-[11px] font-medium text-ink">分发设置</p>
                <p className="mt-0.5 text-[10px] leading-4 text-ink-3">
                  标题会带人群/场景词，标签按 2 个大词 + 3 个场景词 + 2 个长尾词生成。
                </p>
              </div>
              <Field label="账号定位" htmlFor="comic-flow-persona">
                <Input
                  id="comic-flow-persona"
                  value={draft.distribution.persona}
                  maxLength={120}
                  onChange={(event) => updateDistribution({ persona: event.target.value })}
                  onBlur={() => void onFlush()}
                  placeholder="例如：AI 开发者的打工人情感漫画"
                  autoComplete="off"
                />
              </Field>
              <Field label="目标人群" htmlFor="comic-flow-audience">
                <Input
                  id="comic-flow-audience"
                  value={draft.distribution.audience}
                  maxLength={200}
                  onChange={(event) => updateDistribution({ audience: event.target.value })}
                  onBlur={() => void onFlush()}
                  placeholder="例如：25-35 岁互联网打工人"
                  autoComplete="off"
                />
              </Field>
              <Field label="目标搜索词" hint="空格或逗号分隔，最多 5 个">
                <SearchTermsInput
                  value={draft.distribution.searchTerms}
                  onChange={(searchTerms) => updateDistribution({ searchTerms })}
                  onBlur={() => void onFlush()}
                />
              </Field>
              <Field label="结尾互动问题" htmlFor="comic-flow-interaction">
                <Input
                  id="comic-flow-interaction"
                  value={draft.distribution.interactionPrompt}
                  maxLength={120}
                  onChange={(event) => updateDistribution({ interactionPrompt: event.target.value })}
                  onBlur={() => void onFlush()}
                  placeholder="例如：你最近一次想摆烂是什么时候？"
                  autoComplete="off"
                />
              </Field>
            </div>
          </div>
        )
      case 'brief':
        return activeNode.substeps.every((substep) => substep.status !== 'success') ? (
          <p className="text-xs text-ink-3">还没有内容简报，点下方“运行本步”。</p>
        ) : draft.script.brief ? (
          <BriefEditor brief={draft.script.brief} onChange={(brief) => updateScript({ brief })} />
        ) : null
      case 'beats':
        return draft.script.beats.length > 0 ? (
          <BeatsEditor beats={draft.script.beats} onChange={(beats) => updateScript({ beats })} />
        ) : (
          <p className="text-xs text-ink-3">还没有情绪曲线，点下方“运行本步”。</p>
        )
      case 'pagePlan':
        return draft.script.pagePlan.length > 0 ? (
          <PagePlanEditor
            pages={draft.script.pagePlan}
            beats={draft.script.beats}
            onChange={(pagePlan) => updateScript({ pagePlan })}
          />
        ) : (
          <p className="text-xs text-ink-3">还没有页面规划，点下方“运行本步”；页数由模型决定。</p>
        )
      case 'storyboard':
        return draft.script.storyboard.length > 0 ? (
          <div className="space-y-2">
            <Button size="sm" variant="secondary" onClick={onOpenScript}>
              打开完整脚本编辑器
            </Button>
            <StoryboardEditor
              storyboard={draft.script.storyboard}
              pagePlan={draft.script.pagePlan}
              onChange={(storyboard) => updateScript({ storyboard })}
            />
          </div>
        ) : (
          <p className="text-xs text-ink-3">还没有分镜，点下方“运行本步”；生成后先核对动作和表情。</p>
        )
      case 'publishMeta': {
        const limits = publishLimits(draft.contentLanguage)
        return (
          <div className="space-y-3">
            <div>
              <label htmlFor="comic-flow-title" className="text-[11px] font-medium text-ink-2">
                标题（{draft.publish.title.length}/{limits.title}）
              </label>
              <Input
                id="comic-flow-title"
                className="mt-1"
                maxLength={limits.title}
                value={draft.publish.title}
                onChange={(event) =>
                  apply((current) => ({ ...current, publish: { ...current.publish, title: event.target.value } }))
                }
                placeholder="小红书标题"
              />
            </div>
            <div>
              <label htmlFor="comic-flow-caption" className="text-[11px] font-medium text-ink-2">
                正文（{draft.publish.caption.length}/{limits.caption}）
              </label>
              <Textarea
                id="comic-flow-caption"
                className="mt-1 min-h-32 text-xs"
                maxLength={limits.caption}
                value={draft.publish.caption}
                onChange={(event) =>
                  apply((current) => ({ ...current, publish: { ...current.publish, caption: event.target.value } }))
                }
                placeholder="小红书正文"
              />
            </div>
            <div>
              <label htmlFor="comic-flow-tags" className="text-[11px] font-medium text-ink-2">
                标签（{draft.publish.tags.length}/{MAX_NOTE_TAGS}）
              </label>
              <Input
                id="comic-flow-tags"
                className="mt-1"
                value={draft.publish.tags.join(' ')}
                onChange={(event) =>
                  apply((current) => ({
                    ...current,
                    publish: {
                      ...current.publish,
                      tags: event.target.value
                        .split(/[\s,，]+/)
                        .map((tag) => tag.trim().replace(/^#+/, ''))
                        .filter(Boolean)
                        .slice(0, MAX_NOTE_TAGS),
                    },
                  }))
                }
                placeholder="古风 摆烂 治愈"
              />
            </div>
            <Button size="sm" variant="secondary" onClick={onOpenPublish}>
              打开发布页
            </Button>
          </div>
        )
      }
      case 'cover':
        return (
          <div className="space-y-3">
            <CoverPreview imageId={draft.publish.coverImageId} />
            <p className="text-[11px] text-ink-3">封面是独立 3:4 主视觉，标题会在导出时叠加在顶部。</p>
          </div>
        )
      case 'pages':
        return (
          <div className="space-y-3">
            {activeReport && !reportStale && activeReport.issues.length > 0 ? (
              <div className="rounded-lg border border-warn/30 bg-warn-soft/35 px-2.5 py-2 text-[11px] leading-4 text-ink-2">
                分镜体检：{reviewSummary?.text ?? activeReport.summary}，不影响生图。
                <button
                  type="button"
                  className="ml-1 cursor-pointer text-accent hover:underline"
                  onClick={() => setSelected('storyboard')}
                >
                  查看体检
                </button>
              </div>
            ) : null}
            {draft.pages.map((page, pageIndex) => (
              <div key={page.id} className="rounded-lg border border-line bg-panel p-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-ink">第 {pageIndex + 1} 页</span>
                  <span className="text-[10px] text-ink-3">
                    {page.panels.filter((panel) => panel.selectedImageId).length}/2
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {page.panels.map((panel, slot) => (
                    <PanelThumb
                      key={`${page.id}-${SLOT_KEYS[slot] ?? 'panel'}`}
                      imageId={panel.selectedImageId}
                      label={`P${pageIndex + 1}-${slot + 1} ${panel.title || '未填标题'}`}
                    />
                  ))}
                </div>
              </div>
            ))}
            <Button size="sm" variant="secondary" onClick={() => onOpenCanvas(draft.pages[0]?.id)}>
              打开分镜画布
            </Button>
          </div>
        )
      case 'layout':
        return (
          <div className="space-y-3">
            <p className="text-[11px] text-ink-3">成页 1080×1440，上下两格，标题由页面渲染器叠加。</p>
            <div className="space-y-1.5">
              {draft.pages.map((page, index) => {
                const ready = page.panels.every((panel) => Boolean(panel.selectedImageId))
                return (
                  <div
                    key={page.id}
                    className="flex items-center justify-between rounded-lg border border-line px-2.5 py-2 text-[11px]"
                  >
                    <span>第 {index + 1} 页</span>
                    <Badge tone={ready ? 'success' : 'muted'}>{ready ? '可成页' : '缺图'}</Badge>
                  </div>
                )
              })}
            </div>
            <Button size="sm" variant="secondary" onClick={() => onOpenCanvas(draft.pages[0]?.id)}>
              打开画布核对排版
            </Button>
          </div>
        )
      case 'qa':
        return (
          <div className="space-y-3">
            <QaList checks={qa.checks} onFix={setSelected} />
            <Button size="sm" variant="secondary" onClick={onOpenPublish}>
              打开发布页修复
            </Button>
          </div>
        )
      case 'export':
        return (
          <div className="space-y-3">
            <div className="rounded-lg border border-line bg-panel p-2.5 text-[11px]">
              <p className="font-medium text-ink">发布包内容</p>
              <ul className="mt-1.5 space-y-1 text-ink-3">
                <li>cover.png</li>
                <li>01.png … {String(draft.pages.length).padStart(2, '0')}.png</li>
                <li>title.txt / caption.txt / tags.txt</li>
                <li>publish.json / qa.json / manifest.json</li>
              </ul>
            </div>
            <Button
              size="sm"
              variant="primary"
              loading={exporting}
              onClick={() => void handleExport()}
              disabled={!qa.passed || !isQaConfirmed(draft)}
            >
              导出发布包
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={exporting}
              onClick={() => void handleExportBoth()}
              disabled={!qa.passed || !isQaConfirmed(draft) || !alternateReady}
            >
              导出双语包
            </Button>
            {!qa.passed ? <p className="text-[11px] text-danger">先修复发布检查的阻断项。</p> : null}
            {!alternateReady ? (
              <p className="text-[11px] text-ink-3">
                {alternateDraft
                  ? `${alternateLanguage === 'en' ? '英文' : '中文'}版还没有通过发布检查。`
                  : `${alternateLanguage === 'en' ? '英文' : '中文'}版还没有内容，先切换语言生成一套。`}
              </p>
            ) : null}
          </div>
        )
      case 'done':
        return (
          <div className="space-y-3">
            <p className="text-xs text-ink-2">流程完成。下面汇总项目的全部文字信息，可整段复制。</p>
            <Button
              size="sm"
              variant="primary"
              onClick={onOpenPublish}
              leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
            >
              打开发布页
            </Button>
            <ComicDoneInfo draft={draft} projectName={projectName} />
          </div>
        )
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-line bg-panel/80 px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">漫画工作流</h2>
            <Badge tone="accent">节点流程</Badge>
            <div
              className={`inline-flex items-center rounded-lg border border-line bg-panel p-0.5 ${
                running ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              {CONTENT_LANGUAGES.map((language) => (
                <button
                  key={language}
                  type="button"
                  disabled={!loaded || storageBlocked}
                  aria-pressed={draft.contentLanguage === language}
                  onClick={() => switchLanguage(language)}
                  className={
                    draft.contentLanguage === language
                      ? 'cursor-pointer rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent disabled:cursor-not-allowed'
                      : 'cursor-pointer rounded-md px-2 py-0.5 text-[11px] text-ink-3 hover:bg-hover hover:text-ink disabled:cursor-not-allowed'
                  }
                >
                  {language === 'zh' ? '中文' : 'English'}
                </button>
              ))}
            </div>
            {!textConfigured ? <Badge tone="warn">文本模型未配置</Badge> : null}
            {!imageConfigured ? <Badge tone="warn">图片端点未配置</Badge> : null}
            {storageBlocked ? <Badge tone="danger">草稿保存失败</Badge> : null}
          </div>
          <p className="mt-0.5 hidden text-[11px] text-ink-3 sm:block">
            角色卡 + 链接/文案，按节点推进；点节点查看子步骤、编辑和确认。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toolbarLeading}
          {running ? (
            <Button size="sm" onClick={stop} leftIcon={<Square className="h-3.5 w-3.5" />}>
              停止
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              onClick={() => void runAll()}
              disabled={!loaded || storageBlocked}
              leftIcon={<Play className="h-3.5 w-3.5" />}
            >
              一键运行
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={retryFailed}
            disabled={running}
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            重试失败节点
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onOpenCanvas(draft.pages[0]?.id)}>
            打开分镜画布
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenPublish}>
            打开发布页
          </Button>
          <Button size="sm" variant="ghost" onClick={reset} disabled={running}>
            重置流程状态
          </Button>
          {toolbarStatus}
        </div>
      </header>

      <div data-app-scroll className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="relative h-[440px] min-h-0 min-w-0 shrink-0 border-b border-line lg:h-auto lg:flex-1 lg:border-b-0">
          <ComicWorkflowCanvas nodes={nodes} selectedId={selected} onSelect={setSelected} active={active} />
        </div>
        <aside className="min-h-0 bg-panel/60 lg:w-[390px] lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-line">
          <div className="sticky top-0 z-10">
            <WorkflowInspectorHeader
              index={activeNode.definition.index}
              title={activeNode.definition.title}
              icon={activeNode.definition.icon}
              status={activeNode.status}
              statusLabel={selectedMeta.label}
              hint={activeNode.definition.hint}
              meta={activeNode.status === 'running' ? <Elapsed startedAt={activeNode.startedAt} /> : null}
            />
          </div>

          {activeNode.error ? (
            <div className="mx-4 mt-3 flex gap-2 rounded-xl border border-danger/30 bg-danger-soft/50 px-3 py-2.5">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
              <p className="max-h-36 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-danger">
                {activeNode.error}
              </p>
            </div>
          ) : null}

          <div className="space-y-5 p-4">
            {activeNode.substeps.length > 0 ? (
              <WorkflowInspectorSection title="子步骤" meta={`${completedSubsteps}/${activeNode.substeps.length}`}>
                <SubstepTimeline
                  items={activeNode.substeps.map((substep) => ({
                    id: substep.id,
                    label: substep.label,
                    status: substep.status,
                    done: substep.done,
                    total: substep.total,
                  }))}
                />
              </WorkflowInspectorSection>
            ) : null}

            {selected === 'storyboard' ? (
              <WorkflowInspectorSection
                title="自动体检"
                action={
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={reviewStatus === 'scanning'}
                    disabled={
                      !loaded ||
                      storageBlocked ||
                      running ||
                      reviewStatus !== 'idle' ||
                      draft.script.storyboard.length === 0
                    }
                    onClick={() => void handleManualReview()}
                    leftIcon={<RefreshCw className="h-3 w-3" />}
                  >
                    {activeReport ? '重新体检' : '开始体检'}
                  </Button>
                }
              >
                {!textConfigured ? (
                  <p className="text-[10px] leading-4 text-ink-3">文本端点未配置，只做规则检查。</p>
                ) : null}

                {!activeReport ? (
                  <p className="text-[11px] leading-5 text-ink-3">
                    生成分镜后会自动体检并修正一次表演字段；也可以现在按规则检查一次。
                  </p>
                ) : reportStale ? (
                  <div className="rounded-lg border border-warn/30 bg-warn-soft/40 px-3 py-2 text-[11px] leading-4 text-ink-2">
                    分镜已修改，上次体检结果已过期，建议重新体检。
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-[11px] leading-5 text-ink-2">{activeReport.summary}</p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeReport.fixedCount > 0 ? (
                        <Badge tone="success">已修正 {activeReport.fixedCount} 格</Badge>
                      ) : null}
                      {reviewSummary && reviewSummary.errors > 0 ? (
                        <Badge tone="danger">{reviewSummary.errors} 个阻断</Badge>
                      ) : null}
                      {reviewSummary && reviewSummary.fixes > 0 ? (
                        <Badge tone="accent">
                          {activeReport.fixedCount > 0
                            ? `修正前 ${reviewSummary.fixes} 项`
                            : `${reviewSummary.fixes} 项可修正`}
                        </Badge>
                      ) : null}
                      {reviewSummary && reviewSummary.warnings > 0 ? (
                        <Badge tone="warn">{reviewSummary.warnings} 项提醒</Badge>
                      ) : null}
                      {activeReport.mode === 'pre-page' ? <Badge tone="muted">生图前检查</Badge> : null}
                    </div>

                    {activeReport.fixedCount > 0 ? (
                      <p className="rounded-lg border border-success/20 bg-success-soft/25 px-2.5 py-2 text-[10px] leading-4 text-ink-2">
                        已自动修正 {activeReport.fixedCount} 格；下面是修正前发现的问题，可查看差异或重新体检复核。
                      </p>
                    ) : null}

                    {activeReport.preFixStoryboard || activeReport.fixedCount > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setDiffOpen(true)}>
                          查看差异
                        </Button>
                        {activeReport.preFixStoryboard ? (
                          <Button size="sm" variant="ghost" onClick={handleRestoreAutoFix}>
                            恢复自动修正
                          </Button>
                        ) : null}
                      </div>
                    ) : null}

                    {reviewError ? (
                      <p className="rounded-lg border border-danger/30 bg-danger-soft/45 px-2.5 py-2 text-[10px] leading-4 text-danger">
                        {reviewError}
                      </p>
                    ) : null}

                    {activeReport.issues.length > 0 ? (
                      <ul className="space-y-1.5">
                        {activeReport.issues.slice(0, 8).map((issue) => {
                          const severity = REVIEW_SEVERITY[issue.severity]
                          return (
                            <li key={issue.id} className="rounded-lg border border-line bg-subtle/35 px-2.5 py-2">
                              <div className="flex items-center gap-1.5">
                                <Badge tone={severity.tone}>{severity.label}</Badge>
                                <span className="text-[10px] text-ink-3">
                                  {issueLocation(issue, draft.script.storyboard)}
                                </span>
                                {issue.field ? (
                                  <span className="text-[10px] text-ink-3">· {REVIEW_FIELD_LABEL[issue.field]}</span>
                                ) : null}
                              </div>
                              <p className="mt-1 text-[11px] leading-4 text-ink-2">{issueMessage(issue)}</p>
                              {issue.suggestion ? (
                                <p className="mt-0.5 text-[10px] leading-4 text-ink-3">建议：{issue.suggestion}</p>
                              ) : null}
                            </li>
                          )
                        })}
                        {activeReport.issues.length > 8 ? (
                          <li className="text-[10px] text-ink-3">还有 {activeReport.issues.length - 8} 项…</li>
                        ) : null}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-success">未发现问题。</p>
                    )}
                  </div>
                )}
              </WorkflowInspectorSection>
            ) : null}

            <WorkflowInspectorSection title={BODY_TITLE[selected]} bordered>
              {renderBody()}
            </WorkflowInspectorSection>
          </div>

          <div className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t border-line bg-panel/95 px-4 py-3 shadow-[0_-10px_24px_-20px_rgba(0,0,0,0.9)] backdrop-blur">
            {selected !== 'export' && selected !== 'done' ? (
              <Button
                size="sm"
                variant="primary"
                className="flex-1"
                onClick={() => void runNode(selected)}
                disabled={!canRunSelected}
                leftIcon={hasSelectedData ? <RotateCcw className="h-3.5 w-3.5" /> : <Wand2 className="h-3.5 w-3.5" />}
              >
                {selected === 'source' ? '保存并检查' : hasSelectedData ? '重新生成' : '运行本步'}
              </Button>
            ) : null}
            {canConfirmSelected ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => confirmNode(selected)}
                leftIcon={<Check className="h-3.5 w-3.5" />}
              >
                {comicNodeNeedsReview(selected, draft) ? '确认并继续' : '确认保留现稿'}
              </Button>
            ) : null}
            {selected === 'export' ? (
              <Button
                size="sm"
                variant="primary"
                className="flex-1"
                loading={exporting}
                onClick={() => void handleExport()}
                disabled={!qa.passed || !isQaConfirmed(draft)}
              >
                导出发布包
              </Button>
            ) : null}
            {selected === 'source' ? (
              <Button
                size="sm"
                variant="secondary"
                loading={reading}
                onClick={() => void readNote()}
                disabled={!url.trim()}
              >
                读取链接
              </Button>
            ) : null}
          </div>
        </aside>
      </div>

      <Modal
        open={diffOpen}
        onClose={() => setDiffOpen(false)}
        title="自动修正差异"
        description="只显示自动修正前后不同的字段；标题和场景不会被自动修改。"
      >
        {reviewDiff.length === 0 ? (
          <p className="text-xs text-ink-3">没有差异。</p>
        ) : (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {reviewDiff.map((item) => (
              <div
                key={`${item.pageId}-${item.slot}-${item.field}`}
                className="rounded-lg border border-line bg-subtle/35 px-2.5 py-2"
              >
                <div className="flex items-center gap-1.5 text-[10px] text-ink-3">
                  <span>{panelLocation(item.pageId, item.slot, draft.script.storyboard)}</span>
                  <span>· {REVIEW_FIELD_LABEL[item.field]}</span>
                </div>
                <p className="mt-1 text-[11px] leading-4 text-ink-3 line-through">{item.before || '（空）'}</p>
                <p className="text-[11px] leading-4 text-success">{item.after || '（空）'}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <StoryboardApplyDialog
        open={pendingStoryboard !== null}
        pages={draft.pages}
        storyboard={pendingStoryboard ?? []}
        onClose={() => setPendingStoryboard(null)}
        onConfirm={() => {
          if (pendingStoryboard) applyStoryboard(pendingStoryboard)
        }}
      />
    </div>
  )
}
