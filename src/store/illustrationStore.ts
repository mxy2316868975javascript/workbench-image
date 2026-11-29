/**
 * 正文配图 Store：严格按小黑 skill 的五步流程。
 *
 * 图片生成不在这里排队：每条 shot 通过 MainStorePort.submitTask 提交一个
 * count=1 的任务，历史、看板、并发、重试、操作日志都由主 store 负责。
 */
import { useSyncExternalStore } from 'react'
import { useExternalStoreSelector } from './selector'
import { mainStorePort } from './store'
import type { MainStorePort } from './ports'
import {
  deleteIllustrationProject,
  listIllustrationProjects,
  loadIllustrationSettings,
  putIllustrationProject,
  saveIllustrationSettings,
} from '../lib/db/illustration'
import { loadVisionSettings } from '../lib/db/reverse'
import { ipStudioStore } from './ipStudioStore'
import type { GroupIpProfile } from '../lib/ip-studio/types'
import {
  generateIllustrationPlan,
  replanShot as requestReplanShot,
} from '../lib/illustration/plan'
import { generateComposition } from '../lib/illustration/composition'
import { buildQaFixPrompt, requestIllustrationQa } from '../lib/illustration/qa'
import { buildNoTextShotPrompt, buildShotFilename, buildShotPrompt } from '../lib/illustration/prompt'
import { buildAdhdPanelPrompt } from '../lib/illustration/adhd-prompt'
import {
  DEFAULT_ADHD_CARDS,
  generateAdhdDeck as requestAdhdDeck,
} from '../lib/illustration/adhd-script'
import { buildClassicPanelPrompt, buildComicPanelParams } from '../lib/comic/prompt'
import {
  DEFAULT_CLASSIC_PAGES,
  generateClassicScript as requestClassicScript,
} from '../lib/comic/classic-script'
import {
  buildExtractPages,
  generateClassicVisuals,
  splitClassicCouplets,
} from '../lib/comic/classic-extract'
import { rewriteClassicPageCopy } from '../lib/comic/classic-rewrite'
import { waitForTaskCompletion } from '../lib/task-wait'
import { pageFilename } from '../lib/comic/page'
import {
  buildAdhdMarkdown,
  buildPagesMarkdown,
  buildPublishMarkdown,
  fallbackPublish,
} from '../lib/comic/publish'
import {
  renderAdhdCard,
  renderClassicPage,
  renderSinglePage,
} from '../lib/illustration/render/raster'
import type { ComicSlot } from '../lib/illustration/render/scene'
import { slugifyTitle } from '../lib/illustration/prompt'
import {
  buildQaMarkdown,
  buildShotListMarkdown,
  packageFolderName,
} from '../lib/illustration/package'
import { createZip, type ZipEntry } from '../lib/zip'
import {
  createEmptyProject,
  defaultIpSnapshot,
  paragraphAt,
  sanitizeProject,
  shotImageId,
  shotTaskStatus,
} from '../lib/illustration/project'
import { formatEndpoint, previewText, startOperation } from '../lib/operation-log'
import { downloadBlobAs, toPngBlob, uid } from '../lib/image-utils'
import { applyUpstreamSync } from '../lib/illustration/source-sync'
import {
  DEFAULT_ILLUSTRATION_SETTINGS,
  type AdhdCard,
  type AdhdDeck,
  type ClassicComic,
  type ComicCell,
  type ComicPage,
  type GenParams,
  type IllustrationPublish,
  type IllustrationProject,
  type IllustrationSettings,
  type IllustrationShot,
  type ReverseProject,
} from '../lib/types'

export type IllustrationStep = 1 | 2 | 3 | 4 | 5

/** 同一个配图项目下互斥的内容形态。 */
export type IllustrationContentMode = 'single' | 'classic' | 'adhd'

export interface IllustrationAppState {
  loaded: boolean
  projects: Record<string, IllustrationProject>
  projectOrder: string[]
  activeProjectId: string | null
  activeStep: IllustrationStep
  settings: IllustrationSettings
  settingsOpen: boolean
  ipLibrary: GroupIpProfile[]
  planning: boolean
  planError?: string
  actionError?: string
  replanning: Record<string, boolean>
  composing: Record<string, boolean>
  qaRunning: Record<string, boolean>
  qaError?: string
  /** 当前内容形态；与项目数据独立，切换不覆盖其他形态 */
  contentMode: IllustrationContentMode
  /** 古风双格单页文案重写中的页面 */
  classicRewriting: Record<string, boolean>
  /** ADHD 卡片重写中的卡片 */
  adhdRewriting: Record<string, boolean>
  comicGenerating: boolean
  comicError?: string
  comicRendering: boolean
  exporting: boolean
  exportError?: string
  lightbox: { shotIds: string[]; index: number } | null
}

interface Internal {
  aborts: Map<string, AbortController>
  pollers: Map<string, AbortController>
  persistTimers: Map<string, ReturnType<typeof setTimeout>>
}

const MUTATING_SHOT_FIELDS: Array<keyof IllustrationShot> = [
  'afterParagraph',
  'theme',
  'coreIdea',
  'structure',
  'characterAction',
  'elements',
  'labels',
  'composition',
]

function emptyShot(now = Date.now()): IllustrationShot {
  return {
    id: uid('ish_'),
    afterParagraph: 0,
    theme: '',
    coreIdea: '',
    structure: '概念隐喻',
    characterAction: '',
    elements: [],
    labels: [],
    updatedAt: now,
  }
}

function generationParams(main: MainStorePort): GenParams {
  return {
    ...main.getSettings().defaultParams,
    size: '1536x1024',
    background: 'auto',
    output_format: 'png',
  }
}

export class IllustrationStore {
  private state: IllustrationAppState = {
    loaded: false,
    projects: {},
    projectOrder: [],
    activeProjectId: null,
    activeStep: 1,
    settings: { ...DEFAULT_ILLUSTRATION_SETTINGS },
    settingsOpen: false,
    ipLibrary: [],
    planning: false,
    replanning: {},
    composing: {},
    qaRunning: {},
    contentMode: 'single',
    classicRewriting: {},
    adhdRewriting: {},
    comicGenerating: false,
    comicRendering: false,
    exporting: false,
    lightbox: null,
  }

  private internal: Internal = {
    aborts: new Map(),
    pollers: new Map(),
    persistTimers: new Map(),
  }

  private listeners = new Set<() => void>()
  private initPromise: Promise<void> | null = null
  private readonly main: MainStorePort

