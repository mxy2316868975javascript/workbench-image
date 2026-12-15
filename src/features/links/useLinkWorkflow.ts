import { create } from 'zustand'
import { upsertLinkHistory } from '@/lib/db/linkHistory'
import {
  deleteLinkImagesByDraft,
  deleteLinkImagesByDrafts,
  deleteLinkImagesByKinds,
  listLinkImages,
  putLinkImageDataUrl,
  replaceLinkImage,
} from '@/lib/db/linkImages'
import {
  deleteLinkProjects,
  getLinkProject,
  listLinkProjects,
  renameLinkProject,
  sanitizeLinkProject,
  saveLinkProject,
} from '@/lib/db/linkRepo'
import type { LinkProjectRecord } from '@/lib/db/types'
import { AppError, messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { analyzeLink, type LinkLlmInsight } from '@/lib/link/analyze'
import { cancelLinkJob, checkLinkHealth, createLinkJob, fetchLinkImage, pollLinkJob } from '@/lib/link/api'
import { collectAuthorTerms, findForeignAuthorHits, scrubAuthorText, stripAuthorLines } from '@/lib/link/author-filter'
import {
  countEpisodeFacts,
  extractFacts,
  groundCoverTitles,
  mergeCoverLines,
  sanitizeCandidateTitles,
} from '@/lib/link/cover-brief'
import {
  buildCoverBrief,
  buildImagePlans,
  generateLinkImage,
  type ImagePlanDraft,
  type LinkImageLanguage,
} from '@/lib/link/generate'
import { analyzeLinkText, isLinkLlmConfigured } from '@/lib/link/llm'
import { isPlanComplete, resetPlanOutputs, selectPlanImageRecords } from '@/lib/link/plan-state'
import {
  type LinkProjectTarget,
  linkProjectKey,
  normalizeLinkUrl,
  pickProjectWinners,
  projectKeyOfRecord,
  resolveLinkProjectTarget,
} from '@/lib/link/project-key'
import { translateLinkContent } from '@/lib/link/translate'
import {
  DEFAULT_GENERATION_CONFIG,
  type GenerationConfig,
  type LinkDraft,
  type LinkHealth,
  type LinkImagePlan,
  type LinkJobResult,
  type LinkJobSnapshot,
  type LinkSource,
} from '@/lib/link/types'
import { parseLinkInput } from '@/lib/link/url'
import { findUnexpectedText, type TextVerifyResult, verifyImageText } from '@/lib/link/verify'
import { computeSampleVersion, coverVersionOf, isSampleVersionStale, sampleVersionOf } from '@/lib/link/version'
import { parseLinkCoverImage, runLinkVision } from '@/lib/link/vision'
import type { ParsedNoteContent } from '@/lib/noteContent'
import type { ChatJsonProgress } from '@/lib/openai/json'
import { createProgressThrottle, withProgress } from '@/lib/progress-throttle'
import {
  canGenerateSingleImage,
  deriveLinkNodes,
  hasEnSampleImage,
  hasSampleImage,
  hasStaleAnalysis,
  hasStaleTranslation,
  isConfirmed,
  isCoverConfirmed,
  type LinkNodeId,
  type LinkNodeRun,
  type LinkNodeRunStatus,
  type LinkRunMap,
  needsCoverOcr,
  nextLinkStep,
} from './workflow/model'

function nowIso(): string {
  return new Date().toISOString()
}

function formatSeconds(ms: number): string {
  return `${Math.max(1, Math.round(ms / 1000))}s`
}

function plansFor(draft: LinkDraft, language: LinkImageLanguage): LinkImagePlan[] {
  return language === 'en' ? draft.enImagePlan : draft.imagePlan
}

const CURRENT_KEY = 'workbench-link-current'

function rememberCurrent(id: string): void {
  try {
    localStorage.setItem(CURRENT_KEY, id)
  } catch {
    /* 隐私模式等场景写不了 localStorage，不阻塞流程 */
  }
}

function forgetCurrent(): void {
  try {
    localStorage.removeItem(CURRENT_KEY)
  } catch {
    /* 同上 */
  }
}

export function currentLinkDraftId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

function stripNoteContent(content: ParsedNoteContent): ParsedNoteContent {
  return { ...content, images: content.images.map((image) => ({ ...image, dataUrl: '' })) }
}

function applyPlanDrafts(plans: LinkImagePlan[], drafts: ImagePlanDraft[]): LinkImagePlan[] {
  const byIndex = new Map(drafts.map((draft) => [draft.index, draft]))
  return plans.map((plan) => {
    const draft = byIndex.get(plan.index)
    return draft ? { ...plan, illustration: draft.illustration, textLines: draft.textLines } : plan
  })
}

/** 旧数据或解析异常导致 imagePlan 丢失时，用已解析的图片补回基础计划，避免出图只剩 0 张。 */
function plansFromNoteContent(draft: LinkDraft): LinkImagePlan[] {
  return (draft.noteContent?.images ?? []).map((image) => ({
    index: image.index,
    sourceUrl: draft.source?.imageUrls[image.index] ?? '',
    illustration: '',
    textLines: [],
    imageId: null,
    status: 'idle' as const,
  }))
}

export function createEmptyLinkDraft(): LinkDraft {
  const now = nowIso()
  return {
    id: crypto.randomUUID(),
    projectName: '',
    generationConfig: { ...DEFAULT_GENERATION_CONFIG },
    platform: null,
    url: '',
    source: null,
    analysis: null,
    noteContent: null,
    authorTerms: [],
    coverBrief: null,
    coverVersion: '',
    confirmedCoverVersion: '',
    coverSource: null,
    noteVisionVersion: '',
    imagePlan: [],
    enImagePlan: [],
    translation: null,
    translationVersion: '',
    sampleVersion: '',
    confirmedSampleVersion: '',
    enSampleVersion: '',
    confirmedEnSampleVersion: '',
    sampleCheck: null,
    enSampleCheck: null,
    enPreviewedAt: '',
    warnings: [],
    contentVersion: '',
    analysisVersion: '',
    confirmedVersion: '',
    previewedAt: '',
    createdAt: now,
    updatedAt: now,
  }
}

function draftForFetch(
  target: { id: string; createdAt: string; projectName: string },
  parsed: { url: string; platform: LinkDraft['platform'] },
): LinkDraft {
  const base = createEmptyLinkDraft()
  return {
    ...base,
    id: target.id,
    projectName: target.projectName,
    url: parsed.url,
    platform: parsed.platform,
    createdAt: target.createdAt,
    updatedAt: nowIso(),
  }
}

function runEntry(status: LinkNodeRunStatus, substep: string | null, extra: Partial<LinkNodeRun> = {}): LinkNodeRun {
  return {
    status,
    substep,
    done: extra.done ?? null,
    total: extra.total ?? null,
    detail: extra.detail ?? null,
    error: extra.error ?? null,
    startedAt: extra.startedAt ?? Date.now(),
  }
}

function doneRun(substep: string | null): LinkNodeRun {
  return runEntry('done', substep, { startedAt: null })
}

function isAbort(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

function phaseNode(phase: string): LinkNodeId {
  if (phase === 'login') return 'login'
  if (phase === 'content') return 'content'
  if (phase === 'clean') return 'clean'
  return 'link'
}

let activePoll: AbortController | null = null
let jobAbort: AbortController | null = null
let runEpoch = 0
/** 中文链路被停止时递增，用于打断自动推进循环 */
let stopSeq = 0
let analyzeAbort: AbortController | null = null
let coverAbort: AbortController | null = null
let visionAbort: AbortController | null = null
let generateZhAbort: AbortController | null = null
let generateEnAbort: AbortController | null = null
let downloadAbort: AbortController | null = null
let translateAbort: AbortController | null = null

export interface LinkWorkflowState {
  draft: LinkDraft
  run: LinkRunMap
  selected: LinkNodeId
  /** 公共流程与中文生图链路 */
  runningZh: boolean
  /** 英文翻译与英文生图链路 */
  runningEn: boolean
  /** finishJob 的抓取 → 下载 → OCR 全流程 */
  pipelineRunning: boolean
  /** 打开历史项目后恢复图片的短窗口 */
  restoring: boolean
  statusMessage: string
  enStatusMessage: string
  error: string | null
  enError: string | null
  jobId: string | null
  images: string[]
  /** index → 生成图 data URL / object URL */
  generated: Record<number, string>
  /** 英文生成图 */
  generatedEn: Record<number, string>
  /** 生成中的流式 partial 图，按原图序号存放 */
  generatedPartial: Record<number, string>
  generatedPartialEn: Record<number, string>
  history: LinkProjectRecord[]
  health: LinkHealth | null
  setUrl: (value: string) => void
  select: (id: LinkNodeId) => void
  start: (inputUrl?: string) => Promise<void>
  continueRun: () => Promise<void>
  stop: (language?: LinkImageLanguage) => void
  retry: (id: LinkNodeId) => void
  runClean: (options?: { force?: boolean }) => Promise<void>
  downloadSourceImages: () => Promise<void>
  loadSourceImages: () => Promise<void>
  runVision: () => Promise<void>
  runTranslate: () => Promise<void>
  runAnalyze: () => Promise<void>
  runCover: () => Promise<void>
  selectCoverTitle: (index: number) => void
  updateCoverLine: (index: number, text: string) => void
  addCoverLine: (role: 'subtitle' | 'series' | 'badge') => void
  removeCoverLine: (index: number) => void
  resetCoverLinesFromSource: () => void
  restoreOriginalCover: () => void
  confirmCover: () => void
  confirmAnalysis: () => Promise<void>
  updateGenerationConfig: (patch: Partial<GenerationConfig>) => void
  generateSample: (language?: LinkImageLanguage) => Promise<void>
  confirmSample: (language?: LinkImageLanguage) => void
  runBatch: (language?: LinkImageLanguage) => Promise<void>
  regenerateImage: (index: number, language?: LinkImageLanguage) => Promise<void>
  refreshGeneratedImages: () => Promise<void>
  previewOpen: boolean
  previewLanguage: LinkImageLanguage
  openPreview: (language?: LinkImageLanguage) => Promise<void>
  closePreview: () => void
  loadHistory: () => Promise<void>
  loadProject: (id: string) => Promise<void>
  deleteProject: (id: string) => Promise<void>
  deleteProjects: (ids: string[]) => Promise<void>
  dedupeProjects: () => Promise<number>
  renameProject: (id: string, name: string) => Promise<void>
  newDraft: () => void
  checkHealth: () => Promise<void>
  saveCurrent: () => Promise<void>
}

export const useLinkWorkflow = create<LinkWorkflowState>((set, get) => {
  const persistDraft = async (): Promise<boolean> => {
    try {
      const draft = get().draft
      const saved = await saveLinkProject(draft)
      const item = sanitizeLinkProject(saved)
      rememberCurrent(draft.id)
      // 只并入刚保存的这一条，避免每次保存都全量读表并深清洗所有项目。
      set((state) => ({
        history: item
          ? upsertLinkHistory(state.history, item)
          : state.history.filter((record) => record.id !== draft.id),
      }))
      return true
    } catch (error) {
      set({ error: `保存失败：${messageOf(error)}` })
      return false
    }
  }

  // 配置输入框每敲一个字都会更新，落库做一次短 debounce。
  let configPersistTimer: number | null = null
  const schedulePersist = (): void => {
    if (configPersistTimer !== null) window.clearTimeout(configPersistTimer)
    configPersistTimer = window.setTimeout(() => {
      configPersistTimer = null
      void persistDraft()
    }, 400)
  }

  const abortAll = (): void => {
    activePoll?.abort()
    activePoll = null
    jobAbort?.abort()
    jobAbort = null
    analyzeAbort?.abort()
    analyzeAbort = null
    coverAbort?.abort()
    coverAbort = null
    visionAbort?.abort()
    visionAbort = null
    generateZhAbort?.abort()
    generateZhAbort = null
    generateEnAbort?.abort()
    generateEnAbort = null
    downloadAbort?.abort()
    downloadAbort = null
    translateAbort?.abort()
    translateAbort = null
  }

  const revokeGeneratedUrls = (): void => {
    for (const url of [...Object.values(get().generated), ...Object.values(get().generatedEn)]) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
    }
  }

  const nextEpoch = (): number => {
    runEpoch += 1
    return runEpoch
  }

  const isCurrentRun = (epoch: number, draftId: string): boolean => runEpoch === epoch && get().draft.id === draftId

  /** 开始/继续/重试共用的抓取准备：作废旧任务、决定项目 id、必要时先落库。 */
  const prepareFetch = async (
    target: LinkProjectTarget,
    parsed: { url: string; platform: LinkDraft['platform'] },
  ): Promise<LinkDraft | null> => {
    const draft = draftForFetch(target, parsed)
    const epoch = nextEpoch()
    abortAll()
    set({
      draft,
      run: {},
      selected: 'link',
      error: null,
      statusMessage: '',
      jobId: null,
      images: [],
      generated: {},
      generatedEn: {},
      generatedPartial: {},
      generatedPartialEn: {},
      previewOpen: false,
      pipelineRunning: false,
      restoring: false,
    })
    if (!target.fromHistory) {
      const saved = await persistDraft()
      if (!saved) return null
    }
    return isCurrentRun(epoch, draft.id) ? draft : null
  }

  /**
   * 旧数据或 vision 阶段整理失败时，补建一次画面计划。
   * 中文样图和英文翻译都从这里取同一份 illustration / textLines。
   */
  const ensureImagePlans = async (input: {
    draftId: string
    signal?: AbortSignal
    onProgress?: (progress: ChatJsonProgress) => void
  }): Promise<LinkImagePlan[]> => {
    const draft = get().draft
    if (draft.id !== input.draftId) return []
    const base = draft.imagePlan.length > 0 ? draft.imagePlan.slice() : plansFromNoteContent(draft)
    if (base.length === 0) return []
    if (base.some((plan) => plan.illustration.trim() || plan.textLines.length > 0)) return base
    if (!draft.source || !draft.noteContent) return base
    const drafts = await buildImagePlans({
      source: draft.source,
      images: draft.noteContent.images,
      authorTerms: draft.authorTerms,
      signal: input.signal,
      onProgress: input.onProgress,
    })
    const plans = applyPlanDrafts(base, drafts)
    if (get().draft.id !== input.draftId) return plans
    set((state) => ({ draft: { ...state.draft, imagePlan: plans, updatedAt: nowIso() } }))
    return plans
  }

  const checkGeneratedImage = async (input: {
    dataUrl: string
    source: LinkSource
    plan: LinkImagePlan
    authorTerms: string[]
    signature: string
    signal?: AbortSignal
  }): Promise<{ check: TextVerifyResult | null; hits: string[]; unexpected: string[]; warning: string | null }> => {
    try {
      const expected = stripAuthorLines(input.plan.textLines, input.source.author, input.authorTerms)
      const check = await verifyImageText({ dataUrl: input.dataUrl, expectedLines: expected, signal: input.signal })
      const hits = findForeignAuthorHits(check.extra, input.signature ? [input.signature] : [], input.authorTerms)
      const unexpected = findUnexpectedText(check.extra, input.signature ? [input.signature] : [])
      return { check, hits, unexpected, warning: null }
    } catch (error) {
      if (isAbort(error)) throw error
      // 校对不可用时保持放行，只记一条警告。
      return { check: null, hits: [], unexpected: [], warning: `生成图文字校对失败：${messageOf(error)}` }
    }
  }

  /** 生成一张图并校验署名；命中第三方署名时自动重试一次，第二次不带参考图。 */
  const generateCheckedImage = async (input: {
    source: LinkSource
    plan: LinkImagePlan
    config: GenerationConfig
    language?: LinkImageLanguage
    title?: string
    authorTerms?: string[]
    variant?: 'page' | 'cover'
    useReference?: boolean
    referenceDataUrl?: string
    signal?: AbortSignal
    onPartial?: (dataUrl: string) => void
  }): Promise<{
    result: Awaited<ReturnType<typeof generateLinkImage>>
    check: TextVerifyResult | null
    warning: string | null
  }> => {
    const terms = input.authorTerms ?? []
    let warning: string | null = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await generateLinkImage({
        source: input.source,
        plan: input.plan,
        config: input.config,
        language: input.language,
        title: input.title,
        authorTerms: terms,
        variant: input.variant,
        useReference: input.useReference,
        // 重试时去掉参考图，避免继续复刻原图上的署名和水印。
        referenceDataUrl: attempt === 0 ? input.referenceDataUrl : undefined,
        signal: input.signal,
        onPartial: input.onPartial,
      })
      const checked = await checkGeneratedImage({
        dataUrl: result.dataUrl,
        source: input.source,
        plan: input.plan,
        authorTerms: terms,
        signature: input.config.signature,
        signal: input.signal,
      })
      if (checked.warning) warning = checked.warning
      if (checked.hits.length > 0) {
        if (attempt === 1) {
          throw new AppError({
            kind: 'validation',
            message: `生成图出现第三方署名（${checked.hits.join('、')}），已自动重试 1 次仍失败`,
          })
        }
        continue
      }
      // 封面不允许插画内出现标签/标注/漂浮数字；重试一次（第二次不带参考图）仍存在就失败。
      const cover = (input.variant ?? 'page') === 'cover'
      if (cover && checked.unexpected.length > 0) {
        if (attempt === 1) {
          throw new AppError({
            kind: 'validation',
            message: `封面插画里出现多余文字（${checked.unexpected.slice(0, 4).join('、')}），已自动重试 1 次仍存在`,
          })
        }
        continue
      }
      if (!cover && checked.unexpected.length > 0) {
        warning = `第 ${input.plan.index + 1} 张出现多余文字：${checked.unexpected.slice(0, 3).join('、')}`
      }
      return { result, check: checked.check, warning }
    }
    throw new AppError({ kind: 'validation', message: '生成图文字校验失败' })
  }

  const applySnapshot = (snapshot: LinkJobSnapshot): void => {
    if (snapshot.status === 'queued') {
      set({ statusMessage: snapshot.message || '排队中', runningZh: true })
      return
    }

    if (snapshot.status === 'need_login') {
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run.link = doneRun('platform')
        run.login = runEntry('waiting', 'scan')
        return {
          run,
          error: null,
          statusMessage: snapshot.message || '等待登录',
          selected: state.selected === 'link' ? 'login' : state.selected,
        }
      })
      return
    }

    if (snapshot.status === 'running') {
      const run: LinkRunMap = { ...get().run }
      if (snapshot.phase === 'link') {
        run.link = runEntry('running', 'parse')
      } else if (snapshot.phase === 'login') {
        run.link = doneRun('platform')
        run.login = runEntry('running', 'scan')
      } else if (snapshot.phase === 'content') {
        run.link = doneRun('platform')
        run.login = doneRun('scan')
        run.content = runEntry('running', 'metadata')
      } else if (snapshot.phase === 'clean') {
        run.link = doneRun('platform')
        run.login = doneRun('scan')
        run.content = doneRun('media')
        run.clean = runEntry('running', 'stats')
      }
      set({ run, error: null, statusMessage: snapshot.message || '抓取中' })
      return
    }

    if (snapshot.status === 'done' && snapshot.result) {
      void finishJob(snapshot.result)
      return
    }

    if (snapshot.status === 'error') {
      const node = phaseNode(snapshot.phase)
      const message = snapshot.error ?? snapshot.message ?? '抓取失败'
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run[node] = runEntry('error', null, { error: message })
        return { runningZh: false, error: message, statusMessage: message, run }
      })
      return
    }

    if (snapshot.status === 'canceled') {
      const node = phaseNode(snapshot.phase)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run[node] = runEntry('aborted', null)
        return { runningZh: false, run, statusMessage: '已取消' }
      })
    }
  }

  const finishJob = async (result: LinkJobResult): Promise<void> => {
    // beginJob 设的 runningZh 会挡住 downloadSourceImages 末尾的 runVision；
    // 抓取完成后改由 pipelineRunning 表达运行态，让下载 → OCR → 分析连续跑。
    set({ pipelineRunning: true, runningZh: false })
    const epoch = runEpoch
    try {
      const source = result.source
      const contentVersion = result.fetchedAt || nowIso()
      const current = get().draft
      if (!isCurrentRun(epoch, current.id)) return
      const key = linkProjectKey({
        platform: source.platform,
        contentId: source.contentId,
        resolvedUrl: source.resolvedUrl,
        url: source.url,
      })
      const hit = get()
        .history.filter((record) => record.id !== current.id)
        .find((record) => projectKeyOfRecord(record) === key)
      const projectId = hit?.id ?? current.id
      const createdAt = hit?.draft.createdAt ?? current.createdAt
      const projectName = hit?.draft.projectName || current.projectName
      // 源笔记的标题/正文/标签里常带「作者：@xxx」，抓取时就清掉。
      const initialTerms = collectAuthorTerms({
        author: source.author,
        authorId: source.authorId,
        texts: [source.title, source.caption, ...source.tags],
      })
      const cleanSource: LinkSource = {
        ...source,
        title: scrubAuthorText(source.title, initialTerms),
        caption: scrubAuthorText(source.caption, initialTerms),
        tags: source.tags.map((tag) => scrubAuthorText(tag, initialTerms)).filter(Boolean),
      }
      set((state) => ({
        draft: {
          ...state.draft,
          id: projectId,
          projectName,
          platform: source.platform,
          createdAt,
          source: cleanSource,
          authorTerms: initialTerms,
          warnings: result.warnings.slice(),
          contentVersion,
          analysis: null,
          noteContent: null,
          coverBrief: null,
          coverVersion: '',
          confirmedCoverVersion: '',
          coverSource: null,
          noteVisionVersion: '',
          imagePlan: [],
          enImagePlan: [],
          translation: null,
          translationVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          enSampleVersion: '',
          confirmedEnSampleVersion: '',
          sampleCheck: null,
          enSampleCheck: null,
          enPreviewedAt: '',
          analysisVersion: '',
          confirmedVersion: '',
          previewedAt: '',
          updatedAt: nowIso(),
        },
        images: [],
        generated: {},
        generatedEn: {},
        generatedPartial: {},
        generatedPartialEn: {},
        run: {
          link: doneRun('platform'),
          login: doneRun('scan'),
          content: runEntry('running', 'media', { done: 0, total: source.imageUrls.length }),
        },
        selected: 'clean',
        previewOpen: false,
        statusMessage: hit ? '已存在同链接项目，已更新该项目' : '抓取完成，开始下载配图',
        error: null,
      }))
      // 先保存新的 source；保存失败就停下，保留旧记录和旧图。
      const saved = await persistDraft()
      if (!saved) {
        set({ runningZh: false, statusMessage: '保存失败，已停止后续下载' })
        return
      }
      if (!isCurrentRun(epoch, projectId)) return
      await deleteLinkImagesByDraft(projectId)
      await get().runClean({ force: true })
      await get().downloadSourceImages()
    } catch (error) {
      const message = messageOf(error)
      set({ runningZh: false, error: message, statusMessage: message })
    } finally {
      set({ pipelineRunning: false, runningZh: false })
    }
  }

  const beginJob = async (target: LinkDraft, force = false): Promise<void> => {
    if (get().runningZh || get().runningEn || get().pipelineRunning) {
      set({ error: '当前任务还在运行，先点「停止」再开始' })
      return
    }
    set({
      runningZh: true,
      statusMessage: '准备打开页面',
      error: null,
      jobId: null,
      run: { link: runEntry('running', 'parse') },
      selected: 'login',
    })
    try {
      jobAbort?.abort()
      jobAbort = new AbortController()
      activePoll = jobAbort
      const { jobId } = await createLinkJob(target.url, { force }, jobAbort.signal)
      set({ jobId })
      await pollLinkJob(jobId, { onSnapshot: applySnapshot, signal: jobAbort.signal })
    } catch (error) {
      if (isAbort(error)) {
        set({ runningZh: false, statusMessage: '已停止' })
        return
      }
      const message = messageOf(error)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run.link = runEntry('error', 'parse', { error: message })
        return { runningZh: false, error: message, statusMessage: message, run }
      })
    }
  }

  /**
   * finishJob 是 fire-and-forget（applySnapshot 里 void 调用），没有 promise 可等；
   * 抓取完成后下载、OCR、分析会在后台串接，这里轮询到流水线结束再继续。
   */
  const waitUntilPipelineIdle = async (): Promise<boolean> => {
    const epoch = runEpoch
    const controller = jobAbort
    const deadline = Date.now() + 10 * 60_000
    while (get().pipelineRunning || get().runningZh) {
      // 命中历史项目时 finishJob 会改写 draft.id，不能按 id 判活；按 epoch 判断项目是否被切走。
      if (epoch !== runEpoch) return false
      if (controller?.signal.aborted) return false
      if (Date.now() > deadline) return false
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    return !controller?.signal.aborted
  }

  /**
   * 中文链路的自动推进：每轮重新读 draft，按 nextLinkStep 只执行一个动作，
   * 遇到需要人工确认的节点就停下。不写死顺序 await，避免和
   * downloadSourceImages / runVision 内部已有的自动串接重复执行。
   */
  const advanceZh = async (): Promise<void> => {
    const seq = stopSeq
    let lastFingerprint = ''
    let idleRounds = 0
    for (let guard = 0; guard < 10; guard += 1) {
      const current = get().draft
      // 停止按钮和项目切换都要立刻打断自动推进。
      if (seq !== stopSeq) return
      if (get().error) return
      if (get().restoring) return
      if (get().pipelineRunning || get().runningZh) return
      const step = nextLinkStep(current)
      if (step.kind !== 'action') {
        set({
          selected: step.kind === 'wait' ? step.node : 'preview',
          statusMessage: step.kind === 'wait' ? step.message : '所有步骤已完成，可以打开预览',
          error: null,
        })
        return
      }
      // 同一状态连续两轮没有推进，说明动作被拒绝或卡住，交回人工处理。
      const fingerprint = [
        current.updatedAt,
        current.analysisVersion,
        current.coverVersion,
        current.sampleVersion,
        current.confirmedVersion,
        current.confirmedCoverVersion,
        current.confirmedSampleVersion,
        current.imagePlan.map((plan) => plan.status).join(','),
      ].join('|')
      idleRounds = fingerprint === lastFingerprint ? idleRounds + 1 : 0
      lastFingerprint = fingerprint
      if (idleRounds > 0) {
        set({ statusMessage: '没有可推进的步骤，检查节点状态' })
        return
      }
      switch (step.action) {
        case 'vision':
          if (get().images.filter(Boolean).length === 0) {
            set({ pipelineRunning: true })
            try {
              await get().downloadSourceImages()
            } finally {
              set({ pipelineRunning: false })
            }
          } else {
            await get().runVision()
          }
          break
        case 'analyze':
          await get().runAnalyze()
          break
        case 'cover':
          await get().runCover()
          break
        case 'sample':
          await get().generateSample('zh')
          break
        case 'batch':
          await get().runBatch('zh')
          break
      }
      // 动作已经返回但运行标志没释放，说明走了 stale 早退分支；清掉避免把后续操作锁死。
      if (get().runningZh && !get().pipelineRunning) set({ runningZh: false })
    }
  }

  return {
    draft: createEmptyLinkDraft(),
    run: {},
    selected: 'link',
    runningZh: false,
    runningEn: false,
    pipelineRunning: false,
    restoring: false,
    statusMessage: '',
    enStatusMessage: '',
    error: null,
    enError: null,
    jobId: null,
    images: [],
    generated: {},
    generatedEn: {},
    generatedPartial: {},
    generatedPartialEn: {},
    history: [],
    health: null,
    previewOpen: false,
    previewLanguage: 'zh',

    setUrl: (value) => {
      const parsed = parseLinkInput(value)
      set((state) => {
        const nextUrl = normalizeLinkUrl(parsed.url)
        const sourceUrl = normalizeLinkUrl(state.draft.source?.resolvedUrl || state.draft.source?.url || '')
        return {
          draft: {
            ...state.draft,
            url: parsed.url || value,
            platform: parsed.url ? parsed.platform : null,
            updatedAt: nowIso(),
          },
          error: parsed.error,
          statusMessage:
            state.draft.source && nextUrl && sourceUrl && nextUrl !== sourceUrl ? '链接已修改，点「开始」重新抓取' : '',
        }
      })
    },

    select: (id) => set({ selected: id }),

    start: async (inputUrl) => {
      if (get().runningZh || get().runningEn || get().pipelineRunning || get().restoring) {
        set({ error: '当前任务还在运行，先点「停止」再开始', statusMessage: '任务运行中' })
        return
      }
      const parsed = parseLinkInput(inputUrl ?? get().draft.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      const current = get().draft
      const target = resolveLinkProjectTarget({
        draft: current,
        url: parsed.url,
        history: get().history,
      })
      const draft = await prepareFetch(target, parsed)
      if (!draft) return
      set({ error: null })
      await beginJob(draft, true)
      // 抓取完成后 finishJob 在后台继续下载、OCR 和分析，等流水线结束再自动推进。
      if (await waitUntilPipelineIdle()) await advanceZh()
    },

    continueRun: async () => {
      if (get().runningZh || get().runningEn || get().pipelineRunning || get().restoring) {
        set({ error: '当前任务还在运行，先点「停止」再继续', statusMessage: '任务运行中' })
        return
      }
      const current = get().draft
      if (!current.url) {
        set({ error: '先粘贴链接', selected: 'link' })
        return
      }
      const parsed = parseLinkInput(current.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      const target = resolveLinkProjectTarget({
        draft: current,
        url: parsed.url,
        history: get().history,
      })
      set({ error: null })
      // URL 变了，或还没有作品信息：按抓取流程重新准备项目。
      if (!current.source || target.id !== current.id) {
        const draft = await prepareFetch(target, parsed)
        if (!draft) return
        await beginJob(draft, true)
        if (await waitUntilPipelineIdle()) await advanceZh()
        return
      }
      // 其余阶段交给 nextLinkStep：连续推进到下一个需要人工判断的节点。
      await advanceZh()
    },

    stop: (language) => {
      const stopZh = language !== 'en'
      const stopEn = language !== 'zh'
      if (stopZh) {
        stopSeq += 1
        activePoll?.abort()
        activePoll = null
        jobAbort?.abort()
        jobAbort = null
        analyzeAbort?.abort()
        analyzeAbort = null
        coverAbort?.abort()
        coverAbort = null
        visionAbort?.abort()
        visionAbort = null
        generateZhAbort?.abort()
        generateZhAbort = null
        downloadAbort?.abort()
        downloadAbort = null
        const jobId = get().jobId
        if (jobId) void cancelLinkJob(jobId)
      }
      if (stopEn) {
        translateAbort?.abort()
        translateAbort = null
        generateEnAbort?.abort()
        generateEnAbort = null
      }
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        for (const key of Object.keys(run) as LinkNodeId[]) {
          const entry = run[key]
          if (!entry || (entry.status !== 'running' && entry.status !== 'waiting')) continue
          const englishNode = key === 'translate' || key === 'en-sample' || key === 'en-batch' || key === 'en-preview'
          if (englishNode ? stopEn : stopZh) run[key] = { ...entry, status: 'aborted' }
        }
        return {
          ...(stopZh
            ? {
                runningZh: false,
                pipelineRunning: false,
                restoring: false,
                jobId: null,
                error: null,
                statusMessage: '已停止',
              }
            : {}),
          ...(stopEn ? { runningEn: false, enError: null, enStatusMessage: '已停止' } : {}),
          run,
        }
      })
    },

    retry: (id) => {
      const englishNode = id === 'translate' || id === 'en-sample' || id === 'en-batch' || id === 'en-preview'
      if (get().pipelineRunning || get().restoring) return
      const sharedNode =
        id === 'link' ||
        id === 'login' ||
        id === 'content' ||
        id === 'clean' ||
        id === 'vision' ||
        id === 'analyze' ||
        id === 'cover'
      const busy = sharedNode ? get().runningZh || get().runningEn : englishNode ? get().runningEn : get().runningZh
      if (busy) return
      if (id === 'clean') {
        void get().runClean()
        return
      }
      if (id === 'vision') {
        void get().runVision()
        return
      }
      if (id === 'analyze') {
        void get().runAnalyze()
        return
      }
      if (id === 'cover') {
        void get().runCover()
        return
      }
      if (id === 'translate') {
        void get().runTranslate()
        return
      }
      if (id === 'review') {
        if (hasStaleAnalysis(get().draft)) void get().runAnalyze()
        else void get().confirmAnalysis()
        return
      }
      if (id === 'sample') {
        void get().generateSample('zh')
        return
      }
      if (id === 'batch') {
        void get().runBatch('zh')
        return
      }
      if (id === 'preview') {
        void get().openPreview('zh')
        return
      }
      if (id === 'en-sample') {
        void get().generateSample('en')
        return
      }
      if (id === 'en-batch') {
        void get().runBatch('en')
        return
      }
      if (id === 'en-preview') {
        void get().openPreview('en')
        return
      }
      if (!get().draft.url) return
      const current = get().draft
      const parsed = parseLinkInput(current.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      const target = resolveLinkProjectTarget({ draft: current, url: parsed.url, history: get().history })
      if (current.source && target.id === current.id) {
        void beginJob(current, true)
        return
      }
      void (async () => {
        const draft = await prepareFetch(target, parsed)
        if (!draft) return
        await beginJob(draft, true)
      })()
    },

    runClean: async (options) => {
      const current = get().draft
      if (!current.source) return
      if (!options?.force && (get().runningZh || get().runningEn || get().pipelineRunning || get().restoring)) {
        set({ error: '当前任务还在运行，先点「停止」再清洗' })
        return
      }
      const draftId = current.id
      const epoch = runEpoch
      set((state) => ({
        runningZh: true,
        statusMessage: '清洗内容',
        error: null,
        selected: 'clean',
        run: { ...state.run, clean: runEntry('running', 'dedupe'), analyze: undefined },
      }))
      // 已经解析过内容时不再去重 imageUrls，避免打乱 noteContent / imagePlan 的 index。
      const hasDerived = Boolean(current.noteContent) || current.imagePlan.length > 0 || current.enImagePlan.length > 0
      const imageUrls = hasDerived ? current.source.imageUrls.slice() : [...new Set(current.source.imageUrls)]
      const source = {
        ...current.source,
        imageUrls,
        coverUrl: current.source.coverUrl || imageUrls[0] || '',
      }
      if (!isCurrentRun(epoch, draftId)) return
      set((state) => ({
        draft: { ...state.draft, source, updatedAt: nowIso() },
        run: { ...state.run, clean: doneRun('stats'), analyze: undefined },
      }))
      const saved = await persistDraft()
      set({
        runningZh: false,
        statusMessage: saved
          ? hasDerived
            ? '清洗完成（已有解析结果，跳过配图去重）'
            : '清洗完成'
          : '清洗结果保存失败',
      })
    },

    downloadSourceImages: async () => {
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      const urls = current.source?.imageUrls ?? []
      if (!current.source || urls.length === 0) {
        set((state) => ({ run: { ...state.run, content: doneRun('media') } }))
        await get().runAnalyze()
        return
      }
      downloadAbort?.abort()
      downloadAbort = new AbortController()
      const signal = downloadAbort.signal
      const images: string[] = new Array(urls.length).fill('')
      const failures: string[] = []
      let done = 0
      const queue = urls.map((url, index) => ({ url, index }))

      const worker = async (): Promise<void> => {
        for (;;) {
          const item = queue.shift()
          if (!item || signal.aborted) return
          try {
            const blob = await fetchLinkImage(item.url, signal)
            images[item.index] = await blobToDataUrl(blob)
            let width = 0
            let height = 0
            try {
              const bitmap = await createImageBitmap(blob)
              width = bitmap.width
              height = bitmap.height
              bitmap.close()
            } catch {
              /* 宽高只用于展示，取不到不影响流程 */
            }
            try {
              await replaceLinkImage({
                id: crypto.randomUUID(),
                draftId,
                index: item.index,
                kind: 'source',
                blob,
                mime: blob.type || 'image/webp',
                width,
                height,
                createdAt: Date.now(),
              })
            } catch (error) {
              if (signal.aborted) return
              failures.push(`第 ${item.index + 1} 张配图保存失败：${messageOf(error)}`)
            }
          } catch (error) {
            if (signal.aborted) return
            failures.push(`第 ${item.index + 1} 张配图下载失败：${messageOf(error)}`)
            // 兜底用远程地址，保证序号对齐；视觉模型侧仍可能访问成功。
            images[item.index] = item.url
          } finally {
            done += 1
            set((state) => ({
              images: [...images],
              statusMessage: `下载配图 ${done}/${urls.length}`,
              run: {
                ...state.run,
                content: runEntry('running', 'media', {
                  done,
                  total: urls.length,
                  startedAt: state.run.content?.startedAt ?? Date.now(),
                }),
              },
            }))
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(4, urls.length) }, () => worker()))
      if (signal.aborted) {
        set((state) => ({
          runningZh: false,
          run: { ...state.run, content: runEntry('aborted', 'media') },
          statusMessage: '已停止',
        }))
        return
      }
      if (!isCurrentRun(epoch, draftId)) return
      set((state) => ({
        images: [...images],
        draft: {
          ...state.draft,
          warnings: [...new Set([...state.draft.warnings, ...failures])].slice(0, 20),
          updatedAt: nowIso(),
        },
        run: { ...state.run, content: doneRun('media') },
        statusMessage: failures.length > 0 ? `配图下载完成，${failures.length} 张失败` : '配图下载完成',
        error: null,
      }))
      await persistDraft()
      if (images.filter(Boolean).length > 0) {
        await get().runVision()
      } else {
        await get().runAnalyze()
      }
    },

    loadSourceImages: async () => {
      const current = get().draft
      const epoch = runEpoch
      const urls = current.source?.imageUrls ?? []
      try {
        const rows = await listLinkImages(current.id)
        if (!isCurrentRun(epoch, current.id)) return
        const sources = rows.filter((row) => row.kind === 'source')
        if (sources.length === 0) {
          set({ images: urls })
          return
        }
        const images: string[] = urls.slice()
        for (const row of sources) {
          try {
            images[row.index] = await blobToDataUrl(row.blob)
          } catch {
            /* 单个 Blob 损坏时保留远程兜底 */
          }
        }
        set({ images })
      } catch {
        if (isCurrentRun(epoch, current.id)) set({ images: urls })
      }
    },

    runVision: async () => {
      const current = get().draft
      if (!current.source) return
      const draftId = current.id
      const epoch = runEpoch
      if (get().runningZh) {
        set({ error: '当前任务还在运行，先点「停止」再开始' })
        return
      }
      if (get().runningEn) get().stop('en')
      if (get().images.filter(Boolean).length === 0) {
        set({ error: '没有可解析的配图；抖音链接请重新抓取' })
        return
      }
      visionAbort?.abort()
      visionAbort = new AbortController()
      const signal = visionAbort.signal
      set((state) => ({
        runningZh: true,
        statusMessage: '逐图解析中',
        error: null,
        selected: 'vision',
        run: { ...state.run, vision: runEntry('running', 'ocr') },
      }))
      try {
        const source = current.source
        const structureProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
          set((state) => ({
            run: {
              ...state.run,
              vision: runEntry('running', 'structure', {
                detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                startedAt: state.run.vision?.startedAt ?? Date.now(),
              }),
            },
            statusMessage: `整理文案 · 已接收 ${progress.contentChars} 字`,
          }))
        })
        const result = await withProgress(structureProgress, () =>
          runLinkVision({
            source,
            images: get().images,
            signal,
            onPhase: (phase) => {
              set((state) => ({
                run: {
                  ...state.run,
                  vision: runEntry('running', phase, {
                    startedAt: state.run.vision?.startedAt ?? Date.now(),
                  }),
                },
                statusMessage: phase === 'ocr' ? '逐图解析中' : '整理文案中',
              }))
            },
            onProgress: (done, total) => {
              set((state) => ({
                run: {
                  ...state.run,
                  vision: runEntry('running', 'ocr', {
                    done,
                    total,
                    startedAt: state.run.vision?.startedAt ?? Date.now(),
                  }),
                },
                statusMessage: `逐图解析 ${done}/${total}`,
              }))
            },
            onStructureProgress: structureProgress.push,
          }),
        )
        if (!isCurrentRun(epoch, draftId)) return
        const content = stripNoteContent(result.content)
        const warnings = [...result.warnings]
        let planDrafts: ImagePlanDraft[] = []
        set((state) => ({
          run: {
            ...state.run,
            vision: runEntry('running', 'plan', {
              startedAt: state.run.vision?.startedAt ?? Date.now(),
            }),
          },
          statusMessage: '整理画面计划',
        }))
        try {
          const source = current.source
          const planProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
            set((state) => ({
              run: {
                ...state.run,
                vision: runEntry('running', 'plan', {
                  detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                  startedAt: state.run.vision?.startedAt ?? Date.now(),
                }),
              },
              statusMessage: `整理画面 · 已接收 ${progress.contentChars} 字`,
            }))
          })
          planDrafts = await withProgress(planProgress, () =>
            buildImagePlans({
              source,
              images: result.images,
              authorTerms: result.authorTerms,
              signal,
              onProgress: planProgress.push,
            }),
          )
        } catch (error) {
          if (isAbort(error) || signal.aborted) throw error
          warnings.push(`画面计划整理失败，生成时会再试一次：${messageOf(error)}`)
        }
        if (!isCurrentRun(epoch, draftId)) return
        const basePlans: LinkImagePlan[] = content.images.map((image) => ({
          index: image.index,
          sourceUrl: current.source?.imageUrls[image.index] ?? '',
          illustration: '',
          textLines: [],
          imageId: null,
          status: 'idle' as const,
        }))
        const plans = applyPlanDrafts(basePlans, planDrafts)
        set((state) => ({
          draft: {
            ...state.draft,
            noteContent: content,
            authorTerms: result.authorTerms,
            coverBrief: null,
            coverVersion: '',
            confirmedCoverVersion: '',
            coverSource: null,
            noteVisionVersion: state.draft.contentVersion,
            imagePlan: plans,
            enImagePlan: [],
            translation: null,
            translationVersion: '',
            enSampleVersion: '',
            confirmedEnSampleVersion: '',
            enSampleCheck: null,
            enPreviewedAt: '',
            previewedAt: '',
            sampleVersion: '',
            confirmedSampleVersion: '',
            sampleCheck: null,
            warnings: [...new Set([...state.draft.warnings, ...warnings])].slice(0, 20),
            updatedAt: nowIso(),
          },
          generated: {},
          generatedEn: {},
          generatedPartial: {},
          generatedPartialEn: {},
          run: {
            ...state.run,
            vision: doneRun('plan'),
            analyze: undefined,
            sample: undefined,
            batch: undefined,
            translate: undefined,
            'en-sample': undefined,
            'en-batch': undefined,
            preview: undefined,
            'en-preview': undefined,
          },
          statusMessage: '图片解析完成',
          error: null,
          runningZh: false,
        }))
        await deleteLinkImagesByKinds(draftId, ['sample', 'generated', 'sample-en', 'generated-en'])
        await persistDraft()
        await get().runAnalyze()
      } catch (error) {
        if (isAbort(error)) {
          set((state) => ({
            runningZh: false,
            run: { ...state.run, vision: runEntry('aborted', 'ocr') },
            statusMessage: '已停止',
          }))
          return
        }
        const message = messageOf(error)
        set((state) => ({
          runningZh: false,
          statusMessage: message,
          error: message,
          run: { ...state.run, vision: runEntry('error', 'ocr', { error: message }) },
        }))
      }
    },

    runAnalyze: async () => {
      const current = get().draft
      if (!current.source) return
      const draftId = current.id
      const epoch = runEpoch
      const contentVersion = current.contentVersion || nowIso()
      analyzeAbort?.abort()
      analyzeAbort = new AbortController()
      const signal = analyzeAbort.signal
      if (get().runningEn) get().stop('en')
      set((state) => ({
        runningZh: true,
        statusMessage: '分析中',
        error: null,
        selected: 'analyze',
        run: { ...state.run, analyze: runEntry('running', 'rules') },
      }))

      const warnings = [...current.warnings]
      let llm: LinkLlmInsight | undefined

      if (isLinkLlmConfigured()) {
        set((state) => ({
          run: {
            ...state.run,
            analyze: runEntry('running', 'llm', { startedAt: state.run.analyze?.startedAt ?? Date.now() }),
          },
        }))
        try {
          const source = current.source
          const analyzeProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
            set((state) => ({
              run: {
                ...state.run,
                analyze: runEntry('running', 'llm', {
                  detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                  startedAt: state.run.analyze?.startedAt ?? Date.now(),
                }),
              },
              statusMessage: `内容分析 · 已接收 ${progress.contentChars} 字`,
            }))
          })
          const text = await withProgress(analyzeProgress, () =>
            analyzeLinkText({
              source,
              platform: source.platform,
              signal,
              onProgress: analyzeProgress.push,
            }),
          )
          llm = {
            summary: text.summary,
            insights: text.insights,
            model: text.model,
          }
        } catch (error) {
          if (isAbort(error)) {
            set((state) => ({ runningZh: false, run: { ...state.run, analyze: runEntry('aborted', 'llm') } }))
            return
          }
          warnings.push(`模型洞察失败，已用规则分析：${messageOf(error)}`)
        }
      } else {
        warnings.push('未配置文本模型，使用规则分析')
      }

      if (!isCurrentRun(epoch, draftId)) return
      const analysis = analyzeLink(current.source, llm)
      set((state) => ({
        draft: {
          ...state.draft,
          analysis,
          contentVersion,
          analysisVersion: contentVersion,
          coverBrief: null,
          coverVersion: '',
          confirmedCoverVersion: '',
          coverSource: null,
          sampleCheck: null,
          imagePlan:
            state.draft.imagePlan.length > 0
              ? resetPlanOutputs(state.draft.imagePlan)
              : plansFromNoteContent(state.draft),
          translation: null,
          translationVersion: '',
          enImagePlan: [],
          enSampleVersion: '',
          confirmedEnSampleVersion: '',
          enSampleCheck: null,
          enPreviewedAt: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          confirmedVersion: '',
          previewedAt: '',
          warnings: [...new Set(warnings)].slice(0, 20),
          updatedAt: nowIso(),
        },
        generated: {},
        generatedEn: {},
        generatedPartial: {},
        generatedPartialEn: {},
        run: {
          ...state.run,
          analyze: doneRun(llm ? 'llm' : 'rules'),
          sample: undefined,
          batch: undefined,
          translate: undefined,
          'en-sample': undefined,
          'en-batch': undefined,
          preview: undefined,
          'en-preview': undefined,
        },
        selected: 'cover',
        runningZh: false,
        previewOpen: false,
        statusMessage: '分析完成',
        error: null,
      }))
      await deleteLinkImagesByKinds(draftId, ['sample', 'generated', 'sample-en', 'generated-en'])
      await persistDraft()
    },

    runCover: async () => {
      const current = get().draft
      if (!current.source) {
        set({ error: '还没有作品信息' })
        return
      }
      if (get().runningZh) {
        set({ error: '当前任务还在运行，先点「停止」再开始' })
        return
      }
      coverAbort?.abort()
      coverAbort = new AbortController()
      const signal = coverAbort.signal
      const draftId = current.id
      const epoch = runEpoch
      // 原封面文字优先取计划里的多行；没有再回退 OCR 文本块。
      let sourceLines = current.coverSource?.lines.length
        ? current.coverSource.lines
        : current.imagePlan[0]?.textLines.length
          ? current.imagePlan[0].textLines
          : (current.noteContent?.images[0]?.textBlocks.map((block) => block.text) ?? [])
      let sourceDescription =
        current.coverSource?.illustration ||
        current.imagePlan[0]?.illustration ||
        current.noteContent?.images[0]?.description ||
        ''
      const ocrWarnings: string[] = []
      set((state) => ({
        runningZh: true,
        statusMessage: '生成封面建议',
        error: null,
        selected: 'cover',
        run: { ...state.run, cover: runEntry('running', 'brief') },
      }))
      try {
        // 抖音这类封面不在 imageUrls 里：单独下载封面做一次 OCR，并按 contentVersion 缓存。
        if (needsCoverOcr(current) && current.source.coverUrl) {
          set((state) => ({
            run: { ...state.run, cover: runEntry('running', 'ocr') },
            statusMessage: '识别原封面',
          }))
          try {
            const blob = await fetchLinkImage(current.source.coverUrl, signal)
            const dataUrl = await blobToDataUrl(blob)
            const ocr = await parseLinkCoverImage({ source: current.source, image: dataUrl, signal })
            ocrWarnings.push(...ocr.warnings)
            if (ocr.lines.length > 0 || ocr.description) {
              sourceLines = ocr.lines.length > 0 ? ocr.lines : sourceLines
              sourceDescription = ocr.description || sourceDescription
              const coverSource = {
                lines: sourceLines,
                illustration: sourceDescription,
                ocrVersion: current.contentVersion,
                ocrSourceUrl: current.source.coverUrl,
              }
              set((state) => ({
                draft: { ...state.draft, coverSource, updatedAt: nowIso() },
                run: { ...state.run, cover: runEntry('running', 'brief') },
                statusMessage: '生成封面建议',
              }))
              // OCR 成功立刻落库，brief 失败或刷新后不会重复识别。
              await persistDraft()
            } else {
              ocrWarnings.push('原封面没有识别出文字，沿用现有封面文案')
            }
          } catch (error) {
            if (isAbort(error)) throw error
            ocrWarnings.push(`原封面识别失败，沿用现有封面文案：${messageOf(error)}`)
          }
          if (!isCurrentRun(epoch, draftId)) return
        } else if (!current.coverSource && (sourceLines.length > 0 || sourceDescription)) {
          // 小红书等封面已在逐图 OCR 里：留一份快照，方便后续恢复。
          set((state) => ({
            draft: {
              ...state.draft,
              coverSource: { lines: sourceLines, illustration: sourceDescription },
              updatedAt: nowIso(),
            },
          }))
        }
        const paragraphs = (current.noteContent?.segments ?? [])
          .filter((segment) => segment.selected)
          .map((segment) => segment.text)
        // 条数和标题都只认正文里的真实文字：数不出来就不给数字，标题必须引用事实现。
        const sourceTexts = [
          ...(current.noteContent?.segments.map((segment) => segment.text) ?? []),
          ...(current.noteContent?.images.flatMap((image) => image.textBlocks.map((block) => block.text)) ?? []),
          ...current.imagePlan.flatMap((plan) => plan.textLines),
        ]
        const episodeCount = countEpisodeFacts(sourceTexts)
        const facts = extractFacts(sourceTexts)
        const source = current.source
        const coverProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
          set((state) => ({
            run: {
              ...state.run,
              cover: runEntry('running', 'brief', {
                detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                startedAt: state.run.cover?.startedAt ?? Date.now(),
              }),
            },
            statusMessage: `封面建议 · 已接收 ${progress.contentChars} 字`,
          }))
        })
        const brief = await withProgress(coverProgress, () =>
          buildCoverBrief({
            source,
            summary: current.analysis?.summary,
            paragraphs,
            coverText: sourceLines,
            coverDescription: sourceDescription,
            episodeCount,
            facts,
            signal,
            onProgress: coverProgress.push,
          }),
        )
        if (!isCurrentRun(epoch, draftId)) return
        // 候选标题里的「6个」「第5条」也要过一遍校验，模型编的会被删掉；剩下的必须能对上真实素材。
        const titles = groundCoverTitles(sanitizeCandidateTitles(brief.titles, episodeCount), facts)
        const effectiveTitles = titles.length > 0 ? titles : brief.titles
        const selectedTitle = effectiveTitles[brief.selectedTitle] ?? effectiveTitles[0] ?? ''
        const merged = {
          ...brief,
          titles: effectiveTitles,
          selectedTitle: Math.min(brief.selectedTitle, effectiveTitles.length - 1),
          coverLines: mergeCoverLines(brief.coverLines, sourceLines, selectedTitle, episodeCount),
        }
        const coverVersion = coverVersionOf(merged)
        set((state) => ({
          draft: {
            ...state.draft,
            coverBrief: merged,
            coverVersion,
            confirmedCoverVersion: '',
            // 重新生成封面会改写交付正文和标题，旧的预览结果失效；
            // 文案确认只跟分析版本走，换封面不强制重新确认，否则单张和批量会被一起打断。
            previewedAt: '',
            warnings: [...new Set([...state.draft.warnings, ...ocrWarnings])].slice(0, 20),
            updatedAt: nowIso(),
          },
          run: { ...state.run, cover: runEntry('waiting', 'select') },
          statusMessage: '封面标题已生成，选一条再确认',
          runningZh: false,
          error: null,
        }))
        await persistDraft()
      } catch (error) {
        if (!isCurrentRun(epoch, draftId)) return
        if (isAbort(error)) {
          set((state) => ({
            runningZh: false,
            statusMessage: '已停止',
            run: { ...state.run, cover: runEntry('aborted', 'brief') },
          }))
          return
        }
        const message = messageOf(error)
        set((state) => ({
          runningZh: false,
          statusMessage: message,
          error: message,
          run: { ...state.run, cover: runEntry('error', 'brief', { error: message }) },
        }))
      }
    },

    selectCoverTitle: (index) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief) return
      const selectedTitle = Math.min(Math.max(0, Math.trunc(index)), brief.titles.length - 1)
      const title = brief.titles[selectedTitle] ?? brief.titles[0] ?? ''
      const lines = brief.coverLines.slice()
      const titleIndex = lines.findIndex((line) => line.role === 'title')
      const currentTitleLine = titleIndex >= 0 ? lines[titleIndex] : undefined
      if (currentTitleLine) lines[titleIndex] = { ...currentTitleLine, text: title }
      else lines.unshift({ role: 'title', text: title, fromSource: false })
      const next = { ...brief, selectedTitle, coverLines: lines.slice(0, 4), coverLine: title }
      const coverVersion = coverVersionOf(next)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion,
          // 换标题等于换版本，确认需要重做。
          confirmedCoverVersion: '',
          updatedAt: nowIso(),
        },
        error: null,
      }))
      // 首次点选直接确认；已经确认过封面时，换标题只更新选择，
      // 需要再点「确认封面」才重置第 1 张，避免误触清掉已生成的样图和批量状态。
      if (coverVersion && !current.confirmedCoverVersion) {
        get().confirmCover()
      } else if (coverVersion) {
        set({ statusMessage: '已换标题，点「确认封面」后生效' })
      }
    },

    updateCoverLine: (index, text) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief) return
      const lines = brief.coverLines.map((line, itemIndex) =>
        itemIndex === index ? { ...line, text: text.slice(0, 40), fromSource: false } : line,
      )
      const next = { ...brief, coverLines: lines, coverLine: lines[0]?.text ?? brief.coverLine }
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next),
          confirmedCoverVersion: '',
          updatedAt: nowIso(),
        },
        error: null,
      }))
    },

    addCoverLine: (role) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief || brief.coverLines.length >= 4) return
      const next = {
        ...brief,
        coverLines: [...brief.coverLines, { role, text: '', fromSource: false }],
      }
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next),
          confirmedCoverVersion: '',
          updatedAt: nowIso(),
        },
        error: null,
      }))
    },

    removeCoverLine: (index) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief || brief.coverLines.length <= 1) return
      const lines = brief.coverLines.filter((_, itemIndex) => itemIndex !== index)
      const next = { ...brief, coverLines: lines, coverLine: lines[0]?.text ?? brief.coverLine }
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next),
          confirmedCoverVersion: '',
          updatedAt: nowIso(),
        },
        error: null,
      }))
    },

    resetCoverLinesFromSource: () => {
      const current = get().draft
      const brief = current.coverBrief
      const source = current.coverSource
      if (!brief || !source) return
      const title = brief.titles[brief.selectedTitle] ?? brief.titles[0] ?? ''
      const lines = mergeCoverLines([], source.lines, title)
      const next = { ...brief, coverLines: lines, coverLine: lines[0]?.text ?? brief.coverLine }
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next),
          confirmedCoverVersion: '',
          updatedAt: nowIso(),
        },
        error: null,
      }))
    },

    restoreOriginalCover: () => {
      const current = get().draft
      const source = current.coverSource
      if (!source) {
        set({ error: '还没有原封面快照' })
        return
      }
      const plans = current.imagePlan.map((plan) =>
        plan.index === 0
          ? {
              ...plan,
              textLines: source.lines.slice(),
              illustration: source.illustration,
              imageId: null,
              status: 'idle' as const,
            }
          : plan,
      )
      set((state) => ({
        draft: {
          ...state.draft,
          imagePlan: plans,
          confirmedCoverVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          updatedAt: nowIso(),
        },
        run: { ...state.run, cover: undefined, sample: undefined, batch: undefined },
        error: null,
        statusMessage: '已恢复原封面文案',
      }))
      void persistDraft()
    },

    confirmCover: () => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief) {
        set({ error: '还没有封面标题，先生成一次' })
        return
      }
      const coverVersion = coverVersionOf(brief)
      if (!coverVersion) {
        set({ error: '封面标题为空，请重新生成' })
        return
      }
      const title = brief.titles[brief.selectedTitle] ?? brief.titles[0] ?? ''
      const textLines = brief.coverLines
        .map((line) => line.text.trim())
        .filter(Boolean)
        .slice(0, 4)
      if (textLines.length === 0) textLines.push(brief.coverLine || title)
      // 覆盖前留一份原封面快照，之后可以随时恢复。
      const coverSource =
        current.coverSource ??
        (current.imagePlan[0]
          ? { lines: current.imagePlan[0].textLines.slice(), illustration: current.imagePlan[0].illustration }
          : null)
      // 封面占用第 1 张：样图直接生成它，批量会跳过已确认的槽位。
      // 旧项目可能没有 imagePlan，先按已解析图片补回基础槽位。
      const basePlans = current.imagePlan.length > 0 ? current.imagePlan : plansFromNoteContent(current)
      const plans = basePlans.map((plan) =>
        plan.index === 0
          ? {
              ...plan,
              illustration: brief.coverVisual || plan.illustration,
              textLines: textLines.filter(Boolean),
              imageId: null,
              status: 'idle' as const,
            }
          : plan,
      )
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: brief,
          coverVersion,
          confirmedCoverVersion: coverVersion,
          coverSource,
          imagePlan: plans,
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          updatedAt: nowIso(),
        },
        run: {
          ...state.run,
          cover: doneRun('select'),
          review: undefined,
          sample: undefined,
          batch: undefined,
        },
        error: null,
        statusMessage: '封面已确认，可以生成样图',
      }))
      void persistDraft()
    },

    confirmAnalysis: async () => {
      const current = get().draft
      if (!current.analysis) {
        set({ error: '还没有分析结果' })
        return
      }
      if (current.analysisVersion !== current.contentVersion) {
        set({ error: '内容已更新，请重新分析后再确认' })
        return
      }
      // 封面标题决定最终交付的标题、正文和标签，没有生成封面不允许确认。
      if (!current.coverBrief) {
        set({ error: '先生成封面标题再确认', selected: 'cover' })
        return
      }
      set((state) => ({
        draft: { ...state.draft, confirmedVersion: state.draft.analysisVersion, updatedAt: nowIso() },
        run: { ...state.run, review: doneRun('confirm') },
        error: null,
        statusMessage: '已确认文案',
      }))
      await persistDraft()
      // 不再自动弹预览：预览要等封面和图片都定稿。封面已选好就直接出样图。
      if (isCoverConfirmed(get().draft)) {
        await get().generateSample('zh')
        return
      }
      set({ selected: 'cover', statusMessage: '已确认文案，选一条封面标题完成确认' })
    },

    runTranslate: async () => {
      const current = get().draft
      if (!current.source || !current.noteContent) return
      const draftId = current.id
      const epoch = runEpoch
      if (get().runningEn) {
        set({ enError: '英文链路还在运行，先点「停止」再翻译' })
        return
      }
      if (get().pipelineRunning || get().restoring) {
        set({ enError: '抓取或恢复还在进行，稍后再翻译' })
        return
      }
      if (!isConfirmed(current)) {
        set({ error: '先完成人工确认，再翻译英文' })
        return
      }
      translateAbort?.abort()
      translateAbort = new AbortController()
      const signal = translateAbort.signal
      set((state) => ({
        runningEn: true,
        enStatusMessage: '翻译英文文案与图上文字',
        enError: null,
        selected: 'translate',
        run: { ...state.run, translate: runEntry('running', 'text') },
      }))
      try {
        const planProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
          set((state) => ({
            run: {
              ...state.run,
              translate: runEntry('running', 'text', {
                detail: `整理画面 · 已接收 ${progress.contentChars} 字`,
                startedAt: state.run.translate?.startedAt ?? Date.now(),
              }),
            },
            enStatusMessage: `整理画面 · 已接收 ${progress.contentChars} 字`,
          }))
        })
        const plans = await withProgress(planProgress, () =>
          ensureImagePlans({
            draftId,
            signal,
            onProgress: planProgress.push,
          }),
        )
        if (!isCurrentRun(epoch, draftId)) return
        if (plans.length === 0) {
          throw new AppError({ kind: 'validation', message: '还没有可翻译的图片计划' })
        }
        const source = current.source
        const segments = current.noteContent.segments
        const translateProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
          set((state) => ({
            run: {
              ...state.run,
              translate: runEntry('running', 'text', {
                detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                startedAt: state.run.translate?.startedAt ?? Date.now(),
              }),
            },
            enStatusMessage: `翻译英文 · 已接收 ${progress.contentChars} 字`,
          }))
        })
        const translation = await withProgress(translateProgress, () =>
          translateLinkContent({
            source,
            noteContent: { segments },
            plans,
            analysis: current.analysis,
            authorTerms: current.authorTerms,
            sourceTitle: current.coverBrief?.titles[current.coverBrief.selectedTitle] || undefined,
            signal,
            onProgress: translateProgress.push,
          }),
        )
        if (!isCurrentRun(epoch, draftId)) return
        const enPlans = plans.map((plan) => ({
          ...plan,
          illustration: translation.imageIllustrations[plan.index] ?? '',
          textLines: translation.imageLines[plan.index] ?? [],
          imageId: null,
          status: 'idle' as const,
        }))
        set((state) => ({
          draft: {
            ...state.draft,
            translation,
            translationVersion: state.draft.contentVersion,
            enImagePlan: enPlans,
            enSampleVersion: '',
            confirmedEnSampleVersion: '',
            enSampleCheck: null,
            enPreviewedAt: '',
            updatedAt: nowIso(),
          },
          run: { ...state.run, translate: doneRun('images') },
          generatedEn: {},
          generatedPartialEn: {},
          enStatusMessage: '英文翻译完成',
          enError: null,
          runningEn: false,
        }))
        const saved = await persistDraft()
        if (saved) await deleteLinkImagesByKinds(draftId, ['sample-en', 'generated-en'])
      } catch (error) {
        if (isAbort(error)) {
          set((state) => ({
            runningEn: false,
            run: { ...state.run, translate: runEntry('aborted', 'text') },
            enStatusMessage: '已停止',
          }))
          return
        }
        const message = messageOf(error)
        set((state) => ({
          runningEn: false,
          enStatusMessage: message,
          enError: message,
          run: { ...state.run, translate: runEntry('error', 'text', { error: message }) },
        }))
      }
    },

    updateGenerationConfig: (patch) => {
      const current = get().draft
      const next: GenerationConfig = { ...current.generationConfig, ...patch }
      if (
        next.styleNote === current.generationConfig.styleNote &&
        next.useReference === current.generationConfig.useReference &&
        next.coverUseReference === current.generationConfig.coverUseReference &&
        next.signature === current.generationConfig.signature &&
        next.size === current.generationConfig.size
      ) {
        return
      }
      const withConfig = { ...current, generationConfig: next }
      const zhStale = isSampleVersionStale(withConfig, 'zh')
      const enStale = isSampleVersionStale(withConfig, 'en')
      const before = get()
      if (zhStale) {
        for (const url of Object.values(before.generated)) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        }
      }
      if (enStale) {
        for (const url of Object.values(before.generatedEn)) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        }
      }
      set((state) => ({
        draft: {
          ...state.draft,
          generationConfig: next,
          ...(zhStale
            ? {
                imagePlan: resetPlanOutputs(state.draft.imagePlan),
                sampleVersion: '',
                confirmedSampleVersion: '',
                sampleCheck: null,
                previewedAt: '',
              }
            : {}),
          ...(enStale
            ? {
                enImagePlan: resetPlanOutputs(state.draft.enImagePlan),
                enSampleVersion: '',
                confirmedEnSampleVersion: '',
                enSampleCheck: null,
                enPreviewedAt: '',
              }
            : {}),
          updatedAt: nowIso(),
        },
        ...(zhStale ? { generated: {}, statusMessage: '生成配置已修改，请重新生成并确认样图' } : {}),
        ...(enStale ? { generatedEn: {}, enStatusMessage: '生成配置已修改，请重新生成并确认英文样图' } : {}),
      }))
      schedulePersist()
    },

    generateSample: async (language = 'zh') => {
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      const english = language === 'en'
      if (!current.source || !current.noteContent) {
        set({ error: '先完成图片解析' })
        return
      }
      const source = current.source
      if (!current.confirmedVersion) {
        set({ error: '先在人工确认节点确认文案' })
        return
      }
      if (!english && !isCoverConfirmed(current)) {
        set({ error: '先在封面节点选一条标题并确认', selected: 'cover' })
        return
      }
      if (english && (!current.translation || hasStaleTranslation(current))) {
        set({ error: '先完成英文翻译，再生成英文样图' })
        return
      }
      if (english ? get().runningEn : get().runningZh) {
        set(
          english
            ? { enError: '英文链路还在运行，先点「停止」再继续' }
            : { error: '当前任务还在运行，先点「停止」再开始' },
        )
        return
      }
      if (get().pipelineRunning || get().restoring) {
        set(english ? { enError: '抓取或恢复还在进行，稍后再生成' } : { error: '抓取或恢复还在进行，稍后再生成' })
        return
      }
      const basePlans = plansFor(current, language)
      const first = basePlans[0]
      if (!first) {
        set({ error: '没有可生成的图片' })
        return
      }
      const controller = new AbortController()
      if (english) {
        generateEnAbort?.abort()
        generateEnAbort = controller
      } else {
        generateZhAbort?.abort()
        generateZhAbort = controller
      }
      const signal = controller.signal
      set((state) => ({
        ...(english
          ? { runningEn: true, enStatusMessage: '整理画面并生成英文样图', enError: null }
          : { runningZh: true, statusMessage: '整理画面并生成样图', error: null }),
        selected: english ? 'en-sample' : 'sample',
        run: english
          ? { ...state.run, 'en-sample': runEntry('running', 'plan') }
          : { ...state.run, sample: runEntry('running', 'plan') },
      }))
      try {
        let plans: LinkImagePlan[]
        if (english) {
          plans = plansFor(get().draft, 'en')
        } else {
          const planProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
            set((state) => ({
              run: {
                ...state.run,
                sample: runEntry('running', 'plan', {
                  detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                  startedAt: state.run.sample?.startedAt ?? Date.now(),
                }),
              },
              statusMessage: `整理画面 · 已接收 ${progress.contentChars} 字`,
            }))
          })
          plans = await withProgress(planProgress, () =>
            ensureImagePlans({
              draftId,
              signal,
              onProgress: planProgress.push,
            }),
          )
        }
        if (!isCurrentRun(epoch, draftId)) return
        const samplePlan = plans[0]
        if (!samplePlan) {
          throw new AppError({ kind: 'validation', message: '生成计划为空' })
        }
        set((state) => ({
          draft: english
            ? {
                ...state.draft,
                enImagePlan: state.draft.enImagePlan.map((item) =>
                  item.index === samplePlan.index ? { ...item, status: 'generating' as const } : item,
                ),
              }
            : {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.index === samplePlan.index ? { ...item, status: 'generating' as const } : item,
                ),
              },
          run: english
            ? { ...state.run, 'en-sample': runEntry('running', 'generate', { done: 0, total: 1 }) }
            : { ...state.run, sample: runEntry('running', 'generate', { done: 0, total: 1 }) },
        }))
        let sampleCheck: TextVerifyResult | null = null
        const warnings = [...current.warnings]
        // 抖音等平台的封面不在 imageUrls 里，参考图单独从 coverUrl 补一次。
        let sampleReference = get().images[samplePlan.index]
        if (!english && !sampleReference) {
          const coverUrl = get().draft.source?.coverUrl
          if (coverUrl) {
            try {
              sampleReference = await blobToDataUrl(await fetchLinkImage(coverUrl, signal))
            } catch {
              warnings.push('原封面参考图下载失败，已改用纯文生图')
            }
          }
        }
        const checked = await (async () => {
          try {
            return await generateCheckedImage({
              source,
              plan: samplePlan,
              config: get().draft.generationConfig,
              language,
              // 中文样图就是封面：用选中的标题和封面版式，并默认带原封面参考图。
              title: english
                ? get().draft.translation?.title
                : (current.coverBrief?.titles[current.coverBrief.selectedTitle] ?? undefined),
              authorTerms: current.authorTerms,
              variant: english ? 'page' : 'cover',
              useReference: english ? undefined : get().draft.generationConfig.coverUseReference,
              referenceDataUrl: sampleReference,
              signal,
              onPartial: (dataUrl) => {
                set((state) =>
                  english
                    ? { generatedPartialEn: { ...state.generatedPartialEn, [samplePlan.index]: dataUrl } }
                    : { generatedPartial: { ...state.generatedPartial, [samplePlan.index]: dataUrl } },
                )
              },
            })
          } catch (error) {
            if (isAbort(error)) {
              set((state) => ({
                ...(english
                  ? { runningEn: false, enStatusMessage: '已停止', generatedPartialEn: {} }
                  : { runningZh: false, statusMessage: '已停止', generatedPartial: {} }),
                run: english
                  ? { ...state.run, 'en-sample': runEntry('aborted', 'generate') }
                  : { ...state.run, sample: runEntry('aborted', 'generate') },
              }))
              return null
            }
            throw error
          }
        })()
        if (!checked) return
        if (checked.warning) warnings.push(checked.warning)
        sampleCheck = checked.check
        const result = checked.result
        if (!isCurrentRun(epoch, draftId)) return
        const saved = await putLinkImageDataUrl({
          draftId,
          index: samplePlan.index,
          kind: english ? 'sample-en' : 'sample',
          dataUrl: result.dataUrl,
          prompt: result.prompt,
          seed: result.seed,
        })
        const nextPlans = plans.map((plan) =>
          plan.index === samplePlan.index ? { ...plan, imageId: saved.id, status: 'sample' as const } : plan,
        )
        const sampleVersion = sampleVersionOf({
          analysisVersion: current.analysisVersion,
          config: get().draft.generationConfig,
          language,
          plans: nextPlans,
        })
        if (english) {
          set((state) => ({
            draft: {
              ...state.draft,
              enImagePlan: nextPlans,
              enSampleVersion: sampleVersion,
              confirmedEnSampleVersion: '',
              enSampleCheck: sampleCheck,
              warnings: [...new Set(warnings)].slice(0, 20),
              updatedAt: nowIso(),
            },
            generated: state.generated,
            generatedEn: { ...state.generatedEn, [samplePlan.index]: result.dataUrl },
            generatedPartialEn: {},
            run: { ...state.run, 'en-sample': runEntry('waiting', 'confirm') },
            enStatusMessage: sampleCheck?.matched ? '英文样图已生成，文字校对通过' : '英文样图已生成，请检查校对结果',
            enError: null,
            runningEn: false,
          }))
        } else {
          set((state) => ({
            draft: {
              ...state.draft,
              imagePlan: nextPlans,
              sampleVersion,
              confirmedSampleVersion: '',
              sampleCheck,
              warnings: [...new Set(warnings)].slice(0, 20),
              updatedAt: nowIso(),
            },
            generated: { ...state.generated, [samplePlan.index]: result.dataUrl },
            generatedPartial: {},
            run: { ...state.run, sample: runEntry('waiting', 'confirm') },
            statusMessage: sampleCheck?.matched ? '样图已生成，文字校对通过' : '样图已生成，请检查校对结果',
            error: null,
            runningZh: false,
          }))
        }
        await persistDraft()
      } catch (error) {
        if (!isCurrentRun(epoch, draftId)) return
        if (isAbort(error)) {
          set((state) => ({
            ...(english
              ? { runningEn: false, enStatusMessage: '已停止', generatedPartialEn: {} }
              : { runningZh: false, statusMessage: '已停止', generatedPartial: {} }),
            draft: english
              ? {
                  ...state.draft,
                  enImagePlan: state.draft.enImagePlan.map((item) =>
                    item.status === 'generating' ? { ...item, status: 'idle' as const } : item,
                  ),
                }
              : {
                  ...state.draft,
                  imagePlan: state.draft.imagePlan.map((item) =>
                    item.status === 'generating' ? { ...item, status: 'idle' as const } : item,
                  ),
                },
            run: english
              ? { ...state.run, 'en-sample': runEntry('aborted', 'generate') }
              : { ...state.run, sample: runEntry('aborted', 'generate') },
          }))
          return
        }
        const message = messageOf(error)
        set((state) => ({
          ...(english
            ? { runningEn: false, enStatusMessage: message, enError: message, generatedPartialEn: {} }
            : { runningZh: false, statusMessage: message, error: message, generatedPartial: {} }),
          draft: english
            ? {
                ...state.draft,
                enImagePlan: state.draft.enImagePlan.map((item) =>
                  item.status === 'generating' ? { ...item, status: 'error' as const } : item,
                ),
                // 失败时显式清版本，避免旧样图的确认继续放行批量生成。
                enSampleVersion: '',
                confirmedEnSampleVersion: '',
                enSampleCheck: null,
                warnings: [...new Set([...state.draft.warnings, message])].slice(0, 20),
              }
            : {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.status === 'generating' ? { ...item, status: 'error' as const } : item,
                ),
                sampleVersion: '',
                confirmedSampleVersion: '',
                sampleCheck: null,
                warnings: [...new Set([...state.draft.warnings, message])].slice(0, 20),
              },
          run: english
            ? { ...state.run, 'en-sample': runEntry('error', 'generate', { error: message }) }
            : { ...state.run, sample: runEntry('error', 'generate', { error: message }) },
        }))
      }
    },

    confirmSample: (language = 'zh') => {
      const current = get().draft
      const english = language === 'en'
      const hasImage = english ? hasEnSampleImage(current) : hasSampleImage(current)
      const version = english ? current.enSampleVersion : current.sampleVersion
      if (!hasImage) {
        set(english ? { enError: '还没有生成英文样图' } : { error: '还没有生成样图' })
        return
      }
      const expected = computeSampleVersion(current, language)
      if (!version || !expected || expected !== version) {
        set(
          english
            ? { enError: '英文样图配置或图片计划已变化，请重新生成' }
            : { error: '样图配置或图片计划已变化，请重新生成' },
        )
        return
      }
      set((state) => ({
        draft: english
          ? { ...state.draft, confirmedEnSampleVersion: state.draft.enSampleVersion, updatedAt: nowIso() }
          : { ...state.draft, confirmedSampleVersion: state.draft.sampleVersion, updatedAt: nowIso() },
        run: english ? { ...state.run, 'en-sample': doneRun('confirm') } : { ...state.run, sample: doneRun('confirm') },
        ...(english
          ? { enError: null, enStatusMessage: '英文样图已确认，可以批量生成' }
          : { error: null, statusMessage: '样图已确认，可以批量生成' }),
      }))
      void persistDraft()
    },

    runBatch: async (language = 'zh') => {
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      const source = current.source
      const english = language === 'en'
      if (!source) return
      const sampleVersion = english ? current.enSampleVersion : current.sampleVersion
      const confirmedSample = english ? current.confirmedEnSampleVersion : current.confirmedSampleVersion
      if (!confirmedSample || confirmedSample !== sampleVersion) {
        set(english ? { enError: '先确认英文样图再批量生成' } : { error: '先确认样图再批量生成' })
        return
      }
      const expectedVersion = computeSampleVersion(current, language)
      if (!expectedVersion || expectedVersion !== sampleVersion) {
        set(
          english
            ? { enError: '英文样图与当前配置不一致，请重新生成并确认样图' }
            : { error: '样图与当前配置不一致，请重新生成并确认样图' },
        )
        return
      }
      if (english ? get().runningEn : get().runningZh) {
        set(
          english
            ? { enError: '英文链路还在运行，先点「停止」再继续' }
            : { error: '当前任务还在运行，先点「停止」再开始' },
        )
        return
      }
      if (get().pipelineRunning || get().restoring) {
        set(
          english ? { enError: '抓取或恢复还在进行，稍后再批量生成' } : { error: '抓取或恢复还在进行，稍后再批量生成' },
        )
        return
      }
      const targets = plansFor(current, language).filter((plan) => !isPlanComplete(plan))
      if (targets.length === 0) {
        set(english ? { enStatusMessage: '所有英文图都已生成' } : { statusMessage: '所有图片都已生成' })
        return
      }
      const controller = new AbortController()
      if (english) {
        generateEnAbort?.abort()
        generateEnAbort = controller
      } else {
        generateZhAbort?.abort()
        generateZhAbort = controller
      }
      const signal = controller.signal
      const config = get().draft.generationConfig
      set((state) => ({
        ...(english
          ? { runningEn: true, enStatusMessage: `批量生成英文图 0/${targets.length}`, enError: null }
          : { runningZh: true, statusMessage: `批量生成 0/${targets.length}`, error: null }),
        selected: english ? 'en-batch' : 'batch',
        run: english
          ? { ...state.run, 'en-batch': runEntry('running', 'generate', { done: 0, total: targets.length }) }
          : { ...state.run, batch: runEntry('running', 'generate', { done: 0, total: targets.length }) },
      }))
      let done = 0
      const failures: string[] = []
      const queue = targets.slice()
      const worker = async (): Promise<void> => {
        for (;;) {
          if (signal.aborted) return
          if (!isCurrentRun(epoch, draftId)) return
          const plan = queue.shift()
          if (!plan) return
          set((state) => ({
            draft: english
              ? {
                  ...state.draft,
                  enImagePlan: state.draft.enImagePlan.map((item) =>
                    item.index === plan.index ? { ...item, status: 'generating' as const } : item,
                  ),
                }
              : {
                  ...state.draft,
                  imagePlan: state.draft.imagePlan.map((item) =>
                    item.index === plan.index ? { ...item, status: 'generating' as const } : item,
                  ),
                },
          }))
          try {
            const checked = await generateCheckedImage({
              source,
              plan,
              config,
              language,
              title: english ? get().draft.translation?.title : undefined,
              authorTerms: get().draft.authorTerms,
              referenceDataUrl: get().images[plan.index],
              signal,
              onPartial: (dataUrl) => {
                set((state) =>
                  english
                    ? { generatedPartialEn: { ...state.generatedPartialEn, [plan.index]: dataUrl } }
                    : { generatedPartial: { ...state.generatedPartial, [plan.index]: dataUrl } },
                )
              },
            })
            const result = checked.result
            if (!isCurrentRun(epoch, draftId)) return
            const saved = await putLinkImageDataUrl({
              draftId,
              index: plan.index,
              kind: english ? 'generated-en' : 'generated',
              dataUrl: result.dataUrl,
              prompt: result.prompt,
              seed: result.seed,
            })
            done += 1
            set((state) => {
              const { [plan.index]: _partial, ...restPartials } = english
                ? state.generatedPartialEn
                : state.generatedPartial
              return {
                draft: english
                  ? {
                      ...state.draft,
                      enImagePlan: state.draft.enImagePlan.map((item) =>
                        item.index === plan.index ? { ...item, imageId: saved.id, status: 'done' as const } : item,
                      ),
                      updatedAt: nowIso(),
                    }
                  : {
                      ...state.draft,
                      imagePlan: state.draft.imagePlan.map((item) =>
                        item.index === plan.index ? { ...item, imageId: saved.id, status: 'done' as const } : item,
                      ),
                      updatedAt: nowIso(),
                    },
                generated: english ? state.generated : { ...state.generated, [plan.index]: result.dataUrl },
                generatedEn: english ? { ...state.generatedEn, [plan.index]: result.dataUrl } : state.generatedEn,
                ...(english ? { generatedPartialEn: restPartials } : { generatedPartial: restPartials }),
                ...(english
                  ? { enStatusMessage: `批量生成英文图 ${done}/${targets.length}` }
                  : { statusMessage: `批量生成 ${done}/${targets.length}` }),
                run: english
                  ? {
                      ...state.run,
                      'en-batch': runEntry('running', 'generate', {
                        done,
                        total: targets.length,
                        startedAt: state.run['en-batch']?.startedAt ?? Date.now(),
                      }),
                    }
                  : {
                      ...state.run,
                      batch: runEntry('running', 'generate', {
                        done,
                        total: targets.length,
                        startedAt: state.run.batch?.startedAt ?? Date.now(),
                      }),
                    },
              }
            })
            await persistDraft()
          } catch (error) {
            if (isAbort(error)) return
            const message = messageOf(error)
            failures.push(`第 ${plan.index + 1} 张：${message}`)
            set((state) => {
              const { [plan.index]: _partial, ...restPartials } = english
                ? state.generatedPartialEn
                : state.generatedPartial
              return {
                draft: english
                  ? {
                      ...state.draft,
                      enImagePlan: state.draft.enImagePlan.map((item) =>
                        item.index === plan.index ? { ...item, status: 'error' as const } : item,
                      ),
                    }
                  : {
                      ...state.draft,
                      imagePlan: state.draft.imagePlan.map((item) =>
                        item.index === plan.index ? { ...item, status: 'error' as const } : item,
                      ),
                    },
                ...(english ? { generatedPartialEn: restPartials } : { generatedPartial: restPartials }),
                run: english
                  ? {
                      ...state.run,
                      'en-batch': runEntry('running', 'generate', {
                        done,
                        total: targets.length,
                        startedAt: state.run['en-batch']?.startedAt ?? Date.now(),
                      }),
                    }
                  : {
                      ...state.run,
                      batch: runEntry('running', 'generate', {
                        done,
                        total: targets.length,
                        startedAt: state.run.batch?.startedAt ?? Date.now(),
                      }),
                    },
              }
            })
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(2, targets.length) }, () => worker()))
      if (!isCurrentRun(epoch, draftId)) return
      await persistDraft()
      if (signal.aborted) {
        set((state) => ({
          ...(english
            ? { runningEn: false, enStatusMessage: '已停止', generatedPartialEn: {} }
            : { runningZh: false, statusMessage: '已停止', generatedPartial: {} }),
          draft: english
            ? {
                ...state.draft,
                enImagePlan: state.draft.enImagePlan.map((item) =>
                  item.status === 'generating' ? { ...item, status: 'idle' as const } : item,
                ),
              }
            : {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.status === 'generating' ? { ...item, status: 'idle' as const } : item,
                ),
              },
          run: english
            ? { ...state.run, 'en-batch': runEntry('aborted', 'generate') }
            : { ...state.run, batch: runEntry('aborted', 'generate') },
        }))
        return
      }
      set((state) => ({
        ...(english
          ? {
              runningEn: false,
              enStatusMessage: failures.length > 0 ? `英文批量完成，${failures.length} 张失败` : '英文批量生成完成',
              enError: failures[0] ?? null,
              generatedPartialEn: {},
            }
          : {
              runningZh: false,
              statusMessage: failures.length > 0 ? `批量完成，${failures.length} 张失败` : '批量生成完成',
              error: failures[0] ?? null,
              generatedPartial: {},
            }),
        run: english ? { ...state.run, 'en-batch': doneRun('generate') } : { ...state.run, batch: doneRun('generate') },
      }))
    },

    regenerateImage: async (index, language = 'zh') => {
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      const english = language === 'en'
      if (!current.source) {
        set({ error: '还没有作品信息，先抓取链接' })
        return
      }
      if (english ? get().runningEn : get().runningZh) {
        set(
          english
            ? { enError: '英文链路还在运行，先点「停止」再继续' }
            : { error: '当前任务还在运行，先点「停止」再继续' },
        )
        return
      }
      if (get().pipelineRunning || get().restoring) {
        set(english ? { enError: '抓取或恢复还在进行，稍后再重试' } : { error: '抓取或恢复还在进行，稍后再重试' })
        return
      }
      const plan = plansFor(current, language).find((item) => item.index === index)
      if (!plan) {
        set(english ? { enError: '找不到这张图，刷新后再试' } : { error: '找不到这张图，刷新后再试' })
        return
      }
      if (!english) {
        if (!canGenerateSingleImage(current)) {
          set({ error: '先在封面节点确认标题，并在人工确认节点确认文案，再单张生成' })
          return
        }
        // 第 0 张是封面槽位，必须走样图链路，避免 page 版式覆盖封面且确认仍有效。
        if (plan.index === 0) {
          await get().generateSample('zh')
          return
        }
      }
      const sampleVersion = english ? current.enSampleVersion : current.sampleVersion
      const confirmedSample = english ? current.confirmedEnSampleVersion : current.confirmedSampleVersion
      if (english) {
        if (!confirmedSample || confirmedSample !== sampleVersion) {
          set({ enError: '英文样图配置已变化，请回到「英文样图」重新确认后再重试' })
          return
        }
      }
      // 已有样图基线时仍校验一致性；没有基线说明用户是在批量前单张看效果。
      if (sampleVersion) {
        const expectedVersion = computeSampleVersion(current, language)
        if (!expectedVersion || expectedVersion !== sampleVersion) {
          set(
            english
              ? { enError: '英文样图与当前配置不一致，请重新生成并确认样图' }
              : { error: '样图与当前配置不一致，请重新生成并确认样图' },
          )
          return
        }
      }
      const controller = new AbortController()
      if (english) {
        generateEnAbort?.abort()
        generateEnAbort = controller
      } else {
        generateZhAbort?.abort()
        generateZhAbort = controller
      }
      const signal = controller.signal
      const config = get().draft.generationConfig
      set((state) => ({
        ...(english
          ? { runningEn: true, enStatusMessage: `重新生成英文图第 ${index + 1} 张`, enError: null }
          : { runningZh: true, statusMessage: `重新生成第 ${index + 1} 张`, error: null }),
        selected: english ? 'en-batch' : 'batch',
        run: english
          ? { ...state.run, 'en-batch': runEntry('running', 'generate', { done: 0, total: 1 }) }
          : { ...state.run, batch: runEntry('running', 'generate', { done: 0, total: 1 }) },
      }))
      try {
        const checked = await generateCheckedImage({
          source: current.source,
          plan,
          config,
          language,
          title: english ? get().draft.translation?.title : undefined,
          authorTerms: current.authorTerms,
          referenceDataUrl: get().images[index],
          signal,
          onPartial: (dataUrl) => {
            set((state) =>
              english
                ? { generatedPartialEn: { ...state.generatedPartialEn, [index]: dataUrl } }
                : { generatedPartial: { ...state.generatedPartial, [index]: dataUrl } },
            )
          },
        })
        const result = checked.result
        if (!isCurrentRun(epoch, draftId)) return
        const saved = await putLinkImageDataUrl({
          draftId,
          index,
          kind: english ? 'generated-en' : 'generated',
          dataUrl: result.dataUrl,
          prompt: result.prompt,
          seed: result.seed,
        })
        set((state) => ({
          draft: english
            ? {
                ...state.draft,
                enImagePlan: state.draft.enImagePlan.map((item) =>
                  item.index === index ? { ...item, imageId: saved.id, status: 'done' as const } : item,
                ),
                updatedAt: nowIso(),
              }
            : {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.index === index ? { ...item, imageId: saved.id, status: 'done' as const } : item,
                ),
                updatedAt: nowIso(),
              },
          generated: english ? state.generated : { ...state.generated, [index]: result.dataUrl },
          generatedEn: english ? { ...state.generatedEn, [index]: result.dataUrl } : state.generatedEn,
          ...(english ? { generatedPartialEn: {} } : { generatedPartial: {} }),
          run: english
            ? { ...state.run, 'en-batch': doneRun('generate') }
            : { ...state.run, batch: doneRun('generate') },
          ...(english
            ? { enStatusMessage: `英文图第 ${index + 1} 张已重新生成`, enError: null, runningEn: false }
            : { statusMessage: `第 ${index + 1} 张已重新生成`, error: null, runningZh: false }),
        }))
        await persistDraft()
      } catch (error) {
        if (isAbort(error)) {
          set((state) => ({
            ...(english
              ? { runningEn: false, enStatusMessage: '已停止', generatedPartialEn: {} }
              : { runningZh: false, statusMessage: '已停止', generatedPartial: {} }),
            run: english
              ? { ...state.run, 'en-batch': runEntry('aborted', 'generate') }
              : { ...state.run, batch: runEntry('aborted', 'generate') },
          }))
          return
        }
        const message = messageOf(error)
        set((state) => ({
          ...(english
            ? { runningEn: false, enStatusMessage: message, enError: message, generatedPartialEn: {} }
            : { runningZh: false, statusMessage: message, error: message, generatedPartial: {} }),
          run: english
            ? { ...state.run, 'en-batch': runEntry('error', 'generate', { error: message }) }
            : { ...state.run, batch: runEntry('error', 'generate', { error: message }) },
          draft: english
            ? {
                ...state.draft,
                enImagePlan: state.draft.enImagePlan.map((item) =>
                  item.index === index ? { ...item, status: 'error' as const } : item,
                ),
              }
            : {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.index === index ? { ...item, status: 'error' as const } : item,
                ),
              },
        }))
        await persistDraft()
      }
    },

    refreshGeneratedImages: async () => {
      const current = get().draft
      if (!current.id) return
      const epoch = runEpoch
      try {
        const rows = await listLinkImages(current.id)
        if (!isCurrentRun(epoch, current.id)) return
        const generated: Record<number, string> = {}
        const generatedEn: Record<number, string> = {}
        for (const url of [...Object.values(get().generated), ...Object.values(get().generatedEn)]) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        }
        for (const [index, row] of selectPlanImageRecords(rows, current.imagePlan, 'zh')) {
          generated[index] = URL.createObjectURL(row.blob)
        }
        for (const [index, row] of selectPlanImageRecords(rows, current.enImagePlan, 'en')) {
          generatedEn[index] = URL.createObjectURL(row.blob)
        }
        set({ generated, generatedEn })
      } catch {
        /* 读取失败不阻塞流程 */
      }
    },

    openPreview: async (language = 'zh') => {
      const current = get().draft
      if (language === 'en') {
        if (!current.translation) {
          set({ enError: '还没有英文翻译' })
          return
        }
        if (hasStaleTranslation(current)) {
          set({ enError: '翻译已过期，请重新翻译后再预览' })
          return
        }
        set((state) => ({
          previewOpen: true,
          previewLanguage: 'en',
          selected: 'en-preview',
          draft: { ...state.draft, enPreviewedAt: nowIso(), updatedAt: nowIso() },
          run: { ...state.run, 'en-preview': doneRun('open') },
          enError: null,
          enStatusMessage: '已打开英文预览',
        }))
        await persistDraft()
        return
      }
      if (!current.analysis) {
        set({ error: '还没有分析结果' })
        return
      }
      if (!isConfirmed(current)) {
        set({ error: '先确认分析结果，再打开预览' })
        return
      }
      if (hasStaleAnalysis(current)) {
        set({ error: '内容已更新，请重新分析并确认' })
        return
      }
      set((state) => ({
        previewOpen: true,
        previewLanguage: 'zh',
        selected: 'preview',
        draft: { ...state.draft, previewedAt: nowIso(), updatedAt: nowIso() },
        run: { ...state.run, preview: doneRun('open') },
        error: null,
        statusMessage: '已打开预览',
      }))
      await persistDraft()
    },

    closePreview: () => set({ previewOpen: false }),

    loadHistory: async () => {
      try {
        set({ history: await listLinkProjects() })
      } catch (error) {
        set({ error: `读取历史失败：${messageOf(error)}` })
      }
    },

    loadProject: async (id) => {
      const jobId = get().jobId
      nextEpoch()
      abortAll()
      if (jobId) void cancelLinkJob(jobId)
      try {
        const record = await getLinkProject(id)
        if (!record) {
          forgetCurrent()
          set({ error: '记录不存在或已删除', restoring: false })
          return
        }
        const nodes = deriveLinkNodes({ draft: record.draft, run: {} })
        const target =
          nodes.find((node) => node.status === 'error') ??
          nodes.find((node) => node.status === 'waiting_human') ??
          nodes.find((node) => node.status === 'ready') ??
          nodes[nodes.length - 1]
        revokeGeneratedUrls()
        rememberCurrent(record.draft.id)
        set({
          draft: record.draft,
          run: {},
          selected: target?.id ?? 'link',
          images: [],
          generated: {},
          generatedEn: {},
          generatedPartial: {},
          generatedPartialEn: {},
          jobId: null,
          runningZh: false,
          runningEn: false,
          pipelineRunning: false,
          restoring: true,
          previewOpen: false,
          previewLanguage: 'zh',
          statusMessage: '',
          enStatusMessage: '',
          error: null,
          enError: null,
        })
        await Promise.all([get().refreshGeneratedImages(), get().loadSourceImages()])
        if (get().draft.id === record.draft.id) set({ restoring: false })
      } catch (error) {
        set({ error: `打开记录失败：${messageOf(error)}`, restoring: false })
      }
    },

    deleteProject: async (id) => {
      await get().deleteProjects([id])
    },

    deleteProjects: async (ids) => {
      const unique = [...new Set(ids)]
      if (unique.length === 0) return
      try {
        await deleteLinkProjects(unique)
        await deleteLinkImagesByDrafts(unique)
        await get().loadHistory()
        if (unique.includes(get().draft.id)) get().newDraft()
      } catch (error) {
        set({ error: `删除失败：${messageOf(error)}` })
      }
    },

    dedupeProjects: async () => {
      try {
        const records = await listLinkProjects()
        const current = currentLinkDraftId()
        const { keep, remove } = pickProjectWinners(records)
        // 正在抓取的新项目还没有 source，保留当前这条，避免刷新后 URL 丢失。
        const removeIds = remove
          .filter((record) => !(record.id === current && !record.draft.source))
          .map((record) => record.id)
        if (removeIds.length === 0) {
          await get().loadHistory()
          return 0
        }
        await deleteLinkProjects(removeIds)
        await deleteLinkImagesByDrafts(removeIds)
        if (current && removeIds.includes(current)) {
          const removed = remove.find((record) => record.id === current)
          const key = removed ? projectKeyOfRecord(removed) : ''
          const winner = keep.find((record) => projectKeyOfRecord(record) === key)
          if (winner) await get().loadProject(winner.id)
          else {
            forgetCurrent()
            get().newDraft()
          }
        }
        await get().loadHistory()
        set({ statusMessage: `已合并 ${removeIds.length} 条重复项目` })
        return removeIds.length
      } catch (error) {
        set({ error: `合并重复项目失败：${messageOf(error)}` })
        return 0
      }
    },

    renameProject: async (id, name) => {
      const trimmed = name.trim().slice(0, 80)
      if (!trimmed) return
      try {
        await renameLinkProject(id, trimmed)
        if (id === get().draft.id) {
          set((state) => ({
            draft: { ...state.draft, projectName: trimmed },
            statusMessage: '项目已改名',
          }))
        }
        await get().loadHistory()
      } catch (error) {
        set({ error: `改名失败：${messageOf(error)}` })
      }
    },

    newDraft: () => {
      nextEpoch()
      get().stop()
      abortAll()
      forgetCurrent()
      revokeGeneratedUrls()
      set({
        draft: createEmptyLinkDraft(),
        run: {},
        selected: 'link',
        images: [],
        generated: {},
        generatedEn: {},
        generatedPartial: {},
        generatedPartialEn: {},
        jobId: null,
        runningZh: false,
        runningEn: false,
        pipelineRunning: false,
        restoring: false,
        previewOpen: false,
        previewLanguage: 'zh',
        statusMessage: '',
        enStatusMessage: '',
        error: null,
        enError: null,
      })
    },

    checkHealth: async () => {
      try {
        set({ health: await checkLinkHealth() })
      } catch {
        set({ health: { ego: false, platforms: [] } })
      }
    },

    saveCurrent: async () => {
      const current = get().draft
      if (!current.url && !current.source) return
      const existing = get().history.find((record) => record.id === current.id)
      if (existing?.draft.source && !current.source) return
      await persistDraft()
    },
  }
})
