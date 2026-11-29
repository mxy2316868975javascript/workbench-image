/**
 * 反推重绘 Store：单项目自动保存原图/Prompt/任务映射。
 * 视觉反推走独立小弟队列；重绘复用主 store 的生成队列与历史。
 */
import { useSyncExternalStore } from 'react'
import { useExternalStoreSelector } from './selector'
import {
  deleteReverseProject,
  loadReverseProject,
  loadVisionSettings,
  saveReverseProject,
  saveVisionSettings,
} from '../lib/db/reverse'
import { loadIllustrationSettings } from '../lib/db/illustration'
import { makeReverseSourceBlob, makeThumbBlob, uid } from '../lib/image-utils'
import { formatEndpoint, previewText, startOperation, type OperationTracer } from '../lib/operation-log'
import { normalizeReverseFiles } from '../lib/refs'
import { groupArticleSignature, sanitizeProject } from '../lib/reverse-project'
import { reversePromptFromImage, reversePromptFromImages } from '../lib/vision'
import { generateGroupArticle, generateGroupVisuals } from '../lib/group-plan'
import { buildGroupSectionPrompt } from '../lib/group-generation'
import type { GroupIpProfile } from '../lib/ip-studio/types'
import { buildIllustrationProjectFromReverse } from '../lib/reverse-handoff'
import { ipStudioStore } from './ipStudioStore'
import { illustrationStore } from './illustrationStore'
import { getReverseVisionCandidates, runWithVisionFallback, type ReverseVisionCandidate } from '../lib/reverse-vision'
import { reverseErrorMessage } from '../lib/reverse-errors'
import { PROBE_IMAGE_PROMPT, PROBE_PNG_DATA_URL } from '../lib/probe-image'
import { contentToText, requestChatJson } from '../lib/chat-client'
import { ConcurrencyQueue } from '../lib/concurrency-queue'
import type {
  GenParams,
  IllustrationProject,
  ReverseArticleSection,
  ReverseGroupPlan,
  ReverseItem,
  ReverseProject,
  ReverseSourceNote,
  VisionSettings,
} from '../lib/types'
import { DEFAULT_VISION_SETTINGS } from '../lib/types'
import { mainStorePort } from './store'
import type { MainStorePort } from './ports'
import {
  getPendingReverseItemIds,
  runReverseItemVision,
  submitReverseRender,
} from './reverse/image-workflow'

export interface ReverseAppState {
  loaded: boolean
  settings: VisionSettings
  project: ReverseProject | null
  settingsOpen: boolean
  reversingCount: number
  groupReversing: boolean
  groupError?: string
  groupWarning?: string
  /** 阶段 A：生成完整文章 */
  articleGenerating: boolean
  articleError?: string
  articleWarning?: string
  /** 阶段 B：基于最终文章和 IP 生成每段画面方案 */
  visualsGenerating: boolean
  visualsError?: string
  visualsWarning?: string
  /** 从 IP 工坊投影来的可用角色；只包含有 approved_anchor 的 IP */
  ipLibrary: GroupIpProfile[]
  ipLibraryOpen: boolean
  ipError?: string
  /** 组图是否把 IP 原型锚点作为参考图传给 /images/edits */
  useIpReference: boolean
  /** 组图生成错误（逐段任务本身的状态在 mainStore.tasks 里） */
  groupImageError?: string
  /** 当前实际会使用的反推模型（视觉或文本回退） */
  effectiveModel?: string
  effectiveModelSource?: 'vision' | 'text'
  error?: string
}

const VISION_CONCURRENCY = 2
const PERSIST_DEBOUNCE_MS = 500

class ReverseStore {
  private state: ReverseAppState = {
    loaded: false,
    settings: { ...DEFAULT_VISION_SETTINGS },
    project: null,
    settingsOpen: false,
    reversingCount: 0,
    groupReversing: false,
    articleGenerating: false,
    visualsGenerating: false,
    ipLibrary: [],
    ipLibraryOpen: false,
    useIpReference: true,
  }

  private listeners = new Set<() => void>()
  private initPromise: Promise<void> | null = null
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  private visionAborts = new Map<string, AbortController>()
  private visionQueued = new Set<string>()
  private readonly visionQueue = new ConcurrencyQueue({ getConcurrency: () => VISION_CONCURRENCY })
  private groupAbort: AbortController | null = null
  private articleAbort: AbortController | null = null
  private visualsAbort: AbortController | null = null
  private groupAbortMessage: string | null = null
  private articleAbortMessage: string | null = null
  private visualsAbortMessage: string | null = null
  private readonly main: MainStorePort