  constructor(main: MainStorePort = mainStorePort) {
    this.main = main
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  getState = () => this.state

  private set(patch: Partial<IllustrationAppState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((cb) => cb())
  }

  /** 根据项目已有数据决定默认进入哪种形态；有容器就保留，避免刷新后跳回单张 */
  private modeOf(project?: IllustrationProject): IllustrationContentMode {
    if (!project) return 'single'
    if (project.adhd) return 'adhd'
    if (project.classic) return 'classic'
    return 'single'
  }

  /* ---------------- 初始化 ---------------- */

  init() {
    this.initPromise ??= this.doInit()
    return this.initPromise
  }

  /** 备份导入后强制从 IndexedDB 重新读取项目。 */
  async reload() {
    for (const controller of this.internal.aborts.values()) controller.abort()
    for (const controller of this.internal.pollers.values()) controller.abort()
    this.internal.aborts.clear()
    this.internal.pollers.clear()
    this.set({
      planning: false,
      replanning: {},
      composing: {},
      qaRunning: {},
      lightbox: null,
      planError: undefined,
      actionError: undefined,
      qaError: undefined,
      contentMode: 'single',
      classicRewriting: {},
      adhdRewriting: {},
      comicGenerating: false,
      comicError: undefined,
    })
    this.initPromise = this.doInit()
    await this.initPromise
  }

  private async doInit() {
    try {
      const [settings, projects] = await Promise.all([
        loadIllustrationSettings(),
        listIllustrationProjects(),
      ])
      // IP 工坊是唯一权威来源；旧版 IP 会自动迁移成 legacy 投影。
      await ipStudioStore.init()
      await ipStudioStore.refreshGroupProfiles()
      const map: Record<string, IllustrationProject> = {}
      for (const project of projects) map[project.id] = project
      this.set({
        loaded: true,
        projects: map,
        projectOrder: projects.map((project) => project.id),
        activeProjectId: projects[0]?.id ?? null,
        contentMode: this.modeOf(projects[0]),
        settings,
        ipLibrary: ipStudioStore.getState().groupProfiles,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ loaded: true, planError: `配图项目加载失败：${msg}` })
      this.main.log('error', `配图项目加载失败：${msg}（可刷新页面重试）`)
    }
  }

  /* ---------------- 项目 ---------------- */

  createProject() {
    const project = createEmptyProject()
    this.set({
      projects: { ...this.state.projects, [project.id]: project },
      projectOrder: [project.id, ...this.state.projectOrder],
      activeProjectId: project.id,
      activeStep: 1,
      planError: undefined,
      actionError: undefined,
      contentMode: 'single',
      comicError: undefined,
    })
    void putIllustrationProject(project)
    this.main.log('info', '新建正文配图项目')
  }

  /** 从小红书/反推交接创建配图项目：持久化并设为当前项目。 */
  async importProject(project: IllustrationProject): Promise<IllustrationProject> {
    const sanitized = sanitizeProject(project)
    if (!sanitized) throw new Error('交接的配图项目数据不完整')
    this.set({
      projects: { ...this.state.projects, [sanitized.id]: sanitized },
      projectOrder: [sanitized.id, ...this.state.projectOrder.filter((id) => id !== sanitized.id)],
      activeProjectId: sanitized.id,
      activeStep: 1,
      planError: undefined,
      actionError: undefined,
      contentMode: this.modeOf(sanitized),
      comicError: undefined,
    })
    await putIllustrationProject(sanitized)
    this.main.log('info', `已创建正文配图项目：${sanitized.title}`)
    return sanitized
  }

  async deleteProject(id: string) {
    const project = this.state.projects[id]
    if (project) {
      if (this.state.activeProjectId === id) {
        this.internal.aborts.get('plan')?.abort()
        this.internal.aborts.get('classic')?.abort()
        this.internal.aborts.get('adhd')?.abort()
      }
      for (const shot of project.shots) {
        this.internal.aborts.get(`comp:${shot.id}`)?.abort()
        this.internal.aborts.get(`qa:${shot.id}`)?.abort()
        this.internal.pollers.get(shot.id)?.abort()
      }
    }
    const timer = this.internal.persistTimers.get(id)
    if (timer) clearTimeout(timer)
    this.internal.persistTimers.delete(id)
    await deleteIllustrationProject(id)
    const projects = { ...this.state.projects }
    delete projects[id]
    const order = this.state.projectOrder.filter((projectId) => projectId !== id)
    const nextActiveId = this.state.activeProjectId === id ? order[0] ?? null : this.state.activeProjectId
    this.set({
      projects,
      projectOrder: order,
      activeProjectId: nextActiveId,
      ...(this.state.activeProjectId === id
        ? { contentMode: this.modeOf(nextActiveId ? projects[nextActiveId] : undefined) }
        : {}),
    })
    this.main.log('warn', '配图项目已删除')
  }

  setActiveProject(id: string) {
    this.set({
      activeProjectId: id,
      planError: undefined,
      actionError: undefined,
      contentMode: this.modeOf(this.state.projects[id]),
      comicError: undefined,
    })
  }

  /** 从反推交接卡打开已创建的配图项目；内存缺失时先重载。 */
  async openProject(id: string) {
    if (!this.state.projects[id]) await this.reload()
    this.set({
      activeProjectId: id,
      planError: undefined,
      actionError: undefined,
      contentMode: this.modeOf(this.state.projects[id]),
      comicError: undefined,
    })
  }

  setActiveStep(step: IllustrationStep) {
    this.set({ activeStep: step })
  }

  activeProject(): IllustrationProject | null {
    return this.state.activeProjectId
      ? this.state.projects[this.state.activeProjectId] ?? null
      : null
  }

  private updateProject(id: string, mutator: (project: IllustrationProject) => IllustrationProject, persistNow = false) {
    const current = this.state.projects[id]
    if (!current) return
    const updated = { ...mutator(current), updatedAt: Date.now() }
    this.set({ projects: { ...this.state.projects, [id]: updated } })
    const existing = this.internal.persistTimers.get(id)
    if (existing) clearTimeout(existing)
    if (persistNow) {
      this.internal.persistTimers.delete(id)
      void putIllustrationProject(updated)
    } else {
      const timer = setTimeout(() => {
        this.internal.persistTimers.delete(id)
        const latest = this.state.projects[id]
        if (latest) void putIllustrationProject(latest)
      }, 600)
      this.internal.persistTimers.set(id, timer)
    }
  }

  updateTitle(projectId: string, title: string) {
    this.updateProject(projectId, (project) => ({ ...project, title }))
  }

  updateArticle(projectId: string, article: string) {
    this.updateProject(projectId, (project) => ({
      ...project,
      article,
      articleUpdatedAt: Date.now(),
    }))
  }

  /**
   * 用上游反推项目的最新文章覆盖当前配图项目。
   * 上游项目由调用方传入，避免 illustrationStore 反向依赖 reverseStore。
   * 现有 shot 不删除，由 isPlanStale 提示重新生成策略。
   */
  syncFromSource(projectId: string, upstream: ReverseProject) {
    const current = this.state.projects[projectId]
    if (!current || !upstream.groupPlan) return
    const next = applyUpstreamSync(current, upstream)
    this.updateProject(projectId, () => next, true)
    this.set({ planError: undefined, actionError: undefined })
    this.main.log('success', '已同步反推侧最新文章')
  }

  /* ---------------- shot list ---------------- */

  addShot() {
    const project = this.activeProject()
    if (!project) return
    this.updateProject(project.id, (current) => ({
      ...current,
      shots: [...current.shots, emptyShot()],
    }))
  }

  updateShot(shotId: string, patch: Partial<IllustrationShot>) {
    const project = this.activeProject()
    if (!project) return
    const now = Date.now()
    const mutatesSpec = MUTATING_SHOT_FIELDS.some((field) => field in patch)
    this.updateProject(project.id, (current) => ({
      ...current,
      shots: current.shots.map((shot) =>
        shot.id === shotId
          ? {
              ...shot,
              ...patch,
              // 只有改动生成规格时才更新 updatedAt，避免人工通过把图标记成“内容已改”
              updatedAt: mutatesSpec ? now : shot.updatedAt,
              ...(mutatesSpec ? { qa: undefined, manualApproved: undefined } : {}),
            }
          : shot,
      ),
    }))
  }

  removeShot(shotId: string) {
    const project = this.activeProject()
    if (!project) return
    this.internal.aborts.get(`comp:${shotId}`)?.abort()
    this.internal.aborts.get(`qa:${shotId}`)?.abort()
    this.internal.pollers.get(shotId)?.abort()
    this.updateProject(project.id, (current) => ({
      ...current,
      shots: current.shots.filter((shot) => shot.id !== shotId),
    }))
  }

  moveShot(shotId: string, delta: number) {
    const project = this.activeProject()
    if (!project) return
    this.updateProject(project.id, (current) => {
      const index = current.shots.findIndex((shot) => shot.id === shotId)
      const next = index + delta
      if (index < 0 || next < 0 || next >= current.shots.length) return current
      const shots = [...current.shots]
      ;[shots[index], shots[next]] = [shots[next], shots[index]]
      return { ...current, shots }
    })
  }

  async generatePlan(targetCount?: number) {
    const project = this.activeProject()
    if (!project || this.state.planning) return
    if (this.main.isDemo()) {
      this.set({ planError: '演示模式不会调用真实文本端点' })
      return
    }
    if (!project.article.trim()) {
      this.set({ planError: '文章还是空的，先粘贴正文' })
      return
    }
    const trace = startOperation({
      groupId: `${project.id}:plan`,
      groupTitle: `${project.title || '正文配图'} · 配图策略`,
      workspace: 'manga',
      kind: 'text.plan',
      title: '生成配图策略',
      model: this.state.settings.textModel,
      modelSource: 'manga-settings',
      endpoint: formatEndpoint(this.state.settings.textBaseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      request: {
        preview: previewText(project.article),
        chars: project.article.length,
      },
      links: { projectId: project.id },
    })
    const controller = new AbortController()
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 120000)
    this.internal.aborts.set('plan', controller)
    this.set({ planning: true, planError: undefined })
    this.main.log('info', `开始生成配图策略（模型 ${this.state.settings.textModel}）`)
    try {
      const result = await generateIllustrationPlan({
        textSettings: this.state.settings,
        article: project.article,
        title: project.title,
        targetCount,
        characterName: project.ip.mode === 'custom' ? project.ip.name : '小黑',
        styleBrief: project.source?.styleBrief,
        signal: controller.signal,
        trace,
      })
      const now = Date.now()
      this.updateProject(
        project.id,
        (current) => ({
          ...current,
          title:
            !current.title.trim() || current.title === '未命名配图' ? result.title : current.title,
          shots: result.shots,
          planGeneratedAt: now,
        }),
        true,
      )
      this.set({ activeStep: 2 })
      for (const warning of result.warnings) this.main.log('warn', warning)
      trace.finish({ preview: `${result.shots.length} 条配图策略` })
      this.main.log('success', `配图策略完成：${result.shots.length} 条`)
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      if (aborted) trace.cancel(timedOut ? '请求超时' : '用户取消')
      else trace.fail(err)
      const msg = aborted
        ? timedOut
          ? '配图策略请求超时（120 秒），请重试或换更快的文本模型'
          : '已取消'
        : err instanceof Error
          ? err.message
          : String(err)
      this.set({ planError: msg })
      this.main.log(
        aborted ? 'warn' : 'error',
        `配图策略${aborted ? (timedOut ? `超时：${msg}` : '已取消') : `失败：${msg}`}`,
      )
    } finally {
      clearTimeout(timeout)
      this.internal.aborts.delete('plan')
      this.set({ planning: false })
    }
  }

  async replanShot(shotId: string, instruction?: string) {
    const project = this.activeProject()
    const shot = project?.shots.find((item) => item.id === shotId)
    if (!project || !shot || this.state.replanning[shotId]) return
    if (this.main.isDemo()) {
      this.set({ actionError: '演示模式不会调用真实文本端点' })
      return
    }
    const trace = startOperation({
      groupId: `${project.id}:shot:${shotId}`,
      groupTitle: `${project.title || '正文配图'} · 单条策略`,
      workspace: 'manga',
      kind: 'text.plan',
      title: `重写配图策略 · ${shot.theme || '未命名'}`,
      model: this.state.settings.textModel,
      modelSource: 'manga-settings',
      endpoint: formatEndpoint(this.state.settings.textBaseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      request: { preview: previewText(shot.coreIdea), chars: shot.coreIdea.length },
      links: { projectId: project.id, itemId: shotId },
    })
    const controller = new AbortController()
    this.internal.aborts.set(`replan:${shotId}`, controller)
    this.set({ replanning: { ...this.state.replanning, [shotId]: true }, actionError: undefined })
    try {
      const next = await requestReplanShot({
        textSettings: this.state.settings,
        article: project.article,
        shot,
        instruction,
        characterName: project.ip.mode === 'custom' ? project.ip.name : '小黑',
        styleBrief: project.source?.styleBrief,
        signal: controller.signal,
        trace,
      })
      this.updateProject(
        project.id,
        (current) => ({
          ...current,
          shots: current.shots.map((item) =>
            item.id === shotId
              ? {
                  ...item,
                  afterParagraph: next.afterParagraph,
                  theme: next.theme,
                  coreIdea: next.coreIdea,
                  structure: next.structure,
                  characterAction: next.characterAction,
                  elements: next.elements,
                  labels: next.labels,
                  composition: undefined,
                  promptSnapshot: undefined,
                  taskId: undefined,
                  generatedAt: undefined,
                  qa: undefined,
                  manualApproved: undefined,
                  updatedAt: Date.now(),
                }
              : item,
          ),
        }),
        true,
      )
      trace.finish({ preview: next.theme })
      this.main.log('success', `配图策略已重写：${next.theme}`)
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      if (aborted) trace.cancel('用户取消')
      else trace.fail(err)
      const msg = aborted ? '已取消' : err instanceof Error ? err.message : String(err)
      this.set({ actionError: msg })
      this.main.log(aborted ? 'warn' : 'error', `单条策略${aborted ? '已取消' : `失败：${msg}`}`)
    } finally {
      this.internal.aborts.delete(`replan:${shotId}`)
      this.set({ replanning: { ...this.state.replanning, [shotId]: false } })
    }
  }

  /* ---------------- IP ---------------- */

  async refreshIpLibrary() {
    try {
      await ipStudioStore.init()
      await ipStudioStore.refreshGroupProfiles()
      this.set({ ipLibrary: ipStudioStore.getState().groupProfiles })
    } catch {
      /* IP 工坊不可用时保留旧列表 */
    }
  }

  setIpMode(mode: 'xiaohei' | 'custom') {
    const project = this.activeProject()
    if (!project) return
    this.updateProject(project.id, (current) => ({
      ...current,
      ip: mode === 'xiaohei' ? defaultIpSnapshot() : { ...defaultIpSnapshot(), mode: 'custom', name: '原创 IP' },
      useIpReference: mode === 'custom',
    }), true)
  }

  selectIp(id: string) {
    const project = this.activeProject()
    const ip = this.state.ipLibrary.find((item) => item.id === id)
    if (!project || !ip) return
    this.updateProject(project.id, (current) => ({
      ...current,
      ip: {
        mode: 'custom',
        id: ip.id,
        name: ip.name,
        brief: ip.brief,
        appearance: ip.appearance,
        outfit: ip.outfit,
        colors: ip.colors,
        personality: ip.personality,
        templateId: ip.templateId,
        sheetBlob: ip.sheetBlob,
        sheetMime: ip.sheetBlob?.type || undefined,
      },
      useIpReference: !!ip.sheetBlob,
    }), true)
  }

  setUseIpReference(value: boolean) {
    const project = this.activeProject()
    if (!project) return
    this.updateProject(project.id, (current) => ({ ...current, useIpReference: value }), true)
  }

  setAutoQa(value: boolean) {
    const project = this.activeProject()
    if (!project) return
    this.updateProject(project.id, (current) => ({ ...current, autoQa: value }), true)
  }

  /* ---------------- 生成 ---------------- */

  private compileShot(project: IllustrationProject, shot: IllustrationShot): string {
    const fields = {
      theme: shot.theme,
      structure: shot.structure,
      coreIdea: shot.coreIdea,
      characterAction: shot.characterAction,
      composition: shot.composition ?? '',
      elements: shot.elements,
      labels: shot.labels,
    }
    const noText =
      shot.template === 'caption-v1' || project.template === 'single-caption-v1'
    return noText ? buildNoTextShotPrompt(fields, project.ip) : buildShotPrompt(fields, project.ip)
  }

  private currentTask(shot: IllustrationShot) {
    return shot.taskId ? this.main.getTask(shot.taskId) : undefined
  }

  async composeShot(shotId: string, instruction?: string): Promise<string | null> {
    const project = this.activeProject()
    const shot = project?.shots.find((item) => item.id === shotId)
    if (!project || !shot || this.state.composing[shotId]) return null
    if (this.main.isDemo()) {
      this.set({ actionError: '演示模式不会调用真实文本端点' })
      return null
    }
    const trace = startOperation({
      groupId: `${project.id}:shot:${shotId}`,
      groupTitle: `${project.title || '正文配图'} · 构图 · ${shot.theme || '未命名'}`,
      workspace: 'manga',
      kind: 'text.composition',
      title: `发明构图 · ${shot.theme || '未命名'}`,
      model: this.state.settings.textModel,
      modelSource: 'manga-settings',
      endpoint: formatEndpoint(this.state.settings.textBaseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      request: { preview: previewText(shot.coreIdea), chars: shot.coreIdea.length },
      links: { projectId: project.id, itemId: shotId },
    })
    const controller = new AbortController()
    this.internal.aborts.set(`comp:${shotId}`, controller)
    this.set({ composing: { ...this.state.composing, [shotId]: true }, actionError: undefined })
    try {
      const composition = await generateComposition({
        textSettings: this.state.settings,
        input: {
          theme: shot.theme,
          coreIdea: shot.coreIdea,
          structure: shot.structure,
          characterAction: shot.characterAction,
          elements: shot.elements,
          labels: shot.labels,
          characterName: project.ip.mode === 'custom' ? project.ip.name : '小黑',
        },
        paragraphText: paragraphAt(project.article, shot.afterParagraph),
        instruction,
        signal: controller.signal,
        trace,
      })
      this.updateProject(
        project.id,
        (current) => ({
          ...current,
          shots: current.shots.map((item) =>
            item.id === shotId
              ? { ...item, composition, qa: undefined, manualApproved: undefined, updatedAt: Date.now() }
              : item,
          ),
        }),
        true,
      )
      trace.finish({ preview: composition })
      return composition
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      if (aborted) trace.cancel('用户取消')
      else trace.fail(err)
      const msg = aborted ? '已取消' : err instanceof Error ? err.message : String(err)
      this.set({ actionError: msg })
      this.main.log(aborted ? 'warn' : 'error', `构图${aborted ? '已取消' : `失败：${msg}`}`)
      return null
    } finally {
      this.internal.aborts.delete(`comp:${shotId}`)
      this.set({ composing: { ...this.state.composing, [shotId]: false } })
    }
  }

  async generateShot(shotId: string) {
    let project = this.activeProject()
    if (!project) return
    if (this.main.isDemo()) {
      this.set({ actionError: '演示模式不会调用真实生图端点' })
      return
    }
    let shot = project.shots.find((item) => item.id === shotId)
    if (!shot) return
    const currentTask = this.currentTask(shot)
    if (currentTask?.status === 'running') {
      this.main.log('warn', `「${shot.theme || '未命名'}」正在生成中，已跳过`)
      return
    }
    if (!shot.composition?.trim()) {
      const composition = await this.composeShot(shotId)
      if (!composition) return
      const latest = this.activeProject()
      if (!latest) return
      project = latest
      shot = latest.shots.find((item) => item.id === shotId)
      if (!shot) return
    }
    let prompt: string
    try {
      prompt = this.compileShot(project, shot)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ actionError: msg })
      this.main.log('warn', `无法生成：${msg}`)
      return
    }
    const refs =
      project.ip.mode === 'custom' && project.useIpReference && project.ip.sheetBlob
        ? [project.ip.sheetBlob]
        : undefined
    const result = this.main.submitTask(prompt, generationParams(this.main), 1, refs, {
      origin: 'illustration',
      illustrationProjectId: project.id,
      illustrationShotId: shotId,
      outputAspect: '16:9',
    })
    if (!result.ok || !result.taskId) {
      this.set({ actionError: result.error ?? '提交生图任务失败' })
      return
    }
    const taskId = result.taskId
    const now = Date.now()
    this.updateProject(
      project.id,
      (current) => ({
        ...current,
        shots: current.shots.map((item) =>
          item.id === shotId
            ? {
                ...item,
                taskId,
                promptSnapshot: prompt,
                generatedAt: now,
                qa: undefined,
                manualApproved: undefined,
                updatedAt: now,
              }
            : item,
        ),
      }),
      true,
    )
    this.set({ actionError: undefined })
    this.main.log('success', `已提交配图任务：${shot.theme || '未命名'}`)
    if (project.autoQa) this.watchTask(project.id, shotId, taskId)
  }

  async generateShots(mode: 'all' | 'remaining' | 'single', shotId?: string) {
    const project = this.activeProject()
    if (!project) return
    const targets =
      mode === 'single'
        ? project.shots.filter((shot) => shot.id === shotId)
        : project.shots.filter((shot) => {
            if (mode === 'all') return true
            const status = shotTaskStatus(shot, this.currentTask(shot))
            return status === 'planned' || status === 'failed' || status === 'cancelled' || status === 'missing'
          })
    if (targets.length === 0) {
      this.main.log('warn', '没有需要生成的配图')
      return
    }
    for (const shot of targets) await this.generateShot(shot.id)
  }

  cancelShot(shotId: string) {
    const project = this.activeProject()
    const shot = project?.shots.find((item) => item.id === shotId)
    if (!shot?.taskId) return
    this.internal.pollers.get(shotId)?.abort()
    this.internal.pollers.delete(shotId)
    const task = this.main.getTask(shot.taskId)
    if (task?.status === 'running') this.main.cancelTask(shot.taskId)
    this.main.log('warn', '已取消配图生成')
  }

  cancelAll() {
    const project = this.activeProject()
    if (!project) return
    for (const shot of project.shots) {
      const task = shot.taskId ? this.main.getTask(shot.taskId) : undefined
      if (task?.status === 'running') this.main.cancelTask(task.id)
    }
    const cells = [
      ...(project.classic?.pages ?? []).flatMap((page) => [page.top, page.bottom]),
      ...(project.adhd?.cards ?? []),
    ]
    for (const cell of cells) {
      const task = cell.taskId ? this.main.getTask(cell.taskId) : undefined
      if (task?.status === 'running') this.main.cancelTask(task.id)
    }
    this.main.log('warn', '已取消运行中的配图任务')
  }

  /* ---------------- 内容形态 ---------------- */

  /** 切换形态；首次进入古风/ADHD 时懒创建空容器，不清空其他形态的数据。 */
  setContentMode(mode: IllustrationContentMode) {
    const project = this.activeProject()
    if (mode === 'classic' && project && !project.classic) {
      this.updateProject(
        project.id,
        (current) => ({ ...current, classic: { template: 'classic-v1', pages: [] } }),
        true,
      )
    }
    if (mode === 'adhd' && project && !project.adhd) {
      this.updateProject(
        project.id,
        (current) => ({ ...current, adhd: { template: 'adhd-v1', cards: [] } }),
        true,
      )
    }
    this.set({ contentMode: mode, comicError: undefined, activeStep: 1 })
  }

  /* ---------------- 古风双格大字 ---------------- */

  private updateClassicProject(
    project: IllustrationProject,
    mutator: (classic: ClassicComic) => ClassicComic,
  ): IllustrationProject {
    const classic = project.classic ?? { template: 'classic-v1', pages: [] }
    return { ...project, classic: mutator(classic), updatedAt: Date.now() }
  }

  private updateClassicCellProject(
    project: IllustrationProject,
    pageId: string,
    slot: ComicSlot,
    mutator: (cell: ComicCell) => ComicCell,
  ): IllustrationProject {
    return this.updateClassicProject(project, (classic) => ({
      ...classic,
      pages: classic.pages.map((page) =>
        page.id === pageId ? { ...page, [slot]: mutator(page[slot]) } : page,
      ),
    }))
  }

  updateClassicCell(
    pageId: string,
    slot: ComicSlot,
    patch: Partial<Pick<ComicCell, 'line' | 'visual'>>,
  ) {
    const project = this.activeProject()
    if (!project?.classic) return
    this.updateProject(project.id, (current) =>
      this.updateClassicCellProject(current, pageId, slot, (cell) => ({
        ...cell,
        ...patch,
        updatedAt: Date.now(),
      })),
    )
  }

  /** 在末尾加一页空白，用于手动续写；第 1 页上格仍作为角色参考。 */
  addClassicPage() {
    const project = this.activeProject()
    if (!project?.classic) return
    const now = Date.now()
    this.updateProject(
      project.id,
      (current) =>
        this.updateClassicProject(current, (classic) => ({
          ...classic,
          pages: [
            ...classic.pages,
            {
              id: uid('cp_'),
              top: { line: '', visual: '', updatedAt: now },
              bottom: { line: '', visual: '', updatedAt: now + 1 },
            },
          ],
        })),
      true,
    )
  }

  /** 保存文案设置：来源、句式、口吻、指定人物、参考样本。 */
  updateClassicConfig(
    patch: Partial<
      Pick<
        ClassicComic,
        'copySource' | 'copyMode' | 'tone' | 'figures' | 'referenceCopy' | 'sceneEra'
      >
    >,
  ) {
    const project = this.activeProject()
    if (!project) return
    this.updateProject(
      project.id,
      (current) => ({
        ...current,
        classic: {
          template: 'classic-v1',
          pages: [],
          ...current.classic,
          ...patch,
        },
      }),
      true,
    )
  }

  /** 局部编辑发布文案，不动页面。 */
  updateClassicPublish(
    patch: Partial<Pick<IllustrationPublish, 'title' | 'body' | 'tags'>>,
  ) {
    const project = this.activeProject()
    if (!project?.classic) return
    const publish = {
      ...(project.classic.publish ?? fallbackPublish(project.classic.pages, project.title)),
      ...patch,
      generatedAt: Date.now(),
    }
    this.updateProject(project.id, (current) =>
      current.classic
        ? { ...current, classic: { ...current.classic, publish } }
        : current,
    )
  }

  /** 写古风双格脚本；覆盖已有页面，不动 ADHD 卡片数据。 */
  async generateClassicScript(pageCount = DEFAULT_CLASSIC_PAGES) {
    const project = this.activeProject()
    if (!project || this.state.comicGenerating) return
    if (this.main.isDemo()) {
      this.set({ comicError: '演示模式不会调用真实文本端点' })
      return
    }
    const sourceText = (project.article.trim() || project.source?.caption?.trim() || '').trim()
    if (!sourceText) {
      this.set({ comicError: '文案是空的，先粘贴正文或导入小红书正文' })
      return
    }
    const trace = startOperation({
      groupId: `${project.id}:classic`,
      groupTitle: `${project.title || '正文配图'} · 古风双格`,
      workspace: 'manga',
      kind: 'text.comic',
      title: '写古风双格',
      model: this.state.settings.textModel,
      modelSource: 'manga-settings',
      endpoint: formatEndpoint(this.state.settings.textBaseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      request: { preview: previewText(sourceText), chars: sourceText.length },
      links: { projectId: project.id },
    })
    const controller = new AbortController()
    this.internal.aborts.set('classic', controller)
    this.set({
      contentMode: 'classic',
      comicGenerating: true,
      comicError: undefined,
    })
    this.main.log('info', `开始写古风双格脚本（模型 ${this.state.settings.textModel}）`)
    const classic = project.classic
    const copySource = classic?.copySource ?? 'imitate'
    try {
      if (copySource === 'extract') {
        const pairs = splitClassicCouplets(sourceText, pageCount)
        if (pairs.length === 0) throw new Error('原文里没有可拆分的句子')
        const basePages = buildExtractPages(pairs)
        const visuals = await generateClassicVisuals({
          pages: basePages,
          sourceText,
          title: project.title,
          textSettings: this.state.settings,
          signal: controller.signal,
          trace,
        })
        const pages = basePages.map((page, index) => ({
          ...page,
          top: { ...page.top, visual: visuals.visuals[index]?.t1 ?? '' },
          bottom: { ...page.bottom, visual: visuals.visuals[index]?.t2 ?? '' },
        }))
        const publish = fallbackPublish(pages, project.title)
        this.updateProject(
          project.id,
          (current) => ({
            ...current,
            classic: {
              ...(current.classic ?? { template: 'classic-v1' as const, pages: [] }),
              template: 'classic-v1',
              copySource: 'extract',
              pages,
              publish,
              scriptGeneratedAt: Date.now(),
            },
          }),
          true,
        )
        if (visuals.warning) this.main.log('warn', visuals.warning)
        trace.finish({ preview: `${pages.length} 页（保留原文）` })
        this.main.log('success', `古风双格已拆分原文：${pages.length} 页`)
      } else {
        const result = await requestClassicScript({
          textSettings: this.state.settings,
          sourceText,
          title: project.title,
          pageCount,
          copyMode: classic?.copyMode ?? 'mixed',
          tone: classic?.tone ?? 'wry',
          figures: classic?.figures ?? [],
          referenceCopy: classic?.referenceCopy,
          signal: controller.signal,
          trace,
        })
        const now = Date.now()
        this.updateProject(
          project.id,
          (current) => ({
            ...current,
            classic: {
              ...(current.classic ?? { template: 'classic-v1' as const, pages: [] }),
              template: 'classic-v1',
              copySource: 'imitate',
              pages: result.pages,
              publish: result.publish,
              scriptGeneratedAt: now,
            },
          }),
          true,
        )
        for (const warning of result.warnings) this.main.log('warn', warning)
        trace.finish({ preview: `${result.pages.length} 页` })
        this.main.log('success', `古风双格脚本完成：${result.pages.length} 页`)
      }
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      if (aborted) trace.cancel('用户取消')
      else trace.fail(err)
      const msg = aborted ? '已取消' : err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log(aborted ? 'warn' : 'error', `古风双格${aborted ? '已取消' : `失败：${msg}`}`)
    } finally {
      this.internal.aborts.delete('classic')
      this.set({ comicGenerating: false })
    }
  }

  /** 只重写某一页的文案；保留原文模式只换画面，大字锁定。 */
  async rewriteClassicPage(pageId: string, instruction?: string) {
    const project = this.activeProject()
    const classic = project?.classic
    const pageIndex = classic?.pages.findIndex((page) => page.id === pageId) ?? -1
    if (!project || !classic || pageIndex < 0) return
    if (this.main.isDemo()) {
      this.set({ comicError: '演示模式不会调用真实文本端点' })
      return
    }
    if (this.state.comicGenerating || this.state.classicRewriting[pageId]) return
    const page = classic.pages[pageIndex]
    const copySource = classic.copySource ?? 'imitate'
    const sourceText = (project.article.trim() || project.source?.caption?.trim() || '').trim()
    const controller = new AbortController()
    this.internal.aborts.set(`classic-page:${pageId}`, controller)
    this.set({
      classicRewriting: { ...this.state.classicRewriting, [pageId]: true },
      comicError: undefined,
    })
    try {
      if (copySource === 'extract') {
        const result = await generateClassicVisuals({
          pages: [page],
          sourceText,
          title: project.title,
          textSettings: this.state.settings,
          signal: controller.signal,
        })
        const visual = result.visuals[0]
        if (!visual) throw new Error('没有生成画面描述')
        const now = Date.now()
        this.updateProject(
          project.id,
          (current) =>
            this.updateClassicProject(current, (data) => ({
              ...data,
              pages: data.pages.map((item) =>
                item.id === pageId
                  ? {
                      ...item,
                      top: { ...item.top, visual: visual.t1, updatedAt: now },
                      bottom: { ...item.bottom, visual: visual.t2, updatedAt: now },
                    }
                  : item,
              ),
            })),
          true,
        )
        if (result.warning) this.main.log('warn', result.warning)
      } else {
        const result = await rewriteClassicPageCopy({
          textSettings: this.state.settings,
          page,
          pageIndex,
          pageCount: classic.pages.length,
          title: project.title,
          copyMode: classic.copyMode ?? 'mixed',
          tone: classic.tone ?? 'wry',
          instruction,
          referenceCopy: classic.referenceCopy,
          sourceText,
          signal: controller.signal,
        })
        const now = Date.now()
        this.updateProject(
          project.id,
          (current) =>
            this.updateClassicProject(current, (data) => ({
              ...data,
              pages: data.pages.map((item) =>
                item.id === pageId
                  ? {
                      ...item,
                      top: {
                        ...item.top,
                        line: result.t1,
                        visual: result.visualA,
                        captionMode: result.mode,
                        source: result.source,
                        updatedAt: now,
                      },
                      bottom: {
                        ...item.bottom,
                        line: result.t2,
                        visual: result.visualB,
                        captionMode: result.mode,
                        source: result.source,
                        updatedAt: now,
                      },
                    }
                  : item,
              ),
            })),
          true,
        )
        for (const warning of result.warnings) {
          this.main.log('warn', `第 ${pageIndex + 1} 页：${warning}`)
        }
      }
      this.set({ comicError: undefined })
      this.main.log('success', `已重写第 ${pageIndex + 1} 页文案`)
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      const msg = aborted ? '已取消' : err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log(aborted ? 'warn' : 'error', `重写第 ${pageIndex + 1} 页失败：${msg}`)
    } finally {
      this.internal.aborts.delete(`classic-page:${pageId}`)
      const next = { ...this.state.classicRewriting }
      delete next[pageId]
      this.set({ classicRewriting: next })
    }
  }

  /** 第 1 页上格作为后续格子的角色参考；还没有完成图时返回 undefined。 */
  private async classicReferenceBlob(
    excludePageId?: string,
    excludeSlot?: ComicSlot,
  ): Promise<Blob | undefined> {
    const first = this.activeProject()?.classic?.pages[0]
    if (!first?.top.taskId) return undefined
    if (first.id === excludePageId && excludeSlot === 'top') return undefined
    const task = this.main.getTask(first.top.taskId)
    if (!task || (task.status !== 'completed' && task.status !== 'partial')) return undefined
    const imageId =
      task.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ?? task.imageIds[0]
    const full = imageId ? await this.main.getFullImage(imageId) : undefined
    return full?.blob
  }

  private submitClassicCellTask(
    project: IllustrationProject,
    page: ComicPage,
    slot: ComicSlot,
    index: number,
    total: number,
    reference?: Blob,
  ): string | null {
    const cell = page[slot]
    const visual = cell.visual.trim()
    if (!visual) {
      this.set({ comicError: '这一格还没有画面描述' })
      return null
    }
    let prompt: string
    try {
      prompt = buildClassicPanelPrompt({
        visual,
        slot,
        index,
        total,
        hasReference: !!reference,
        sceneEra: project.classic?.sceneEra,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log('warn', `无法生成古风双格：${msg}`)
      return null
    }
    const result = this.main.submitTask(
      prompt,
      buildComicPanelParams(),
      1,
      reference ? [reference] : undefined,
      {
        origin: 'illustration',
        illustrationProjectId: project.id,
        illustrationShotId: `${page.id}:${slot}`,
      },
    )
    if (!result.ok || !result.taskId) {
      this.set({ comicError: result.error ?? '提交格子生成任务失败' })
      return null
    }
    const taskId = result.taskId
    const now = Date.now()
    this.updateProject(
      project.id,
      (current) =>
        this.updateClassicCellProject(current, page.id, slot, (item) => ({
          ...item,
          taskId,
          generatedAt: now,
          updatedAt: now,
        })),
      true,
    )
    return taskId
  }

  async generateClassicCell(pageId: string, slot: ComicSlot): Promise<string | null> {
    const project = this.activeProject()
    const pages = project?.classic?.pages ?? []
    if (!project || pages.length === 0) return null
    const pageIndex = pages.findIndex((page) => page.id === pageId)
    if (pageIndex < 0) return null
    if (this.main.isDemo()) {
      this.set({ comicError: '演示模式不会调用真实生图端点' })
      return null
    }
    const cell = pages[pageIndex][slot]
    const currentTask = cell.taskId ? this.main.getTask(cell.taskId) : undefined
    if (currentTask?.status === 'running') {
      this.main.log('warn', `第 ${pageIndex + 1} 页正在生成中，已跳过`)
      return null
    }
    const reference = await this.classicReferenceBlob(pageId, slot)
    const taskId = this.submitClassicCellTask(
      project,
      pages[pageIndex],
      slot,
      pageIndex * 2 + (slot === 'top' ? 0 : 1),
      pages.length * 2,
      reference,
    )
    if (taskId) {
      this.set({ comicError: undefined })
      this.main.log('success', `已提交第 ${pageIndex + 1} 页${slot === 'top' ? '上' : '下'}格`)
    }
    return taskId
  }

  /** 先生成第 1 页上格，再用它作为其余格子的角色参考。 */
  async generateClassicCells(mode: 'all' | 'remaining') {
    const project = this.activeProject()
    const pages = project?.classic?.pages ?? []
    if (!project || pages.length === 0 || this.state.comicGenerating) return
    this.set({ comicGenerating: true, comicError: undefined })
    try {
      const first = pages[0]
      const firstTask = first.top.taskId ? this.main.getTask(first.top.taskId) : undefined
      const firstStatus = shotTaskStatus({ taskId: first.top.taskId }, firstTask)
      if (firstStatus !== 'done') {
        const taskId = this.submitClassicCellTask(project, first, 'top', 0, pages.length * 2)
        if (!taskId) throw new Error(this.state.comicError ?? '第 1 页上格提交失败')
        const waited = await waitForTaskCompletion(this.main.getTask, taskId)
        if (!waited.ok) throw new Error(waited.error)
      }
      const reference = await this.classicReferenceBlob()
      if (!reference) throw new Error('第 1 页上格没有图片，无法作为角色参考')

      let submitted = 0
      for (const [pageIndex, page] of pages.entries()) {
        for (const slot of ['top', 'bottom'] as const) {
          if (page.id === first.id && slot === 'top') continue
          const cell = page[slot]
          const status = shotTaskStatus(
            { taskId: cell.taskId },
            cell.taskId ? this.main.getTask(cell.taskId) : undefined,
          )
          if (mode === 'remaining' && status === 'done') continue
          const taskId = this.submitClassicCellTask(
            project,
            page,
            slot,
            pageIndex * 2 + (slot === 'top' ? 0 : 1),
            pages.length * 2,
            reference,
          )
          if (taskId) submitted += 1
        }
      }
      this.main.log('success', `已提交 ${submitted} 格古风双格插画`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log('error', `古风双格插画失败：${msg}`)
    } finally {
      this.set({ comicGenerating: false })
    }
  }

  /** 渲染单页成品，供检查页预览；不要求其他页已生成。 */
  async renderClassicPageBlob(pageId: string): Promise<Blob> {
    const project = this.activeProject()
    const pages = project?.classic?.pages ?? []
    const pageIndex = pages.findIndex((page) => page.id === pageId)
    if (!project || pageIndex < 0) throw new Error('找不到这一页')
    const page = pages[pageIndex]
    const keys: Partial<Record<ComicSlot, string>> = {}
    const imageIds = new Map<string, string>()
    for (const slot of ['top', 'bottom'] as const) {
      const cell = page[slot]
      if (!cell.taskId) throw new Error(`第 ${pageIndex + 1} 页还有格子没生成`)
      const task = this.main.getTask(cell.taskId)
      if (!task || (task.status !== 'completed' && task.status !== 'partial')) {
        throw new Error(`第 ${pageIndex + 1} 页${slot === 'top' ? '上' : '下'}格还没有生成完成`)
      }
      const imageId =
        task.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ?? task.imageIds[0]
      if (!imageId) throw new Error(`第 ${pageIndex + 1} 页没有可用图片`)
      const image = this.main.getImage(imageId)
      const key = `${task.id}:${imageId}:${image?.doneAt ?? 0}`
      keys[slot] = key
      imageIds.set(key, imageId)
    }

    const bitmaps = new Map<string, ImageBitmap>()
    const resolveImage = async (key: string) => {
      const cached = bitmaps.get(key)
      if (cached) return cached
      const imageId = imageIds.get(key)
      if (!imageId) return null
      const full = await this.main.getFullImage(imageId)
      if (!full?.blob) return null
      const bitmap = await createImageBitmap(full.blob)
      bitmaps.set(key, bitmap)
      return bitmap
    }
    try {
      return await renderClassicPage(page, {
        imageKeys: keys,
        resolveImage,
        fontFamily: this.state.settings.fontFamily,
      })
    } finally {
      for (const bitmap of bitmaps.values()) bitmap.close()
    }
  }

  /** 渲染全部古风双格页面；缺图直接报错，不导出空白页。 */
  async buildClassicPages(): Promise<Blob[]> {
    const project = this.activeProject()
    const pages = project?.classic?.pages ?? []
    if (!project || pages.length === 0) throw new Error('还没有古风双格页面')

    const imageIds = new Map<string, string>()
    const keysByPage = new Map<string, Partial<Record<ComicSlot, string>>>()
    for (const [pageIndex, page] of pages.entries()) {
      const keys: Partial<Record<ComicSlot, string>> = {}
      for (const slot of ['top', 'bottom'] as const) {
        const cell = page[slot]
        if (!cell.taskId) continue
        const task = this.main.getTask(cell.taskId)
        if (!task || (task.status !== 'completed' && task.status !== 'partial')) continue
        const imageId =
          task.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ?? task.imageIds[0]
        if (!imageId) continue
        const image = this.main.getImage(imageId)
        const key = `${task.id}:${imageId}:${image?.doneAt ?? 0}`
        keys[slot] = key
        imageIds.set(key, imageId)
      }
      if (!keys.top || !keys.bottom) {
        throw new Error(`第 ${pageIndex + 1} 页还有格子没生成`)
      }
      keysByPage.set(page.id, keys)
    }

    const bitmaps = new Map<string, ImageBitmap>()
    const resolveImage = async (key: string) => {
      const cached = bitmaps.get(key)
      if (cached) return cached
      const imageId = imageIds.get(key)
      if (!imageId) return null
      const full = await this.main.getFullImage(imageId)
      if (!full?.blob) return null
      const bitmap = await createImageBitmap(full.blob)
      bitmaps.set(key, bitmap)
      return bitmap
    }

    try {
      const blobs: Blob[] = []
      for (const page of pages) {
        blobs.push(
          await renderClassicPage(page, {
            imageKeys: keysByPage.get(page.id),
            resolveImage,
            fontFamily: this.state.settings.fontFamily,
          }),
        )
      }
      return blobs
    } finally {
      for (const bitmap of bitmaps.values()) bitmap.close()
    }
  }

  async exportClassicPackage(): Promise<void> {
    const project = this.activeProject()
    const classic = project?.classic
    if (!project || !classic?.pages.length || this.state.comicRendering) return
    this.set({ comicRendering: true, comicError: undefined })
    try {
      const pages = await this.buildClassicPages()
      const folder = `${slugifyTitle(project.title || '古风双格')}-古风双格`
      const encoder = new TextEncoder()
      const entries: ZipEntry[] = []
      for (const [index, blob] of pages.entries()) {
        entries.push({
          name: `${folder}/pages/${pageFilename(index)}`,
          data: new Uint8Array(await blob.arrayBuffer()),
          date: new Date(),
        })
      }
      const publish =
        classic.publish ?? fallbackPublish(classic.pages, project.title)
      entries.push(
        {
          name: `${folder}/文案.md`,
          data: encoder.encode(buildPublishMarkdown(publish, classic.pages)),
        },
        {
          name: `${folder}/分镜.md`,
          data: encoder.encode(buildPagesMarkdown(project.title, classic.pages)),
        },
      )
      downloadBlobAs(createZip(entries), `${folder}.zip`)
      this.main.log('success', `古风双格已导出：${pages.length} 页`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log('error', `古风双格导出失败：${msg}`)
    } finally {
      this.set({ comicRendering: false })
    }
  }

  /* ---------------- ADHD 行动卡 ---------------- */

  private updateAdhdProject(
    project: IllustrationProject,
    mutator: (deck: AdhdDeck) => AdhdDeck,
  ): IllustrationProject {
    const adhd = project.adhd ?? { template: 'adhd-v1', cards: [] }
    return { ...project, adhd: mutator(adhd), updatedAt: Date.now() }
  }

  updateAdhdCard(
    cardId: string,
    patch: Partial<Pick<AdhdCard, 'action' | 'timeEstimate' | 'bullets' | 'done' | 'visual'>>,
  ) {
    const project = this.activeProject()
    if (!project?.adhd) return
    this.updateProject(project.id, (current) =>
      this.updateAdhdProject(current, (deck) => ({
        ...deck,
        cards: deck.cards.map((card) =>
          card.id === cardId ? { ...card, ...patch, updatedAt: Date.now() } : card,
        ),
      })),
    )
  }

  /** 在末尾加一张空卡，留给手动补步骤。 */
  addAdhdCard() {
    const project = this.activeProject()
    if (!project?.adhd) return
    const now = Date.now()
    this.updateProject(
      project.id,
      (current) =>
        this.updateAdhdProject(current, (deck) => ({
          ...deck,
          cards: [
            ...deck.cards,
            {
              id: uid('ad_'),
              action: '',
              timeEstimate: '',
              bullets: [],
              done: '',
              updatedAt: now,
            },
          ],
        })),
      true,
    )
  }

  removeAdhdCard(cardId: string) {
    const project = this.activeProject()
    if (!project?.adhd) return
    this.updateProject(
      project.id,
      (current) =>
        this.updateAdhdProject(current, (deck) => ({
          ...deck,
          cards: deck.cards.filter((card) => card.id !== cardId),
        })),
      true,
    )
  }

  /** 把正文拆成行动卡；覆盖已有卡片，不动古风双格数据。 */
  async generateAdhdScript(cardCount = DEFAULT_ADHD_CARDS) {
    const project = this.activeProject()
    if (!project || this.state.comicGenerating) return
    if (this.main.isDemo()) {
      this.set({ comicError: '演示模式不会调用真实文本端点' })
      return
    }
    const sourceText = (project.article.trim() || project.source?.caption?.trim() || '').trim()
    if (!sourceText) {
      this.set({ comicError: '文案是空的，先粘贴正文或写下目标' })
      return
    }
    const trace = startOperation({
      groupId: `${project.id}:adhd`,
      groupTitle: `${project.title || '正文配图'} · ADHD 卡片`,
      workspace: 'manga',
      kind: 'text.comic',
      title: '拆行动卡',
      model: this.state.settings.textModel,
      modelSource: 'manga-settings',
      endpoint: formatEndpoint(this.state.settings.textBaseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      request: { preview: previewText(sourceText), chars: sourceText.length },
      links: { projectId: project.id },
    })
    const controller = new AbortController()
    this.internal.aborts.set('adhd', controller)
    this.set({ contentMode: 'adhd', comicGenerating: true, comicError: undefined })
    this.main.log('info', `开始拆行动卡（模型 ${this.state.settings.textModel}）`)
    try {
      const deck = await requestAdhdDeck({
        textSettings: this.state.settings,
        sourceText,
        title: project.title,
        cardCount,
        signal: controller.signal,
        trace,
      })
      this.updateProject(
        project.id,
        (current) => ({
          ...current,
          adhd: { ...deck, title: deck.title ?? current.title },
        }),
        true,
      )
      trace.finish({ preview: `${deck.cards.length} 张` })
      this.main.log('success', `行动卡已生成：${deck.cards.length} 张`)
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      if (aborted) trace.cancel('用户取消')
      else trace.fail(err)
      const msg = aborted ? '已取消' : err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log(aborted ? 'warn' : 'error', `行动卡${aborted ? '已取消' : `失败：${msg}`}`)
    } finally {
      this.internal.aborts.delete('adhd')
      this.set({ comicGenerating: false })
    }
  }

  /** 单张卡的可选无字插画；没有画面描述时直接拒绝。 */
  async generateAdhdCardImage(cardId: string): Promise<string | null> {
    const project = this.activeProject()
    const deck = project?.adhd
    const index = deck?.cards.findIndex((card) => card.id === cardId) ?? -1
    if (!project || !deck || index < 0) return null
    if (this.main.isDemo()) {
      this.set({ comicError: '演示模式不会调用真实生图端点' })
      return null
    }
    const card = deck.cards[index]
    const visual = card.visual?.trim()
    if (!visual) {
      this.set({ comicError: '这张卡还没有画面描述；先补 visual 再生成' })
      return null
    }
    let prompt: string
    try {
      prompt = buildAdhdPanelPrompt({
        visual,
        ip: project.ip,
        index,
        total: deck.cards.length,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log('warn', `无法生成卡片插画：${msg}`)
      return null
    }
    const refs =
      project.ip.mode === 'custom' && project.useIpReference && project.ip.sheetBlob
        ? [project.ip.sheetBlob]
        : undefined
    const result = this.main.submitTask(prompt, buildComicPanelParams(), 1, refs, {
      origin: 'illustration',
      illustrationProjectId: project.id,
      illustrationShotId: card.id,
    })
    if (!result.ok || !result.taskId) {
      this.set({ comicError: result.error ?? '提交卡片插画任务失败' })
      return null
    }
    const taskId = result.taskId
    const now = Date.now()
    this.updateProject(
      project.id,
      (current) =>
        this.updateAdhdProject(current, (currentDeck) => ({
          ...currentDeck,
          cards: currentDeck.cards.map((item) =>
            item.id === cardId ? { ...item, taskId, generatedAt: now, updatedAt: now } : item,
          ),
        })),
      true,
    )
    return taskId
  }

  /** 渲染单张行动卡；插画缺失时按纯排版导出，不报错。 */
  async renderAdhdCardBlob(cardId: string): Promise<Blob> {
    const project = this.activeProject()
    const deck = project?.adhd
    const index = deck?.cards.findIndex((card) => card.id === cardId) ?? -1
    if (!project || !deck || index < 0) throw new Error('找不到这张卡')
    const card = deck.cards[index]
    const imageId = card.taskId ? this.adhdImageId(card.taskId) : undefined
    const bitmap = imageId ? await this.adhdBitmap(imageId) : undefined
    try {
      return await renderAdhdCard(card, {
        imageKey: bitmap?.key,
        index: index + 1,
        total: deck.cards.length,
        resolveImage: async (key) => (bitmap?.key === key ? bitmap.bitmap : null),
        fontFamily: this.state.settings.fontFamily,
      })
    } finally {
      bitmap?.bitmap.close()
    }
  }

  /** 渲染全部行动卡；缺图不影响导出，卡片按纯排版输出。 */
  async buildAdhdCards(): Promise<Blob[]> {
    const project = this.activeProject()
    const deck = project?.adhd
    if (!project || !deck || deck.cards.length === 0) throw new Error('还没有行动卡')
    const bitmaps = new Map<string, ImageBitmap>()
    const keys = new Map<string, string>()
    for (const card of deck.cards) {
      if (!card.taskId) continue
      const imageId = this.adhdImageId(card.taskId)
      if (!imageId) continue
      const full = await this.main.getFullImage(imageId)
      if (!full?.blob) continue
      const key = `${card.taskId}:${imageId}`
      keys.set(card.id, key)
      bitmaps.set(key, await createImageBitmap(full.blob))
    }
    try {
      const blobs: Blob[] = []
      for (const [index, card] of deck.cards.entries()) {
        blobs.push(
          await renderAdhdCard(card, {
            imageKey: keys.get(card.id),
            index: index + 1,
            total: deck.cards.length,
            resolveImage: async (key) => bitmaps.get(key) ?? null,
            fontFamily: this.state.settings.fontFamily,
          }),
        )
      }
      return blobs
    } finally {
      for (const bitmap of bitmaps.values()) bitmap.close()
    }
  }

  async exportAdhdPackage(): Promise<void> {
    const project = this.activeProject()
    const deck = project?.adhd
    if (!project || !deck?.cards.length || this.state.comicRendering) return
    this.set({ comicRendering: true, comicError: undefined })
    try {
      const pages = await this.buildAdhdCards()
      const folder = `${slugifyTitle(project.title || '行动卡')}-行动卡`
      const encoder = new TextEncoder()
      const entries: ZipEntry[] = []
      for (const [index, blob] of pages.entries()) {
        entries.push({
          name: `${folder}/pages/${pageFilename(index)}`,
          data: new Uint8Array(await blob.arrayBuffer()),
          date: new Date(),
        })
      }
      entries.push({
        name: `${folder}/行动清单.md`,
        data: encoder.encode(buildAdhdMarkdown(deck)),
      })
      downloadBlobAs(createZip(entries), `${folder}.zip`)
      this.main.log('success', `行动卡已导出：${pages.length} 张`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ comicError: msg })
      this.main.log('error', `行动卡导出失败：${msg}`)
    } finally {
      this.set({ comicRendering: false })
    }
  }

  /** 从任务里挑第一张已完成的图。 */
  private adhdImageId(taskId: string): string | undefined {
    const task = this.main.getTask(taskId)
    if (!task || (task.status !== 'completed' && task.status !== 'partial')) return undefined
    return task.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ?? task.imageIds[0]
  }

  private async adhdBitmap(
    imageId: string,
  ): Promise<{ key: string; bitmap: ImageBitmap } | undefined> {
    const full = await this.main.getFullImage(imageId)
    if (!full?.blob) return undefined
    return { key: imageId, bitmap: await createImageBitmap(full.blob) }
  }

  private watchTask(projectId: string, shotId: string, taskId: string) {
    this.internal.pollers.get(shotId)?.abort()
    const controller = new AbortController()
    this.internal.pollers.set(shotId, controller)
    void (async () => {
      while (!controller.signal.aborted) {
        const task = this.main.getTask(taskId)
        if (!task) return
        if (task.status !== 'running') {
          if (task.status === 'completed' || task.status === 'partial') {
            const project = this.state.projects[projectId]
            if (project?.autoQa) {
              try {
                await this.runQa(shotId, projectId)
              } catch {
                /* 错误已经写入 qaError / 日志 */
              }
            }
          }
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 800))
      }
    })()
  }

  /* ---------------- QA ---------------- */

  async runQa(shotId: string, projectId?: string) {
    const project = projectId ? this.state.projects[projectId] : this.activeProject()
    const shot = project?.shots.find((item) => item.id === shotId)
    if (!project || !shot || this.state.qaRunning[shotId]) return
    if (this.main.isDemo()) {
      this.set({ qaError: '演示模式不会调用真实视觉端点' })
      return
    }
    const task = this.currentTask(shot)
    const imageId = shotImageId(task)
    if (!task || !imageId || (task.status !== 'completed' && task.status !== 'partial')) {
      this.set({ qaError: '这张图还没有生成完成，先完成生成再质检' })
      return
    }
    const full = await this.main.getFullImage(imageId)
    if (!full?.blob) {
      this.set({ qaError: '找不到这张图的完整文件，可能已被删除' })
      return
    }
    const visionSettings = await loadVisionSettings()
    const trace = startOperation({
      groupId: `${project.id}:qa:${shotId}`,
      groupTitle: `${project.title || '正文配图'} · 质检 · ${shot.theme || '未命名'}`,
      workspace: 'manga',
      kind: 'vision.qa',
      title: `质检 · ${shot.theme || '未命名'}`,
      model: visionSettings.visionModel || this.state.settings.textModel,
      modelSource: visionSettings.visionModel ? 'vision-settings' : 'fallback-text',
      endpoint: formatEndpoint(
        visionSettings.visionModel ? visionSettings.visionBaseUrl : this.state.settings.textBaseUrl,
        '/chat/completions',
      ),
      transport: 'chat',
      streaming: false,
      request: { preview: previewText(shot.theme), imageCount: 1 },
      links: { projectId: project.id, itemId: shotId },
    })
    const controller = new AbortController()
    this.internal.aborts.set(`qa:${shotId}`, controller)
    this.set({
      qaRunning: { ...this.state.qaRunning, [shotId]: true },
      qaError: undefined,
    })
    try {
      const qa = await requestIllustrationQa({
        image: full.blob,
        shot: {
          theme: shot.theme,
          coreIdea: shot.coreIdea,
          structure: shot.structure,
          characterAction: shot.characterAction,
          labels: shot.labels,
        },
        visionSettings,
        textSettings: this.state.settings,
        imageKey: `${task.id}:${imageId}:${full.doneAt ?? 0}`,
        characterName: project.ip.mode === 'custom' ? project.ip.name : '小黑',
        template: project.ip.templateId
          ? 'ip-template'
          : shot.template === 'caption-v1' || project.template === 'single-caption-v1'
            ? 'caption-v1'
            : 'legacy',
        ipTemplateId: project.ip.templateId,
        signal: controller.signal,
        trace,
      })
      this.updateProject(
        project.id,
        (current) => ({
          ...current,
          shots: current.shots.map((item) => (item.id === shotId ? { ...item, qa } : item)),
        }),
        true,
      )
      trace.finish({ preview: `${qa.verdict} · ${qa.issues.length} 个问题` })
      this.main.log(
        qa.verdict === 'pass' ? 'success' : 'warn',
        `质检${qa.verdict === 'pass' ? '通过' : `发现 ${qa.issues.length} 个问题`}：${shot.theme || '未命名'}`,
      )
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      if (aborted) trace.cancel('用户取消')
      else trace.fail(err)
      const msg = aborted ? '已取消' : err instanceof Error ? err.message : String(err)
      this.set({ qaError: msg })
      this.main.log(aborted ? 'warn' : 'error', `质检${aborted ? '已取消' : `失败：${msg}`}`)
    } finally {
      this.internal.aborts.delete(`qa:${shotId}`)
      this.set({ qaRunning: { ...this.state.qaRunning, [shotId]: false } })
    }
  }

  async runQaAll() {
    const project = this.activeProject()
    if (!project) return
    const ids: string[] = []
    for (const shot of project.shots) {
      const task = this.currentTask(shot)
      if (shotTaskStatus(shot, task) === 'done' && !this.state.qaRunning[shot.id]) ids.push(shot.id)
    }
    if (ids.length === 0) {
      this.set({ qaError: '还没有可质检的已完成配图' })
      return
    }
    let cursor = 0
    const worker = async () => {
      while (cursor < ids.length) {
        const id = ids[cursor]
        cursor += 1
        await this.runQa(id, project.id)
      }
    }
    await Promise.all([worker(), worker()])
  }

  async applyQaFix(shotId: string, titleText?: string) {
    const project = this.activeProject()
    const shot = project?.shots.find((item) => item.id === shotId)
    if (!project || !shot?.qa) return
    let fix: ReturnType<typeof buildQaFixPrompt>
    try {
      fix = buildQaFixPrompt(
        shot.qa,
        titleText,
        project.ip.mode === 'custom' ? project.ip.name : '小黑',
      )
    } catch (err) {
      this.set({ actionError: err instanceof Error ? err.message : String(err) })
      return
    }
    if (fix.kind === 'none') return
    if (fix.kind === 'regenerate') {
      const composition = await this.composeShot(shotId, fix.prompt)
      if (!composition) return
      await this.generateShot(shotId)
      return
    }

    const task = this.currentTask(shot)
    const imageId = shotImageId(task)
    if (!task || !imageId) {
      this.set({ actionError: '找不到原图，无法局部编辑' })
      return
    }
    const full = await this.main.getFullImage(imageId)
    if (!full?.blob) {
      this.set({ actionError: '原图已被删除，无法局部编辑' })
      return
    }
    const result = this.main.submitTask(fix.prompt, generationParams(this.main), 1, [full.blob], {
      origin: 'illustration',
      illustrationProjectId: project.id,
      illustrationShotId: shotId,
      outputAspect: '16:9',
    })
    if (!result.ok || !result.taskId) {
      this.set({ actionError: result.error ?? '提交局部编辑失败' })
      return
    }
    const now = Date.now()
    this.updateProject(
      project.id,
      (current) => ({
        ...current,
        shots: current.shots.map((item) =>
          item.id === shotId
            ? {
                ...item,
                taskId: result.taskId,
                promptSnapshot: fix.prompt,
                generatedAt: now,
                qa: undefined,
                manualApproved: undefined,
                updatedAt: now,
              }
            : item,
        ),
      }),
      true,
    )
    this.main.log('info', '已提交局部编辑任务')
    if (project.autoQa) this.watchTask(project.id, shotId, result.taskId)
  }

  approveShot(shotId: string) {
    const project = this.activeProject()
    if (!project) return
    this.updateProject(
      project.id,
      (current) => ({
        ...current,
        shots: current.shots.map((item) =>
          item.id === shotId ? { ...item, manualApproved: true } : item,
        ),
      }),
      true,
    )
  }

  /* ---------------- 交付 ---------------- */

  /** 单张成品：AI 原图只做插画层，标题/核心观点/labels 由母版绘制。 */
  async renderShot(shotId: string): Promise<Blob> {
    const project = this.activeProject()
    const shot = project?.shots.find((item) => item.id === shotId)
    if (!project || !shot) throw new Error('找不到这张配图')
    const task = this.currentTask(shot)
    const imageId = shotImageId(task)
    const full = imageId ? await this.main.getFullImage(imageId) : undefined
    const bitmap = full?.blob ? await createImageBitmap(full.blob) : null
    try {
      return await renderSinglePage(
        { theme: shot.theme, coreIdea: shot.coreIdea, labels: shot.labels },
        {
          imageKey: bitmap ? 'shot' : undefined,
          resolveImage: async () => bitmap,
          fontFamily: this.state.settings.fontFamily,
          footer: `${project.ip.mode === 'custom' ? project.ip.name : '小黑'} · ${project.title || '正文配图'}`,
        },
      )
    } finally {
      bitmap?.close()
    }
  }

  async exportPackage(includeReports: boolean) {
    const project = this.activeProject()
    if (!project || this.state.exporting) return
    const doneShots = project.shots.filter(
      (shot) => shotTaskStatus(shot, this.currentTask(shot)) === 'done',
    )
    if (doneShots.length === 0) {
      this.set({ exportError: '还没有已完成的配图可导出' })
      return
    }
    this.set({ exporting: true, exportError: undefined })
    try {
      const folder = packageFolderName(project)
      const entries: ZipEntry[] = []
      for (const [index, shot] of project.shots.entries()) {
        if (!doneShots.includes(shot)) continue
        const task = this.currentTask(shot)
        const imageId = shotImageId(task)
        if (!imageId) continue
        const full = await this.main.getFullImage(imageId)
        if (!full?.blob) {
          this.main.log('warn', `导出时找不到图片：${shot.theme || '未命名'}`)
          continue
        }
        // 新模板导出成品（文字由母版绘制）；旧项目仍导出 AI 原图。
        const noText =
          shot.template === 'caption-v1' || project.template === 'single-caption-v1'
        let exportBlob: Blob
        let ext = 'png'
        if (noText) {
          exportBlob = await this.renderShot(shot.id)
        } else {
          exportBlob = full.blob
          try {
            exportBlob = await toPngBlob(full.blob)
          } catch {
            ext = full.mime === 'image/jpeg' ? 'jpg' : full.mime === 'image/webp' ? 'webp' : 'png'
            this.main.log('warn', `PNG 转码失败，按原格式导出：${shot.theme || '未命名'}`)
          }
        }
        const filename = buildShotFilename(index, shot.theme || '未命名').replace(/\.png$/i, `.${ext}`)
        entries.push({
          name: `${folder}/${filename}`,
          data: new Uint8Array(await exportBlob.arrayBuffer()),
          date: new Date(shot.generatedAt ?? Date.now()),
        })
      }
      if (entries.length === 0) throw new Error('没有可写入压缩包的图片')
      if (includeReports) {
        const encoder = new TextEncoder()
        entries.push(
          { name: `${folder}/shot-list.md`, data: encoder.encode(buildShotListMarkdown(project)) },
          { name: `${folder}/qa.md`, data: encoder.encode(buildQaMarkdown(project)) },
        )
      }
      downloadBlobAs(createZip(entries), `${folder}.zip`)
      this.main.log('success', `配图包已导出：${entries.length} 个文件`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ exportError: msg })
      this.main.log('error', `配图包导出失败：${msg}`)
    } finally {
      this.set({ exporting: false })
    }
  }

  /* ---------------- 设置 / 灯箱 ---------------- */

  openSettings() {
    this.set({ settingsOpen: true })
  }

  closeSettings() {
    this.set({ settingsOpen: false })
  }

  async updateSettings(settings: IllustrationSettings) {
    await saveIllustrationSettings(settings)
    this.set({ settings, settingsOpen: false })
    this.main.log('info', `正文配图文本端点已保存（模型=${settings.textModel}）`)
  }

  openLightbox(shotIds: string[], index: number) {
    this.set({ lightbox: { shotIds, index } })
  }

  lightboxNav(delta: number) {
    const lightbox = this.state.lightbox
    if (!lightbox) return
    const next = (lightbox.index + delta + lightbox.shotIds.length) % lightbox.shotIds.length
    this.set({ lightbox: { ...lightbox, index: next } })
  }

  closeLightbox() {
    this.set({ lightbox: null })
  }
}

export const illustrationStore = new IllustrationStore()

export function useIllustrationStore(): IllustrationAppState {
  return useSyncExternalStore(illustrationStore.subscribe, illustrationStore.getState)
}

export function useIllustrationStoreSelector<Selected>(
  selector: (state: IllustrationAppState) => Selected,
  equality?: (previous: Selected, next: Selected) => boolean,
): Selected {
  return useExternalStoreSelector(illustrationStore, selector, equality)
}
