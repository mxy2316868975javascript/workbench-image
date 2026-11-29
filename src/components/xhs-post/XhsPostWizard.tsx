/**
 * 「做一篇图文」一键向导：覆盖主区域，粘贴链接后串起
 * 解析 → 下载 → 反推风格 → 生成文章 → 创建配图项目 → 生成策略。
 * 只做进度展示和失败重试，具体动作都落在现有 Store 上。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Circle,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react'
import { Badge, Button, Field } from '../ui'
import { hasOpenModal } from '../overlay'
import { store, useStoreSelector } from '../../store/store'
import { illustrationStore, useIllustrationStoreSelector } from '../../store/illustrationStore'
import { reverseStore } from '../../store/reverseStore'
import { parseXhsNote } from '../../lib/xhs-client'
import { downloadXhsImages } from '../../lib/xhs-import'
import {
  runXhsPostFlow,
  suggestKeywords,
  XHS_POST_PHASE_LABELS,
  XHS_POST_PHASES,
  type XhsPostPhase,
  type XhsPostPhaseStatus,
  type XhsPostPorts,
} from '../../lib/xhs-post/flow'
import type { XhsNote } from '../../lib/xhs'

interface XhsPostWizardProps {
  onClose: () => void
}

type PhaseMap = Record<XhsPostPhase, { status: XhsPostPhaseStatus; detail?: string }>

function initialPhases(): PhaseMap {
  return Object.fromEntries(
    XHS_POST_PHASES.map((phase) => [phase, { status: 'pending' as XhsPostPhaseStatus }]),
  ) as PhaseMap
}

export function XhsPostWizard({ onClose }: XhsPostWizardProps) {
  const [link, setLink] = useState('')
  const [keywords, setKeywords] = useState('')
  const [phases, setPhases] = useState<PhaseMap>(initialPhases)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [failedPhase, setFailedPhase] = useState<XhsPostPhase | null>(null)
  const [resultKeywords, setResultKeywords] = useState('')
  const [note, setNote] = useState<XhsNote | null>(null)
  const filesRef = useRef<File[] | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const project = useIllustrationStoreSelector((state) =>
    state.activeProjectId ? state.projects[state.activeProjectId] : undefined,
  )
  const demo = useStoreSelector((state) => state.demo)

  const cancel = useCallback(() => {
    abortRef.current?.abort()
    reverseStore.cancelGroupReverse()
    reverseStore.cancelGroupArticle()
  }, [])

  // Esc 关闭；运行中改为取消
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || hasOpenModal()) return
      if (running) cancel()
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [running, onClose, cancel])

  useEffect(() => () => abortRef.current?.abort(), [])

  const buildPorts = (): XhsPostPorts => ({
    parse: (value, signal) => parseXhsNote(value, signal),
    download: async (current, signal, onProgress) => {
      const downloaded = await downloadXhsImages({ note: current, signal, onProgress })
      filesRef.current = downloaded.files.length > 0 ? downloaded.files : null
      return downloaded
    },
    resetProject: () => {
      reverseStore.clearProject()
    },
    importNote: async (current, files) => {
      const existing = reverseStore.getState().project
      // 重试时如果这篇笔记已经导入过，直接跳过，避免重复追加
      if (
        existing?.sourceNote?.url &&
        existing.sourceNote.url === current.url &&
        existing.items.length > 0
      ) {
        return { ok: true }
      }
      reverseStore.clearError()
      await reverseStore.addFiles(files)
      const addError = reverseStore.getState().error
      if (addError) return { ok: false, error: addError }
      reverseStore.setSourceNote({
        title: current.title,
        author: current.author,
        url: current.url,
        desc: current.desc,
      })
      return { ok: true }
    },
    reverseStyle: async () => {
      await reverseStore.reverseTogether()
      const state = reverseStore.getState()
      if (state.groupError) return { ok: false, error: state.groupError }
      if (!state.project?.sharedPrompt?.trim()) {
        return { ok: false, error: '反推没有返回纯风格描述' }
      }
      return { ok: true }
    },
    generateArticle: async (value) => {
      await reverseStore.generateGroupArticle(value)
      const state = reverseStore.getState()
      if (state.articleError) return { ok: false, error: state.articleError }
      if (!state.project?.groupPlan?.article.trim()) {
        return { ok: false, error: '生成的文章为空' }
      }
      return { ok: true }
    },
    handoff: async () => {
      const created = await reverseStore.handoffToIllustration()
      if (!created) {
        return { ok: false, error: reverseStore.getState().visualsError ?? '创建配图项目失败' }
      }
      return { ok: true, projectId: created.id }
    },
    generatePlan: async () => {
      await illustrationStore.generatePlan()
      const state = illustrationStore.getState()
      if (state.planError) return { ok: false, error: state.planError }
      if (!illustrationStore.activeProject()?.shots.length) {
        return { ok: false, error: '没有生成配图策略' }
      }
      return { ok: true }
    },
  })

  const runFlow = async (startAt?: XhsPostPhase) => {
    if (running || demo) return
    setRunning(true)
    setError('')
    setFailedPhase(null)
    if (!startAt) setPhases(initialPhases())
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const outcome = await runXhsPostFlow(
        {
          link,
          keywords,
          startAt,
          note: note ?? undefined,
          files: filesRef.current ?? undefined,
        },
        buildPorts(),
        (progress) => {
          setPhases((current) => ({
            ...current,
            [progress.phase]: { status: progress.status, detail: progress.detail },
          }))
        },
        controller.signal,
      )
      if (outcome.note) {
        setNote(outcome.note)
        if (!keywords.trim()) setKeywords(suggestKeywords(outcome.note, keywords))
      }
      if (outcome.keywords) setResultKeywords(outcome.keywords)
      if (outcome.status === 'failed') {
        setError(outcome.error ?? '流程失败')
        setFailedPhase(outcome.phase)
      } else if (outcome.status === 'cancelled') {
        setError('已取消')
        setFailedPhase(outcome.phase)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      abortRef.current = null
      setRunning(false)
    }
  }

  const start = async () => {
    if (!link.trim()) {
      setError('先粘贴小红书链接或分享文案')
      return
    }
    const hasItems = (reverseStore.getState().project?.items.length ?? 0) > 0
    if (hasItems) {
      store.requestConfirm({
        title: '清空当前反推项目？',
        message: '一键流程会先清空当前反推项目，再导入这篇笔记。已有图片和文章不会保留。',
        confirmText: '清空并开始',
        run: () => void runFlow(),
      })
      return
    }
    await runFlow()
  }

  const openInWorkspace = async (step: 2 | 3) => {
    if (project) await illustrationStore.openProject(project.id)
    illustrationStore.setActiveStep(step)
    store.setWorkspace('manga')
    onClose()
  }

  const done = phases.plan.status === 'done' && !running && !error

  return (
    <section
      className="absolute inset-0 z-20 flex flex-col overflow-y-auto bg-bg"
      aria-label="做一篇图文"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel px-4 py-2.5">
        <button
          type="button"
          onClick={onClose}
          title="返回 (Esc)"
          aria-label="返回"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-hover hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <span className="text-[13px] font-medium text-ink">做一篇图文</span>
        <Badge tone="accent">一键流程</Badge>
        <div className="min-w-0 flex-1" />
        {running && (
          <Button size="sm" variant="ghost" onClick={cancel}>
            <X className="h-3.5 w-3.5" /> 取消
          </Button>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        {demo && (
          <div className="flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[11px] text-warn">
            <AlertTriangle className="h-3.5 w-3.5" /> 演示模式不支持真实解析和生成。
          </div>
        )}

        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="text-xs font-semibold text-ink">从一篇小红书笔记开始</div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
            粘贴链接后，会自动完成风格反推、文章生成、创建配图项目和 shot list，停在可审阅的状态。
            原创 IP 可选，不选时使用小黑。
          </p>

          <div className="mt-3 flex flex-col gap-3">
            <Field label="笔记链接或分享文案" hint="支持 xhslink.cn / xiaohongshu.com">
              <textarea
                value={link}
                onChange={(event) => setLink(event.target.value)}
                disabled={running}
                placeholder="粘贴小红书分享链接，或整段分享文案…"
                className="min-h-20 w-full resize-y p-2.5 text-[12px] leading-relaxed"
              />
            </Field>
            <Field label="主题词（可选）" hint="留空时用笔记标题；决定新文章写什么">
              <input
                value={keywords}
                onChange={(event) => setKeywords(event.target.value)}
                disabled={running}
                placeholder="例如：搬家后我把客厅改成了工作室"
                className="p-2.5 text-[12px]"
              />
            </Field>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-ink-3">预计调用 3 次文本模型 + 1 次视觉模型</span>
            <Button
              variant="primary"
              size="sm"
              disabled={running || demo || !link.trim()}
              onClick={() => void start()}
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {running ? '正在执行…' : '开始'}
            </Button>
          </div>

          {error && (
            <div className="mt-3 rounded-lg bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-danger">
              {error}
            </div>
          )}
          {failedPhase && !running && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => void runFlow(failedPhase)}
                disabled={failedPhase === 'parse' && !link.trim()}
              >
                从「{XHS_POST_PHASE_LABELS[failedPhase]}」重试
              </Button>
              {failedPhase !== 'parse' && (
                <Button size="sm" variant="ghost" onClick={() => void runFlow()}>
                  从头开始
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-line bg-panel p-3">
          <div className="mb-2 text-[11px] font-medium text-ink-2">流程进度</div>
          <ul className="flex flex-col">
            {XHS_POST_PHASES.map((phase) => {
              const item = phases[phase]
              return (
                <li key={phase} className="flex items-center gap-2 border-b border-line/60 py-1.5 last:border-b-0">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {item.status === 'running' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                    ) : item.status === 'done' ? (
                      <Check className="h-3.5 w-3.5 text-success" />
                    ) : item.status === 'error' ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-danger" />
                    ) : (
                      <Circle className="h-2 w-2 text-ink-3 opacity-60" />
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate text-[11px] ${
                      item.status === 'pending' ? 'text-ink-3' : 'text-ink-2'
                    }`}
                  >
                    {XHS_POST_PHASE_LABELS[phase]}
                  </span>
                  {item.detail && (
                    <span className="shrink-0 text-[10px] text-ink-3">{item.detail}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        {done && project && (
          <div className="rounded-xl border border-accent/40 bg-accent-soft/40 p-4">
            <div className="text-xs font-semibold text-ink">文章和配图策略已就绪</div>
            <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] leading-relaxed text-ink-2 sm:grid-cols-2">
              <div className="truncate">项目：{project.title}</div>
              <div>
                文章：{project.article.length} 字
                {resultKeywords ? ` · 主题 ${resultKeywords}` : ''}
              </div>
              <div>配图策略：{project.shots.length} 条</div>
              <div>主角：{project.ip.mode === 'custom' ? project.ip.name : '小黑（默认）'}</div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={() => void openInWorkspace(3)}>
                打开并生成全部 <ArrowRight className="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" onClick={() => void openInWorkspace(2)}>
                先调整策略
              </Button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-3">
              生成图片会产生额外费用，所以停在这里由你确认 shot list 后再开始。
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
