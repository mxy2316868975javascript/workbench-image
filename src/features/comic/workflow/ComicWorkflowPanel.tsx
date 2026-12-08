import { AlertTriangle, Check, ExternalLink, Play, RotateCcw, Square, Wand2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Button, Field, Input, Select, Textarea } from '@/components/ui'
import { Elapsed } from '@/components/workflow/Elapsed'
import { SubstepTimeline } from '@/components/workflow/SubstepTimeline'
import { WorkflowInspectorHeader } from '@/components/workflow/WorkflowInspectorHeader'
import { WorkflowInspectorSection } from '@/components/workflow/WorkflowInspectorSection'
import { type CharacterCard, listCharacters } from '@/lib/characters'
import {
  type ComicDraft,
  type ComicScript,
  createComicId,
  MAX_NOTE_CAPTION,
  MAX_NOTE_TAGS,
  MAX_NOTE_TITLE,
  MAX_SCRIPT_SOURCE,
  pagesFromStoryboard,
} from '@/lib/comic'
import { confirmScriptStep, patchComicScript } from '@/lib/comicScriptState'
import { castFromCharacterCard } from '@/lib/creativePlanCharacter'
import { updateComicImageKind } from '@/lib/db/comicImages'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { AppError, messageOf } from '@/lib/errors'
import { extractXhsNote } from '@/lib/xhs'
import { useAppStore } from '@/store/appStore'
import { BeatsEditor } from '../components/BeatsEditor'
import { BriefEditor } from '../components/BriefEditor'
import { PagePlanEditor } from '../components/PagePlanEditor'
import { StoryboardEditor } from '../components/StoryboardEditor'
import { downloadXhsPackage } from '../exportPages'
import { createPanelFeed } from '../generatePanel'
import { describeFatalImageError, isFatalImageError } from '../imageError'
import { generateCover } from '../publish'
import { checkPublish, type PublishQaCheck } from '../publishQa'
import { generateBeats, generateBrief, generatePagePlan, generatePublishMeta, generateStoryboard } from '../script'
import { useComicImage } from '../useComicImage'
import { ComicWorkflowCanvas } from './ComicWorkflowCanvas'
import {
  COMIC_NODE_IDS,
  COMIC_STATUS_META,
  type ComicNodeId,
  type ComicNodeRun,
  type ComicRunMap,
  comicNodeHasData,
  comicNodeStale,
  deriveComicNodes,
  isReviewNode,
} from './model'

const SLOT_KEYS = ['top', 'bottom'] as const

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

interface NoteMeta {
  title: string
  desc: string
  tags: string[]
}

export interface ComicWorkflowPanelProps {
  projectId: string | null
  draft: ComicDraft
  loaded: boolean
  storageBlocked: boolean
  setDraft: (recipe: (current: ComicDraft) => ComicDraft) => void
  onFlush: () => Promise<boolean>
  onRenameProject: (name: string) => Promise<void> | void
  onOpenCanvas: (pageId?: string) => void
  onOpenPublish: () => void
  onOpenScript: () => void
  focusNode?: ComicNodeId | null
  onFocusHandled?: () => void
}