  constructor(main: MainStorePort = mainStorePort) {
    this.main = main
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  getState = () => this.state

  private set(patch: Partial<ReverseAppState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((cb) => cb())
  }

  private setError(error: string | undefined) {
    this.set({ error })
  }

  /** 清掉上一次操作的错误提示（导入弹窗等入口在开始新操作前调用） */
  clearError() {
    if (this.state.error) this.setError(undefined)
  }

  private ensureProject(): ReverseProject {
    if (this.state.project) return this.state.project
    const now = Date.now()
    const project: ReverseProject = {
      version: 1,
      id: uid('rp_'),
      name: '反推项目',
      items: [],
      params: { ...this.main.getSettings().defaultParams },
      createdAt: now,
      updatedAt: now,
    }
    this.set({ project })
    return project
  }

  private setProject(project: ReverseProject) {
    this.set({ project: { ...project, updatedAt: Date.now() } })
  }

  private patchItem(id: string, patch: Partial<ReverseItem>): void {
    const project = this.state.project
    if (!project) return
    const items = project.items.map((item) =>
      item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
    )
    this.setProject({ ...project, items })
  }

  /* ---------------- 初始化 ---------------- */

  init() {
    this.initPromise ??= this.doInit()
    return this.initPromise
  }

  private async doInit() {
    if (this.main.isDemo()) {
      this.set({
        loaded: true,
        settings: { ...DEFAULT_VISION_SETTINGS },
        project: null,
        ipLibrary: [],
      })
      return
    }
    try {
      const [settings, raw] = await Promise.all([loadVisionSettings(), loadReverseProject()])
      const project = sanitizeProject(raw)
      await ipStudioStore.init()
      this.set({
        loaded: true,
        settings,
        project,
        ipLibrary: ipStudioStore.getState().groupProfiles,
      })
      // IP 工坊的项目/原型变化后，反推侧的选择器保持同步。
      ipStudioStore.subscribe(() => {
        this.set({ ipLibrary: ipStudioStore.getState().groupProfiles })
      })
      await this.refreshEffectiveModel()
      if (raw && !project) this.main.log('warn', '反推项目记录损坏，已忽略')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ loaded: true })
      this.main.log('error', `反推项目加载失败：${msg}`)
    }
  }

  /* ---------------- 项目与上传 ---------------- */

  async addFiles(files: FileList | File[]) {
    this.groupAbortMessage = '图片已变化，整组分析已停止，请重新一起反推'
    this.articleAbortMessage = '图片已变化，文案方案已停止，请重新生成'
    this.visualsAbortMessage = '图片已变化，画面方案已停止，请重新生成'
    this.groupAbort?.abort()
    this.articleAbort?.abort()
    this.visualsAbort?.abort()
    if (this.main.isDemo()) {
      this.setError('演示模式不支持反推上传')
      return
    }
    // 先复制 File 引用：调用方可能在 change 事件里立刻清空 input.value，FileList 会变成空
    const list = Array.from(files as ArrayLike<File>)
    await this.init()
    const project = this.state.project ?? this.ensureProject()
    const existing = project.items.map((item) => item.sourceBlob)
    const { accepted, rejected } = normalizeReverseFiles(list, existing)
    if (accepted.length === 0) {
      this.setError(rejected[0]?.reason ?? '没有可添加的图片')
      return
    }

    const added: ReverseItem[] = []
    for (const file of accepted) {
      const sourceBlob = await makeReverseSourceBlob(file)
      const sourceThumb = (await makeThumbBlob(sourceBlob)) ?? sourceBlob
      const now = Date.now()
      added.push({
        id: uid('ri_'),
        position: project.items.length + added.length,
        sourceBlob,
        sourceThumb,
        prompt: '',
        status: 'uploaded',
        createdAt: now,
        updatedAt: now,
      })
    }
    this.setProject({
      ...project,
      items: [...project.items, ...added],
      // 图片集合变化后，原有整组风格和组图方案可能已过期
      styleUpdatedAt: project.sharedPrompt ? Date.now() : project.styleUpdatedAt,
    })
    this.persistNow()
    this.set({ groupImageError: undefined, error: undefined })
    this.main.log('success', `反推项目添加了 ${added.length} 张图片`)
    if (rejected.length > 0) {
      this.main.log('warn', `有 ${rejected.length} 张图片未添加：${rejected[0].reason}`)
    }
  }

  removeItem(id: string) {
    this.groupAbortMessage = '图片已变化，整组分析已停止，请重新一起反推'
    this.articleAbortMessage = '图片已变化，文案方案已停止，请重新生成'
    this.visualsAbortMessage = '图片已变化，画面方案已停止，请重新生成'
    this.groupAbort?.abort()
    this.articleAbort?.abort()
    this.visualsAbort?.abort()
    const project = this.state.project
    if (!project) return
    this.visionAborts.get(id)?.abort()
    this.visionAborts.delete(id)
    const items = project.items
      .filter((item) => item.id !== id)
      .map((item, position) => ({ ...item, position }))
    this.setProject({
      ...project,
      items,
      styleUpdatedAt: project.sharedPrompt ? Date.now() : project.styleUpdatedAt,
    })
    this.persistNow()
    this.set({ groupImageError: undefined })
  }

  clearProject() {
    for (const section of this.state.project?.groupPlan?.sections ?? []) {
      if (section.taskId && this.main.getTask(section.taskId)?.status === 'running') {
        this.main.cancelTask(section.taskId)
      }
    }
    this.groupAbortMessage = '项目已清空，整组分析已停止'
    this.articleAbortMessage = '项目已清空，文案生成已停止'
    this.visualsAbortMessage = '项目已清空，画面方案生成已停止'
    this.groupAbort?.abort()
    this.articleAbort?.abort()
    this.visualsAbort?.abort()
    for (const controller of this.visionAborts.values()) controller.abort()
    this.visionAborts.clear()
    this.visionQueue.clear()
    this.visionQueued.clear()
    this.set({
      project: null,
      error: undefined,
      groupError: undefined,
      groupWarning: undefined,
      articleError: undefined,
      articleWarning: undefined,
      visualsError: undefined,
      visualsWarning: undefined,
      groupImageError: undefined,
      ipLibraryOpen: false,
      ipError: undefined,
      useIpReference: true,
      reversingCount: 0,
      groupReversing: false,
      articleGenerating: false,
      visualsGenerating: false,
    })
    if (this.persistTimer) clearTimeout(this.persistTimer)
    void deleteReverseProject().catch((err) => {
      this.main.log('warn', `清空反推项目失败：${err instanceof Error ? err.message : String(err)}`)
    })
    this.main.log('info', '反推项目已清空（历史任务保留）')
  }

  updatePrompt(id: string, prompt: string) {
    this.patchItem(id, { prompt, warning: undefined })
    this.persistSoon()
  }

  updateSharedPrompt(prompt: string) {
    const project = this.state.project
    if (!project) return
    this.setProject({
      ...project,
      sharedPrompt: prompt,
      styleUpdatedAt: Date.now(),
    })
    this.persistSoon()
  }

  updateStyleSummary(patch: Pick<ReverseProject, 'articleStyle' | 'sourceText' | 'sharedAnalysis'>) {
    const project = this.state.project
    if (!project) return
    this.setProject({ ...project, ...patch, styleUpdatedAt: Date.now() })
    this.persistSoon()
  }

  updateGroupPlan(patch: Partial<ReverseGroupPlan>) {
    const project = this.state.project
    if (!project?.groupPlan) return
    const touchesArticle =
      Object.prototype.hasOwnProperty.call(patch, 'title') ||
      Object.prototype.hasOwnProperty.call(patch, 'article')
    this.setProject({
      ...project,
      groupPlan: {
        ...project.groupPlan,
        ...patch,
        articleUpdatedAt: touchesArticle ? Date.now() : project.groupPlan.articleUpdatedAt,
        updatedAt: Date.now(),
      },
    })
    this.persistSoon()
  }

  updateParams(params: GenParams) {
    const project = this.state.project
    if (!project) return
    this.setProject({ ...project, params })
    this.persistSoon()
  }

  /* ---------------- IP 工坊投影 ---------------- */

  getSelectedIp(): GroupIpProfile | undefined {
    const id = this.state.project?.selectedIpId
    return id ? this.state.ipLibrary.find((ip) => ip.id === id) : undefined
  }

  async openIpLibrary() {
    if (this.main.isDemo()) {
      this.set({ ipError: '演示模式不支持 IP 工坊' })
      return
    }
    await ipStudioStore.init()
    await ipStudioStore.refreshGroupProfiles()
    this.set({
      ipLibrary: ipStudioStore.getState().groupProfiles,
      ipLibraryOpen: true,
      ipError: undefined,
    })
  }

  closeIpLibrary() {
    this.set({ ipLibraryOpen: false })
  }

  setUseIpReference(value: boolean) {
    this.set({ useIpReference: value })
  }

  refreshIpProfiles() {
    this.set({ ipLibrary: ipStudioStore.getState().groupProfiles })
  }

  selectIp(id: string): boolean {
    const ip = this.state.ipLibrary.find((item) => item.id === id)
    if (!ip || (!ip.sheetBlob && !ip.templateId)) {
      this.set({ ipError: '这个 IP 还没有冻结原型，先在 IP 工坊完成 vN 再选为当前 IP' })
      return false
    }
    const project = this.state.project ?? this.ensureProject()
    this.setProject({ ...project, selectedIpId: id })
    this.persistSoon()
    this.set({ ipError: undefined })
    this.main.log('info', `当前 IP：${ip.name}（${ip.specVersion}）`)
    return true
  }

  /* ---------------- 视觉设置 ---------------- */

  openSettings() {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持反推设置')
      return
    }
    this.set({ settingsOpen: true })
  }

  closeSettings() {
    this.set({ settingsOpen: false })
  }

  async saveSettings(settings: VisionSettings) {
    await saveVisionSettings(settings)
    this.set({ settings, settingsOpen: false })
    await this.refreshEffectiveModel()
    this.main.log('info', `反推设置已保存（视觉模型=${settings.visionModel || '未填写'}）`)
  }

  private async refreshEffectiveModel(): Promise<void> {
    await this.getReverseSettingsCandidates()
  }

  /** 测试当前实际生效的反推端点；图片能力由「一起反推」本身验证 */
  async testEffectiveModel(): Promise<{ ok: boolean; message: string }> {
    const candidates = await this.getReverseSettingsCandidates()
    const first = candidates[0]
    const trace = startOperation({
      groupId: 'settings:vision',
      groupTitle: '反推模型测试',
      workspace: 'settings',
      kind: 'text.chat',
      title: '测试当前反推模型',
      model: first?.settings.visionModel,
      modelSource: first?.source === 'vision' ? 'vision-settings' : 'fallback-text',
      endpoint: first ? formatEndpoint(first.settings.visionBaseUrl, '/chat/completions') : undefined,
      transport: 'chat',
      streaming: false,
      request: { messages: 1, maxTokens: 64 },
    })
    if (candidates.length === 0) {
      const message = '还没有配置反推模型'
      trace.fail(new Error(message))
      return { ok: false, message }
    }
    let last = ''
    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index]
      trace.attempt(index + 1, { model: candidate.settings.visionModel, source: candidate.source })
      try {
        await requestChatJson({
          baseUrl: candidate.settings.visionBaseUrl,
          apiKey: candidate.settings.visionApiKey,
          model: candidate.settings.visionModel,
          messages: [{ role: 'user', content: '请只回复 OK' }],
          maxTokens: 64,
          signal: AbortSignal.timeout(15000),
          trace,
        })
        trace.finish({ preview: `当前模型可用：${candidate.settings.visionModel}` })
        return { ok: true, message: `当前模型可用：${candidate.settings.visionModel}` }
      } catch (err) {
        last = err instanceof Error ? err.message : String(err)
        trace.event('warn', 'fallback', `候选 ${index + 1} 失败：${last}`)
      }
    }
    trace.fail(new Error(last || '连接失败'))
    return { ok: false, message: last || '连接失败' }
  }

  /** 用 64×64 纯红 PNG 验证当前模型是否真的接受 image_url，而不是只测文本可达 */
  async testImageInput(): Promise<{ ok: boolean; message: string }> {
    const candidates = await this.getReverseSettingsCandidates()
    const first = candidates[0]
    if (!first) return { ok: false, message: '还没有配置反推模型' }
    const trace = startOperation({
      groupId: 'settings:vision-image',
      groupTitle: '反推模型测试',
      workspace: 'settings',
      kind: 'probe.models',
      title: '测试图片输入',
      model: first.settings.visionModel,
      modelSource: first.source === 'vision' ? 'vision-settings' : 'fallback-text',
      endpoint: formatEndpoint(first.settings.visionBaseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      // 推理模型会把 token 先花在 reasoning_content 上；64 会让探针误判为「读不出图」
      request: { messages: 1, maxTokens: 512, imageCount: 1 },
    })
    try {
      const choice = await requestChatJson({
        baseUrl: first.settings.visionBaseUrl,
        apiKey: first.settings.visionApiKey,
        model: first.settings.visionModel,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: PROBE_IMAGE_PROMPT },
              { type: 'image_url', image_url: { url: PROBE_PNG_DATA_URL } },
            ],
          },
        ],
        temperature: 0,
        maxTokens: 512,
        signal: AbortSignal.timeout(30000),
        trace,
      })
      const text = contentToText(choice.content).trim()
      const ok = /红|red/i.test(text)
      const message = ok
        ? `图片输入正常（${first.settings.visionModel}）`
        : `模型没有读出测试图颜色，返回：${text.slice(0, 60) || '（空）'}`
      if (ok) trace.finish({ preview: message })
      else trace.fail(new Error(message))
      return { ok, message }
    } catch (err) {
      const message = reverseErrorMessage(err, {
        imageCount: 1,
        model: first.settings.visionModel,
        source: first.source,
        probe: true,
      })
      trace.fail(err)
      return { ok: false, message }
    }
  }

  setSourceNote(note: Pick<ReverseSourceNote, 'title' | 'author' | 'url' | 'desc'>) {
    const project = this.state.project ?? this.ensureProject()
    const title = note.title.trim() || project.name
    this.setProject({
      ...project,
      name: title,
      sourceNote: {
        title,
        author: note.author.trim(),
        url: note.url.trim(),
        desc: note.desc?.trim() || undefined,
      },
    })
    this.persistSoon()
  }

  /* ---------------- 反推 ---------------- */

  async reverseTogether() {
    if (this.main.isDemo()) {
      this.set({ groupError: '演示模式不支持整组反推' })
      return
    }
    await this.init()
    if (
      this.state.groupReversing ||
      this.state.reversingCount > 0 ||
      this.state.articleGenerating ||
      this.state.visualsGenerating
    ) {
      this.set({ groupError: '当前已有反推或文案任务在进行，请先完成或取消' })
      return
    }
    const project = this.state.project
    if (!project || project.items.length === 0) {
      this.set({ groupError: '请先导入一组图片' })
      return
    }
    const candidates = await this.getReverseSettingsCandidates()
    if (candidates.length === 0) {
      this.set({ groupError: '还没有配置反推模型：请在「正文配图」设置里配置文本模型，或在「反推设置」里配置视觉模型' })
      this.openSettings()
      return
    }
    const snapshotIds = project.items.map((item) => item.id)
    const first = candidates[0]
    const trace = startOperation({
      groupId: `${project.id}:group`,
      groupTitle: `${project.sourceNote?.title || project.name || '反推项目'} · 整组反推`,
      workspace: 'reverse',
      kind: 'vision.group',
      title: `整组反推 · ${project.items.length} 张`,
      model: first?.settings.visionModel,
      modelSource: first?.source === 'vision' ? 'vision-settings' : 'fallback-text',
      endpoint: first ? formatEndpoint(first.settings.visionBaseUrl, '/chat/completions') : undefined,
      transport: 'chat',
      streaming: true,
      request: {
        preview: previewText(project.sourceNote?.title || project.name),
        imageCount: project.items.length,
      },
      links: { projectId: project.id },
    })
    const controller = new AbortController()
    this.groupAbort = controller
    this.set({ groupReversing: true, groupError: undefined, groupWarning: undefined })
    try {
      const result = await runWithVisionFallback(
        candidates,
        (candidate) =>
          reversePromptFromImages(
            project.items.map((item) => item.sourceBlob),
            candidate.settings,
            {
              signal: controller.signal,
              trace,
              noteTitle: project.sourceNote?.title,
              noteText: project.sourceNote?.desc,
            },
          ),
        (message) => {
          trace.event('warn', 'fallback', message)
          this.main.log('warn', message)
        },
      )
      const current = this.state.project
      if (!current || current.items.map((item) => item.id).join('|') !== snapshotIds.join('|')) {
        throw new Error('图片列表在整组反推期间发生变化，请重新执行整组反推')
      }
      this.setProject({
        ...current,
        sharedPrompt: result.prompt,
        stylePromptVersion: result.stylePromptVersion,
        sharedAnalysis: result.analysis,
        articleStyle: result.articleStyle,
        // 小红书正文优先；没有正文时才用视觉模型的图中 OCR。
        sourceText: project.sourceNote?.desc?.trim() || result.sourceText,
        suggestedSections: result.suggestedSections,
        styleUpdatedAt: Date.now(),
      })
      trace.finish({
        preview: previewText(result.prompt),
        contentChars: result.prompt.length,
        ...(result.warning ? {} : {}),
      })
      this.set({ groupWarning: result.warning })
      this.persistSoon()
      this.main.log('success', `整组反推完成（${snapshotIds.length} 张图片，纯风格 Prompt）`)
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
      if (aborted) trace.cancel('用户取消一起反推')
      else trace.fail(err)
      if (aborted) {
        this.set({ groupWarning: this.groupAbortMessage ?? '已取消一起反推', groupError: undefined })
      } else {
        this.set({
          groupError: reverseErrorMessage(err, {
            imageCount: snapshotIds.length,
            model: first?.settings.visionModel,
            source: first?.source,
          }),
        })
      }
    } finally {
      this.groupAbortMessage = null
      if (this.groupAbort === controller) this.groupAbort = null
      this.set({ groupReversing: false })
    }
  }

  cancelGroupReverse() {
    this.groupAbortMessage = '已取消一起反推'
    this.groupAbort?.abort()
  }

  /** 阶段 A：只生成完整文章和分段；画面方案留到 IP 确定后再生成 */
  async generateGroupArticle(keywords: string) {
    if (this.main.isDemo()) {
      this.set({ articleError: '演示模式不支持文章生成' })
      return
    }
    await this.init()
    const project = this.state.project
    const input = keywords.trim()
    if (!project?.sharedPrompt?.trim()) {
      this.set({ articleError: '请先执行整组反推，生成纯视觉风格 Prompt' })
      return
    }
    if (project.stylePromptVersion !== 2) {
      this.set({ articleError: '当前风格总结是旧版，包含原角色/场景；请重新一起反推后再生成文章' })
      return
    }
    if (!input) {
      this.set({ articleError: '请输入新的主题或关键词' })
      return
    }
    if (
      this.state.groupReversing ||
      this.state.reversingCount > 0 ||
      this.state.articleGenerating ||
      this.state.visualsGenerating
    ) {
      this.set({ articleError: '当前已有反推或文案任务在进行，请先完成或取消' })
      return
    }
    const styleSnapshot = `${project.sharedPrompt}\n${project.articleStyle ?? ''}\n${project.sourceText ?? ''}\n${project.sourceNote?.desc ?? ''}`
    let trace: OperationTracer | null = null
    const controller = new AbortController()
    this.articleAbort = controller
    this.set({
      articleGenerating: true,
      articleError: undefined,
      articleWarning: undefined,
      visualsError: undefined,
      visualsWarning: undefined,
    })
    try {
      // 每次生成前重新读取文本设置，确保正文配图设置里刚保存的新端点立即生效。
      const textSettings = await loadIllustrationSettings()
      trace = startOperation({
        groupId: `${project.id}:article`,
        groupTitle: project.sourceNote?.title || project.name || '反推项目',
        workspace: 'reverse',
        kind: 'text.article',
        title: '生成完整文章',
        model: textSettings.textModel,
        modelSource: 'manga-settings',
        endpoint: formatEndpoint(textSettings.textBaseUrl, '/chat/completions'),
        transport: 'chat',
        streaming: false,
        request: { preview: previewText(input), chars: input.length },
        links: { projectId: project.id },
      })
      const result = await generateGroupArticle({
        textSettings,
        stylePrompt: project.sharedPrompt,
        articleStyle: project.articleStyle,
        sourceText: project.sourceNote?.desc || project.sourceText,
        sourceTitle: project.sourceNote?.title,
        suggestedSections: project.suggestedSections,
        keywords: input,
        signal: controller.signal,
        trace,
      })
      const current = this.state.project
      const currentStyle = `${current?.sharedPrompt ?? ''}\n${current?.articleStyle ?? ''}\n${current?.sourceText ?? ''}\n${current?.sourceNote?.desc ?? ''}`
      if (!current || currentStyle !== styleSnapshot) {
        throw new Error('原文风格总结已被修改，请重新生成文章')
      }
      const now = Date.now()
      const plan: ReverseGroupPlan = {
        keywords: input,
        title: result.title,
        article: result.article,
        sections: result.sections,
        groupPrompt: project.sharedPrompt.trim(),
        imageSeriesTitle: undefined,
        promptVersion: 3,
        outputMode: 'xiaohei',
        articleUpdatedAt: now,
        visualsGeneratedAt: undefined,
        ipId: undefined,
        createdAt: now,
        updatedAt: now,
      }
      trace?.finish({ preview: previewText(result.title), contentChars: result.article.length })
      this.setProject({ ...current, groupPlan: plan })
      this.set({ articleWarning: result.warning })
      this.persistSoon()
      this.main.log('success', `完整文章生成完成（${result.sections.length} 段），下一步生成画面方案`)
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
      if (aborted) trace?.cancel('用户取消文章生成')
      else trace?.fail(err)
      if (aborted) {
        this.set({ articleWarning: this.articleAbortMessage ?? '已取消文章生成', articleError: undefined })
      } else {
        this.set({ articleError: err instanceof Error ? err.message : String(err) })
      }
    } finally {
      this.articleAbortMessage = null
      if (this.articleAbort === controller) this.articleAbort = null
      this.set({ articleGenerating: false })
    }
  }

  cancelGroupArticle() {
    this.articleAbortMessage = '已取消文章生成'
    this.articleAbort?.abort()
  }

  /** 兼容旧调用点 */
  cancelGroupPlan() {
    this.cancelGroupArticle()
  }

  /**
   * 把当前文章交给正文配图工作区；原创 IP 可选，缺省时用小黑。
   * 反推不再自己生成组图；后续 shot list、生成、QA、导出都复用正文配图五步。
   */
  async handoffToIllustration(): Promise<IllustrationProject | null> {
    const project = this.state.project
    const plan = project?.groupPlan
    if (!project || !plan?.article.trim()) {
      this.set({ visualsError: '请先生成完整文章，再转到正文配图' })
      return null
    }
    // IP 可选：没选原创 IP 时配图项目默认用小黑，不再阻塞主链路
    const next = buildIllustrationProjectFromReverse({
      reverseProject: project,
      plan,
      ip: this.getSelectedIp(),
    })
    await illustrationStore.importProject(next)
    const current = this.state.project
    if (current?.groupPlan) {
      this.setProject({
        ...current,
        groupPlan: {
          ...current.groupPlan,
          outputMode: 'xiaohei',
          illustrationProjectId: next.id,
          updatedAt: Date.now(),
        },
      })
      this.persistSoon()
    }
    this.set({ visualsError: undefined })
    this.main.log('success', `已创建正文配图项目：${next.title}`)
    return next
  }

  /** 阶段 B：用最终文章 + 选中 IP + 纯风格生成每段画面方案 */
  async generateGroupVisuals() {
    if (this.main.isDemo()) {
      this.set({ visualsError: '演示模式不支持画面方案生成' })
      return
    }
    await this.init()
    const project = this.state.project
    const plan = project?.groupPlan
    const stylePrompt = project?.sharedPrompt?.trim() ?? ''
    if (!project || !plan) {
      this.set({ visualsError: '请先生成完整文章' })
      return
    }
    if (project.stylePromptVersion !== 2) {
      this.set({ visualsError: '当前风格总结是旧版，请重新一起反推后再生成画面方案' })
      return
    }
    if (!stylePrompt) {
      this.set({ visualsError: '纯视觉风格 Prompt 为空，请先在第二步补充' })
      return
    }
    if (project.styleUpdatedAt && project.styleUpdatedAt > plan.createdAt) {
      this.set({ visualsError: '风格或原文摘要已修改，请先重新生成文章，再生成画面方案' })
      return
    }
    if (plan.sections.length === 0 || !plan.article.trim()) {
      this.set({ visualsError: '文章还没有内容，请先生成完整文章' })
      return
    }
    const ip = this.getSelectedIp()
    if (!ip || (!ip.sheetBlob && !ip.templateId)) {
      this.set({ visualsError: '请先在 IP 工坊冻结一个原型，再选为当前 IP' })
      return
    }
    if (
      this.state.groupReversing ||
      this.state.reversingCount > 0 ||
      this.state.articleGenerating ||
      this.state.visualsGenerating
    ) {
      this.set({ visualsError: '当前已有反推或文案任务在进行，请先完成或取消' })
      return
    }

    const articleSignature = groupArticleSignature(plan)
    const ipSignature = `${ip.id}:${ip.updatedAt}`
    let trace: OperationTracer | null = null
    const controller = new AbortController()
    this.visualsAbort = controller
    this.set({ visualsGenerating: true, visualsError: undefined, visualsWarning: undefined })
    try {
      const textSettings = await loadIllustrationSettings()
      trace = startOperation({
        groupId: `${project.id}:visuals`,
        groupTitle: project.sourceNote?.title || project.name || '反推项目',
        workspace: 'reverse',
        kind: 'text.visuals',
        title: '生成画面方案',
        model: textSettings.textModel,
        modelSource: 'manga-settings',
        endpoint: formatEndpoint(textSettings.textBaseUrl, '/chat/completions'),
        transport: 'chat',
        streaming: false,
        request: {
          preview: previewText(plan.title || plan.article),
          chars: plan.article.length,
          imageCount: plan.sections.length,
        },
        links: { projectId: project.id },
      })
      const result = await generateGroupVisuals({
        textSettings,
        stylePrompt,
        ip,
        title: plan.title,
        article: plan.article,
        sections: plan.sections,
        signal: controller.signal,
        trace,
      })
      const current = this.state.project
      const currentPlan = current?.groupPlan
      const currentIp = this.getSelectedIp()
      if (
        !current ||
        !currentPlan ||
        groupArticleSignature(currentPlan) !== articleSignature ||
        current.sharedPrompt?.trim() !== stylePrompt ||
        !currentIp ||
        `${currentIp.id}:${currentIp.updatedAt}` !== ipSignature
      ) {
        throw new Error('文章、风格或 IP 在生成期间发生变化，请重新生成画面方案')
      }
      const visualById = new Map(result.sections.map((visual) => [visual.id, visual]))
      const sections = currentPlan.sections.map((section) => {
        const visual = visualById.get(section.id)
        if (!visual) throw new Error(`第 ${section.id} 段没有返回画面方案，请重试`)
        // 画面方案变了，旧图片不再对应当前正文；保留历史任务，但清空分段映射
        return {
          ...section,
          imageHint: visual.imageHint,
          imageText: visual.imageText,
          imagePrompt: visual.imagePrompt,
          taskId: undefined,
        }
      })
      const now = Date.now()
      this.setProject({
        ...current,
        groupPlan: {
          ...currentPlan,
          sections,
          imageSeriesTitle: result.seriesTitle,
          ipId: ip.id,
          promptVersion: 3,
          visualsGeneratedAt: now,
          updatedAt: now,
        },
      })
      trace?.finish({ preview: previewText(result.seriesTitle), imageCount: sections.length })
      this.set({ visualsWarning: result.warning })
      this.persistSoon()
      this.main.log('success', `画面方案生成完成（${sections.length} 段，系列标题：${result.seriesTitle}）`)
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
      if (aborted) trace?.cancel('用户取消画面方案生成')
      else trace?.fail(err)
      if (aborted) {
        this.set({ visualsWarning: this.visualsAbortMessage ?? '已取消画面方案生成', visualsError: undefined })
      } else {
        this.set({ visualsError: err instanceof Error ? err.message : String(err) })
      }
    } finally {
      this.visualsAbortMessage = null
      if (this.visualsAbort === controller) this.visualsAbort = null
      this.set({ visualsGenerating: false })
    }
  }

  cancelGroupVisuals() {
    this.visualsAbortMessage = '已取消画面方案生成'
    this.visualsAbort?.abort()
  }

  updateGroupSection(
    sectionId: string,
    patch: Partial<Pick<ReverseArticleSection, 'title' | 'text' | 'imageHint' | 'imageText' | 'imagePrompt'>>,
  ) {
    const project = this.state.project
    if (!project?.groupPlan) return
    const touchesArticle =
      Object.prototype.hasOwnProperty.call(patch, 'title') ||
      Object.prototype.hasOwnProperty.call(patch, 'text')
    const sections = project.groupPlan.sections.map((section) =>
      section.id === sectionId ? { ...section, ...patch } : section,
    )
    this.setProject({
      ...project,
      groupPlan: {
        ...project.groupPlan,
        sections,
        articleUpdatedAt: touchesArticle ? Date.now() : project.groupPlan.articleUpdatedAt,
        updatedAt: Date.now(),
      },
    })
    this.persistSoon()
  }

  /** 出图前的统一门禁：旧风格、旧方案、过期画面、未选 IP 都拦在这里 */
  private prepareGroupGeneration(): {
    project: ReverseProject
    plan: ReverseGroupPlan
    ip: GroupIpProfile
  } | null {
    const project = this.state.project
    const plan = project?.groupPlan
    if (!project || !plan) {
      this.set({ groupImageError: '请先生成完整文章和画面方案' })
      return null
    }
    if (this.state.articleGenerating || this.state.visualsGenerating) {
      this.set({ groupImageError: '正在生成文章或画面方案，请完成后再出图' })
      return null
    }
    if (project.stylePromptVersion !== 2) {
      this.set({ groupImageError: '当前风格总结是旧版，请重新一起反推后再出图' })
      return null
    }
    if (plan.promptVersion !== 3) {
      this.set({ groupImageError: '旧方案缺少图上文案，请重新生成画面方案后再出图' })
      return null
    }
    if (!plan.visualsGeneratedAt) {
      this.set({ groupImageError: '还没有生成画面方案，请先完成第 3 步' })
      return null
    }
    if (plan.articleUpdatedAt && plan.visualsGeneratedAt < plan.articleUpdatedAt) {
      this.set({ groupImageError: '正文或分段已修改，画面方案过期；请重新生成画面方案' })
      return null
    }
    if (project.styleUpdatedAt && project.styleUpdatedAt > plan.createdAt) {
      this.set({ groupImageError: '风格或原文摘要已修改，请重新生成文章和画面方案' })
      return null
    }
    if (!plan.imageSeriesTitle?.trim()) {
      this.set({ groupImageError: '画面方案缺少系列标题，请重新生成画面方案' })
      return null
    }
    if (plan.sections.length === 0 || plan.sections.some((section) => !section.imagePrompt.trim())) {
      this.set({ groupImageError: '有分段缺少英文画面 Prompt，请重新生成画面方案' })
      return null
    }
    if (plan.sections.some((section) => !section.imageText.trim())) {
      this.set({ groupImageError: '有分段缺少图上短句，请重新生成画面方案' })
      return null
    }
    const ip = this.getSelectedIp()
    if (!ip || (!ip.sheetBlob && !ip.templateId)) {
      this.set({ groupImageError: '请先在 IP 工坊冻结一个原型，再选为当前 IP' })
      return null
    }
    if (plan.ipId !== ip.id) {
      this.set({ groupImageError: '当前选中的 IP 与画面方案不一致，请重新生成画面方案' })
      return null
    }
    if (ip.updatedAt > plan.visualsGeneratedAt) {
      this.set({ groupImageError: 'IP 设定已更新，请重新生成画面方案后再出图' })
      return null
    }
    if (!this.main.getSettings().model.trim()) {
      this.set({ groupImageError: '还没有配置生图模型，请先在生图设置里配置' })
      return null
    }
    return { project, plan, ip }
  }

  private submitGroupSection(
    project: ReverseProject,
    plan: ReverseGroupPlan,
    section: ReverseArticleSection,
    index: number,
    ip: GroupIpProfile,
  ): string | null {
    const prompt = buildGroupSectionPrompt({
      stylePrompt: plan.groupPrompt,
      seriesTitle: plan.imageSeriesTitle ?? '',
      ip,
      section,
      index,
      total: plan.sections.length,
      useIpReference: this.state.useIpReference,
    })
    const refs = this.state.useIpReference && ip.sheetBlob ? [ip.sheetBlob] : undefined
    const result = this.main.submitTask(prompt, project.params, 1, refs, {
      origin: 'reverse',
      reverseItemId: section.id,
    })
    if (!result.ok || !result.taskId) {
      this.set({ groupImageError: result.error ?? '提交组图任务失败' })
      return null
    }
    return result.taskId
  }

  /**
   * 按文案分段生成组图：
   * - sample：只生成第 1 张样张
   * - remaining：只补没有任务或失败/取消的段
   * - all：生成所有段（已完成段会重新生成）
   */
  async generateGroupImages(mode: 'sample' | 'remaining' | 'all' = 'all') {
    if (this.main.isDemo()) {
      this.set({ groupImageError: '演示模式不支持组图生成' })
      return
    }
    const prepared = this.prepareGroupGeneration()
    if (!prepared) return
    const { project, plan, ip } = prepared

    const targets = plan.sections
      .map((section, index) => ({ section, index }))
      .filter(({ section }) => {
        if (mode === 'sample') return false
        const task = section.taskId ? this.main.getTask(section.taskId) : undefined
        if (!task) return true
        if (mode === 'remaining') return task.status === 'failed' || task.status === 'cancelled'
        return task.status !== 'running'
      })
    const selected = mode === 'sample' ? [{ section: plan.sections[0], index: 0 }] : targets
    if (selected.length === 0) {
      this.set({ groupImageError: mode === 'remaining' ? '没有待生成的段落' : '没有可生成的段落' })
      return
    }

    this.set({ groupImageError: undefined })
    const sections = [...plan.sections]
    let submitted = 0
    for (const { section, index } of selected) {
      const taskId = this.submitGroupSection(project, plan, section, index, ip)
      if (!taskId) break
      sections[index] = { ...sections[index], taskId }
      submitted++
    }
    this.setProject({
      ...project,
      groupPlan: { ...plan, sections, generationParams: { ...project.params } },
    })
    this.persistNow()
    if (submitted > 0) {
      this.main.log(
        'success',
        `已提交 ${submitted} 张组图任务（IP：${ip.name}${this.state.useIpReference ? '，使用原型锚点参考' : '，仅文本描述'}）`,
      )
    }
  }

  regenerateGroupSection(sectionId: string) {
    const prepared = this.prepareGroupGeneration()
    if (!prepared) return
    const { project, plan, ip } = prepared
    const index = plan.sections.findIndex((section) => section.id === sectionId)
    if (index < 0) return
    const taskId = this.submitGroupSection(project, plan, plan.sections[index], index, ip)
    if (!taskId) return
    const sections = plan.sections.map((section, i) =>
      i === index ? { ...section, taskId } : section,
    )
    this.setProject({
      ...project,
      groupPlan: { ...plan, sections, generationParams: { ...project.params } },
    })
    this.persistNow()
    this.set({ groupImageError: undefined })
    this.main.log('info', `已重新提交第 ${index + 1} 段组图（IP：${ip.name}）`)
  }

  cancelGroupGeneration() {
    const plan = this.state.project?.groupPlan
    if (!plan) return
    for (const section of plan.sections) {
      if (!section.taskId) continue
      if (this.main.getTask(section.taskId)?.status === 'running') this.main.cancelTask(section.taskId)
    }
    this.set({ groupImageError: undefined })
    this.main.log('warn', '已取消运行中的组图任务')
  }

  /**
   * 反推模型候选：优先视觉端点，文本端点作为回退。
   * 具体候选顺序和 404 回退在 reverse-vision.ts，独立图片反推模块共用。
   */
  private async getReverseSettingsCandidates(): Promise<ReverseVisionCandidate[]> {
    let text = { textBaseUrl: '', textApiKey: '', textModel: '' }
    try {
      text = await loadIllustrationSettings()
    } catch {
      // 文本设置读取失败时只用视觉端点
    }
    const candidates = getReverseVisionCandidates(this.state.settings, text)
    const first = candidates[0]
    this.set({
      effectiveModel: first?.settings.visionModel,
      effectiveModelSource: first?.source,
    })
    return candidates
  }

  private async runVision(id: string): Promise<void> {
    if (this.state.groupReversing || this.state.articleGenerating || this.state.visualsGenerating) return
    const project = this.state.project
    const item = project?.items.find((x) => x.id === id)
    if (!project || !item) return
    const candidates = await this.getReverseSettingsCandidates()
    if (candidates.length === 0) {
      this.setError('还没有配置反推模型：请在「正文配图」设置里配置文本模型，或在「反推设置」里配置视觉模型')
      this.openSettings()
      return
    }

    const first = candidates[0]
    const trace = startOperation({
      groupId: `${project.id}:item:${item.id}`,
      groupTitle: `${project.sourceNote?.title || project.name || '反推项目'} · 图片 #${item.position + 1}`,
      workspace: 'reverse',
      kind: 'vision.single',
      title: `反推 · 图片 #${item.position + 1}`,
      model: first?.settings.visionModel,
      modelSource: first?.source === 'vision' ? 'vision-settings' : 'fallback-text',
      endpoint: first ? formatEndpoint(first.settings.visionBaseUrl, '/chat/completions') : undefined,
      transport: 'chat',
      streaming: false,
      request: { preview: previewText(project.sourceNote?.title || project.name), imageCount: 1 },
      links: { projectId: project.id, itemId: item.id },
    })
    const controller = new AbortController()
    this.visionAborts.set(id, controller)
    this.patchItem(id, { status: 'reversing', error: undefined, warning: undefined })
    this.set({ reversingCount: this.visionAborts.size })
    try {
      const outcome = await runReverseItemVision(
        {
          item,
          candidates,
          signal: controller.signal,
          errorContext: { model: first?.settings.visionModel, source: first?.source },
          reverse: (image, settings, options) => reversePromptFromImage(image, settings, { ...options, trace }),
        },
        runWithVisionFallback,
        (message) => {
          trace.event('warn', 'fallback', message)
          this.main.log('warn', message)
        },
      )
      if (outcome.ok) {
        trace.finish({
          preview: previewText(outcome.result.prompt),
          contentChars: outcome.result.prompt.length,
        })
        this.patchItem(id, {
          status: 'ready',
          prompt: outcome.result.prompt,
          analysis: outcome.result.analysis,
          warning: outcome.result.warning,
          error: undefined,
        })
        if (outcome.result.warning) this.main.log('warn', `反推完成但有提示：${outcome.result.warning}`)
        else this.main.log('success', '反推提示词完成')
      } else {
        if (outcome.aborted) trace.cancel('用户取消反推')
        else trace.fail({ message: outcome.message })
        this.patchItem(id, { status: 'failed', error: outcome.message })
        this.main.log(outcome.aborted ? 'warn' : 'error', `反推失败：${outcome.message}`)
      }
    } finally {
      this.visionAborts.delete(id)
      this.set({ reversingCount: this.visionAborts.size })
      this.persistSoon()
    }
  }

  async reverseItem(id: string) {
    if (this.state.groupReversing || this.state.articleGenerating || this.state.visualsGenerating) {
      this.setError('当前正在进行整组反推或文案生成，请先取消')
      return
    }
    if (this.main.isDemo()) {
      this.setError('演示模式不支持反推')
      return
    }
    await this.init()
    await this.runVision(id)
  }

  async reverseAll() {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持反推')
      return
    }
    await this.init()
    if (this.state.groupReversing || this.state.articleGenerating || this.state.visualsGenerating) {
      this.setError('当前正在进行整组反推或文案生成，请先取消')
      return
    }
    const candidates = await this.getReverseSettingsCandidates()
    if (candidates.length === 0) {
      this.setError('还没有配置反推模型：请在「正文配图」设置里配置文本模型，或在「反推设置」里配置视觉模型')
      this.openSettings()
      return
    }
    const project = this.state.project
    if (!project) return
    const ids = getPendingReverseItemIds(project)
    if (ids.length === 0) {
      this.setError('没有待反推的图片')
      return
    }
    this.setError(undefined)
    for (const id of ids) {
      if (this.visionQueued.has(id)) continue
      this.visionQueued.add(id)
      this.visionQueue.enqueue(async () => {
        try {
          await this.runVision(id)
        } finally {
          this.visionQueued.delete(id)
        }
      })
    }
  }

  cancelReverse() {
    if (this.state.groupReversing) this.groupAbortMessage = '已取消一起反推'
    if (this.state.articleGenerating) this.articleAbortMessage = '已取消文章生成'
    if (this.state.visualsGenerating) this.visualsAbortMessage = '已取消画面方案生成'
    this.groupAbort?.abort()
    this.articleAbort?.abort()
    this.visualsAbort?.abort()
    for (const controller of this.visionAborts.values()) controller.abort()
    this.visionQueue.clear()
    this.visionQueued.clear()
    if (this.state.reversingCount > 0) this.setError('已取消反推')
  }

  /* ---------------- 重绘 ---------------- */

  generateItem(id: string) {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持重绘')
      return false
    }
    const project = this.state.project
    const item = project?.items.find((x) => x.id === id)
    if (!project || !item) return false
    const result = submitReverseRender(project, item, this.main)
    if (!result.ok || !result.taskId) {
      this.setError(result.error ?? '提交重绘任务失败')
      return false
    }
    this.patchItem(id, {
      taskId: result.taskId,
      resultImageIds: result.imageIds ?? [],
      error: undefined,
    })
    this.persistSoon()
    this.main.log('info', '反推项目已提交重绘（原图参考）')
    return true
  }

  generateAll(): number {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持重绘')
      return 0
    }
    const project = this.state.project
    if (!project) return 0
    const ready = project.items.filter((item) => item.prompt.trim())
    if (ready.length === 0) {
      this.setError('还没有可用的 Prompt')
      return 0
    }
    let submitted = 0
    for (const item of ready) {
      if (this.generateItem(item.id)) submitted++
    }
    if (submitted > 0) this.main.log('success', `已提交 ${submitted} 个反推重绘任务`)
    return submitted
  }

  /* ---------------- 持久化 ---------------- */

  private persistSoon() {
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => this.persistNow(), PERSIST_DEBOUNCE_MS)
  }

  private persistNow() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    const project = this.state.project
    if (!project) return
    void saveReverseProject(project).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err)
      this.setError(`反推项目保存失败：${msg}`)
      this.main.log('error', `反推项目保存失败：${msg}`)
    })
  }
}

export const reverseStore = new ReverseStore()

export function useReverseStore(): ReverseAppState {
  return useSyncExternalStore(reverseStore.subscribe, reverseStore.getState)
}

export function useReverseStoreSelector<Selected>(
  selector: (state: ReverseAppState) => Selected,
  equality?: (previous: Selected, next: Selected) => boolean,
): Selected {
  return useExternalStoreSelector(reverseStore, selector, equality)
}