function emptyRun(): ComicNodeRun {
  return { status: 'done', substep: null, done: null, total: null, error: null, startedAt: null }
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

function QaList({ checks }: { checks: PublishQaCheck[] }) {
  return (
    <ul className="space-y-1.5">
      {checks.map((item) => (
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
        </li>
      ))}
    </ul>
  )
}

export function ComicWorkflowPanel({
  projectId,
  draft,
  loaded,
  storageBlocked,
  setDraft,
  onFlush,
  onRenameProject,
  onOpenCanvas,
  onOpenPublish,
  onOpenScript,
  focusNode,
  onFocusHandled,
}: ComicWorkflowPanelProps) {
  const pushToast = useAppStore((state) => state.pushToast)
  const [selected, setSelected] = useState<ComicNodeId>('source')
  const [run, setRun] = useState<ComicRunMap>({})
  const [confirmed, setConfirmed] = useState<Set<ComicNodeId>>(new Set())
  const [url, setUrl] = useState('')
  const [note, setNote] = useState<NoteMeta | null>(null)
  const [tone, setTone] = useState('保留原笔记的摆烂/丧萌感')
  const [characters, setCharacters] = useState<CharacterCard[]>([])
  const [reading, setReading] = useState(false)
  const [exporting, setExporting] = useState(false)

  const latest = useRef(draft)
  const runRef = useRef(run)
  const confirmedRef = useRef(confirmed)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    latest.current = draft
  }, [draft])
  useEffect(() => {
    runRef.current = run
  }, [run])
  useEffect(() => {
    confirmedRef.current = confirmed
  }, [confirmed])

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

  const nodes = useMemo(() => deriveComicNodes({ draft, run, confirmed }), [draft, run, confirmed])
  const activeNode = (nodes.find((node) => node.id === selected) ?? nodes[0]) as (typeof nodes)[number]
  const running = nodes.some((node) => node.status === 'running')
  const textConfigured = isEndpointConfigured(ENDPOINTS.text)
  const imageConfigured = isEndpointConfigured(ENDPOINTS.image)
  const qa = checkPublish(draft)

  const textCtx = (signal: AbortSignal) => {
    if (!textConfigured) throw new AppError({ kind: 'validation', message: '文本端点未配置，请检查 .env' })
    return { endpoint: { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' }, model: ENDPOINTS.text.model, signal }
  }

  const runPages = async (signal: AbortSignal, activeProjectId: string) => {
    const current = latest.current
    const targets = current.pages.flatMap((page, pageIndex) =>
      page.panels
        .map((panel, slot) => ({ pageId: page.id, pageIndex, panel, slot: slot as 0 | 1 }))
        .filter((item) => !item.panel.selectedImageId && !item.panel.selectedImage),
    )
    const total = targets.length
    if (total === 0) return
    let done = 0
    const failures: string[] = []
    setRun((previous) => ({
      ...previous,
      pages: { status: 'running', substep: 'generate', done: 0, total, error: null, startedAt: Date.now() },
    }))

    for (const target of targets) {
      if (signal.aborted) throw new AppError({ kind: 'aborted', message: '已停止' })
      const label = `P${target.pageIndex + 1}-${target.slot + 1}`
      const missing = [
        !target.panel.scene.trim() ? '场景' : '',
        !target.panel.action.trim() ? '动作' : '',
        !target.panel.expression.trim() ? '表情' : '',
      ].filter(Boolean)
      if (missing.length > 0) {
        failures.push(`${label} 缺少${missing.join('、')}`)
        continue
      }
      setRun((previous) => ({
        ...previous,
        pages: { ...(previous.pages ?? emptyRun()), status: 'running', substep: 'generate', done, total },
      }))

      let picked: { url: string; imageId: string } | null = null
      try {
        const feed = await createPanelFeed({
          projectId: activeProjectId,
          pageId: target.pageId,
          panel: target.panel,
          slot: target.slot,
          cast: current.cast,
          style: current.style,
          // 一键流程默认不跑视觉评分，避免每格多一次模型调用；手动画布仍按项目设置。
          imageOptions: {
            ...current.imageOptions,
            consistency: { ...current.imageOptions.consistency, mode: 'off' },
          },
          quality: current.quality,
          candidateCount: 1,
        })
        for await (const item of feed(signal)) {
          if (typeof item !== 'string' && 'url' in item && item.imageId && !picked) {
            picked = { url: item.url, imageId: item.imageId }
          }
        }
      } catch (error) {
        if (error instanceof AppError && error.kind === 'aborted') throw error
        if (isFatalImageError(error)) {
          const fatal = describeFatalImageError(error)
          throw new AppError({
            kind: fatal.kind,
            status: fatal.status,
            message: `${label}：${fatal.message}`,
            detail: fatal.detail,
          })
        }
        failures.push(`${label}：${messageOf(error)}`)
        continue
      }
      if (!picked) {
        failures.push(`${label}：没有返回可用图片`)
        continue
      }

      const chosen = picked
      apply((currentDraft) => ({
        ...currentDraft,
        pages: currentDraft.pages.map((page) =>
          page.id === target.pageId
            ? {
                ...page,
                panels: page.panels.map((panel, slot) =>
                  slot === target.slot ? { ...panel, selectedImageId: chosen.imageId, selectedImage: null } : panel,
                ) as ComicDraft['pages'][number]['panels'],
              }
            : page,
        ),
      }))
      await updateComicImageKind(chosen.imageId, 'selected')
      done += 1
      setRun((previous) => ({
        ...previous,
        pages: { ...(previous.pages ?? emptyRun()), status: 'running', substep: 'generate', done, total },
      }))
      if (!(await onFlush())) throw new AppError({ kind: 'storage', message: '草稿保存失败，已暂停内页生成' })
    }

    if (failures.length > 0) {
      throw new AppError({
        kind: 'http',
        message: `内页完成 ${done}/${total}，${failures.length} 格失败：${failures.join('；')}`,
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
        [id]: { status: 'running', substep: 'generate', done: null, total: null, error: null, startedAt },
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
            const brief = await generateBrief(textCtx(signal), current.script.source)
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
            break
          }
          case 'publishMeta': {
            if (current.script.storyboard.length === 0) {
              throw new AppError({ kind: 'validation', message: '先生成分镜' })
            }
            const meta = await generatePublishMeta(textCtx(signal), {
              source: current.script.source,
              note,
              brief: current.script.brief,
              beats: current.script.beats,
              storyboard: current.script.storyboard,
              tone,
            })
            apply((currentDraft) => ({
              ...currentDraft,
              publish: { ...currentDraft.publish, ...meta, generatedAt: Date.now() },
            }))
            void onRenameProject(meta.title)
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
            if (current.script.storyboard.length > 0) {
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
            if (!current.pages.every((page) => page.panels.every((panel) => panel.selectedImageId))) {
              throw new AppError({ kind: 'validation', message: '还有画格没有选图，先完成内页生成' })
            }
            break
          }
          case 'qa': {
            setRun((previous) => ({
              ...previous,
              qa: { ...(previous.qa ?? emptyRun()), status: 'running', substep: 'rules' },
            }))
            const result = checkPublish(current)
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
      loaded,
      storageBlocked,
      imageConfigured,
      note,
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
      const hasData = comicNodeHasData(id, latest.current)
      if (hasData && comicNodeStale(id, latest.current)) {
        setSelected(id)
        return
      }
      if (hasData) {
        if (isReviewNode(id) && !confirmedRef.current.has(id)) {
          setSelected(id)
          return
        }
        continue
      }
      const result = await runNode(id)
      if (result !== 'done') {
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
  }, [])

  const confirmNode = useCallback(
    (id: ComicNodeId) => {
      if (id === 'storyboard' && latest.current.script.storyboard.length > 0) {
        const pages = pagesFromStoryboard(latest.current.script.storyboard, latest.current.pages)
        apply((current) => ({ ...current, pages }))
      }
      if (comicNodeStale(id, latest.current)) {
        apply((current) => ({
          ...current,
          script: confirmScriptStep(current.script, id as 'brief' | 'beats' | 'pagePlan' | 'storyboard'),
        }))
      }
      setConfirmed((previous) => new Set(previous).add(id))
      setSelected(id)
    },
    [apply],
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
    setConfirmed(new Set())
    setSelected('source')
  }, [])

  const readNote = useCallback(async () => {
    if (!url.trim()) {
      pushToast('error', '先粘贴小红书链接')
      return
    }
    setReading(true)
    try {
      const extracted = await extractXhsNote(url.trim())
      const nextNote = { title: extracted.title, desc: extracted.desc, tags: extracted.tags }
      setNote(nextNote)
      apply((current) => ({
        ...current,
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
      apply((current) => ({ ...current, cast: [cast], style: card.style.trim() || current.style }))
      void onFlush()
    },
    [apply, characters, onFlush],
  )

  const handleExport = useCallback(async () => {
    if (!projectId || exporting) return
    setExporting(true)
    try {
      const result = await downloadXhsPackage(latest.current, latest.current.titleFont)
      setRun((previous) => ({
        ...previous,
        export: { status: 'done', substep: null, done: 1, total: 1, error: null, startedAt: Date.now() },
      }))
      pushToast('success', `已导出 ${result.exported} 页小红书发布包`)
    } catch (error) {
      pushToast('error', messageOf(error))
    } finally {
      setExporting(false)
    }
  }, [exporting, projectId, pushToast])

  const hasSelectedData = comicNodeHasData(selected, draft)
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
              hint={note ? `已读取：${note.title || '未命名'} · ${note.tags.length} 个标签` : undefined}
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
      case 'publishMeta':
        return (
          <div className="space-y-3">
            <div>
              <label htmlFor="comic-flow-title" className="text-[11px] font-medium text-ink-2">
                标题（{draft.publish.title.length}/{MAX_NOTE_TITLE}）
              </label>
              <Input
                id="comic-flow-title"
                className="mt-1"
                maxLength={MAX_NOTE_TITLE}
                value={draft.publish.title}
                onChange={(event) =>
                  apply((current) => ({ ...current, publish: { ...current.publish, title: event.target.value } }))
                }
                placeholder="小红书标题"
              />
            </div>
            <div>
              <label htmlFor="comic-flow-caption" className="text-[11px] font-medium text-ink-2">
                正文（{draft.publish.caption.length}/{MAX_NOTE_CAPTION}）
              </label>
              <Textarea
                id="comic-flow-caption"
                className="mt-1 min-h-32 text-xs"
                maxLength={MAX_NOTE_CAPTION}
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
            <QaList checks={qa.checks} />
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
              disabled={!qa.passed}
            >
              导出发布包
            </Button>
            {!qa.passed ? <p className="text-[11px] text-danger">先修复发布检查的阻断项。</p> : null}
          </div>
        )
      case 'done':
        return (
          <div className="space-y-3">
            <p className="text-xs text-ink-2">流程完成。可以回到发布页再改文案或重新导出。</p>
            <Button
              size="sm"
              variant="primary"
              onClick={onOpenPublish}
              leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
            >
              打开发布页
            </Button>
          </div>
        )
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-line bg-panel/80 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">漫画工作流</h2>
            <Badge tone="accent">节点流程</Badge>
            {!textConfigured ? <Badge tone="warn">文本模型未配置</Badge> : null}
            {!imageConfigured ? <Badge tone="warn">图片端点未配置</Badge> : null}
            {storageBlocked ? <Badge tone="danger">草稿保存失败</Badge> : null}
          </div>
          <p className="mt-0.5 hidden text-[11px] text-ink-3 sm:block">
            角色卡 + 链接/文案，按节点推进；点节点查看子步骤、编辑和确认。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            重置流程
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="relative h-[440px] min-h-0 min-w-0 shrink-0 border-b border-line lg:h-auto lg:flex-1 lg:border-b-0">
          <ComicWorkflowCanvas nodes={nodes} selectedId={selected} onSelect={setSelected} />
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
            {isReviewNode(selected) && hasSelectedData && !confirmed.has(selected) ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => confirmNode(selected)}
                leftIcon={<Check className="h-3.5 w-3.5" />}
              >
                确认并继续
              </Button>
            ) : null}
            {selected === 'export' ? (
              <Button
                size="sm"
                variant="primary"
                className="flex-1"
                loading={exporting}
                onClick={() => void handleExport()}
                disabled={!qa.passed}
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
    </div>
  )
}
