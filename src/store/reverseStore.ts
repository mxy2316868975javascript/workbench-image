/**
 * 反推重绘 Store：单项目自动保存原图/Prompt/任务映射。
 * 视觉反推走独立小弟队列；重绘复用主 store 的生成队列与历史。
 */
import { useSyncExternalStore } from 'react'
import { useExternalStoreSelector } from './selector'
import {
  deleteReverseProject,
  loadIpLibrary,
  loadReverseProject,
  loadVisionSettings,
  saveIpLibrary,
  saveReverseProject,
  saveVisionSettings,
} from '../lib/db/reverse'
import { loadMangaSettings } from '../lib/db/manga'
import { makeReverseSourceBlob, makeThumbBlob, uid } from '../lib/image-utils'
import { normalizeReverseFiles } from '../lib/refs'
import { sanitizeProject } from '../lib/reverse-project'
import { reversePromptFromImage, reversePromptFromImages } from '../lib/vision'
import { generateGroupArticle, generateGroupVisuals } from '../lib/group-plan'
import { buildGroupSectionPrompt } from '../lib/group-generation'
import { buildIpSheetPrompt, MAX_IP_CHARACTERS, sanitizeIpLibrary } from '../lib/ip-library'
import { getReverseVisionCandidates, runWithVisionFallback, type ReverseVisionCandidate } from '../lib/reverse-vision'
import { requestChatJson } from '../lib/chat-client'
import { ConcurrencyQueue } from '../lib/concurrency-queue'
import type {
  GenParams,
  ReverseArticleSection,
  ReverseGroupPlan,
  ReverseIpCharacter,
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
  /** 全局原创 IP 库；只存 AI 生成的角色设定表 */
  ipLibrary: ReverseIpCharacter[]
  ipLibraryOpen: boolean
  ipError?: string
  /** 组图是否把 IP 设定表作为参考图传给 /images/edits */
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

/** 用于判断画面方案生成期间文章是否被改过 */
function groupArticleSignature(plan: ReverseGroupPlan): string {
  return [
    plan.title,
    plan.article,
    ...plan.sections.map((section) => `${section.id}|${section.title}|${section.text}`),
  ].join('\n')
}

type IpEditableFields = Pick<
  ReverseIpCharacter,
  'name' | 'brief' | 'appearance' | 'outfit' | 'colors' | 'personality' | 'styleNote'
>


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
      const [settings, raw, rawIps] = await Promise.all([
        loadVisionSettings(),
        loadReverseProject(),
        loadIpLibrary(),
      ])
      const project = sanitizeProject(raw)
      const ipLibrary = sanitizeIpLibrary(rawIps)
      this.set({ loaded: true, settings, project, ipLibrary })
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

  /* ---------------- 原创 IP 库 ---------------- */

  getSelectedIp(): ReverseIpCharacter | undefined {
    const id = this.state.project?.selectedIpId
    return id ? this.state.ipLibrary.find((ip) => ip.id === id) : undefined
  }

  openIpLibrary() {
    if (this.main.isDemo()) {
      this.set({ ipError: '演示模式不支持原创 IP 库' })
      return
    }
    this.set({ ipLibraryOpen: true, ipError: undefined })
  }

  closeIpLibrary() {
    this.set({ ipLibraryOpen: false })
  }

  setUseIpReference(value: boolean) {
    this.set({ useIpReference: value })
  }

  private setIps(ipLibrary: ReverseIpCharacter[]) {
    this.set({ ipLibrary })
    void saveIpLibrary(ipLibrary).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ ipError: `IP 库保存失败：${msg}` })
      this.main.log('error', `IP 库保存失败：${msg}`)
    })
  }

  createIpDraft(input: Partial<IpEditableFields>): string | null {
    if (this.state.ipLibrary.length >= MAX_IP_CHARACTERS) {
      this.set({ ipError: `IP 库最多保留 ${MAX_IP_CHARACTERS} 个角色，请先删除不用的 IP` })
      return null
    }
    const now = Date.now()
    const character: ReverseIpCharacter = {
      id: uid('ip_'),
      name: input.name?.trim() || '新 IP',
      brief: input.brief?.trim() || '',
      appearance: input.appearance?.trim() || '',
      outfit: input.outfit?.trim() || '',
      colors: input.colors?.trim() || '',
      personality: input.personality?.trim() || '',
      styleNote: input.styleNote?.trim() || undefined,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    }
    this.setIps([character, ...this.state.ipLibrary])
    this.set({ ipError: undefined })
    return character.id
  }

  updateIp(id: string, patch: Partial<IpEditableFields>) {
    const now = Date.now()
    this.setIps(
      this.state.ipLibrary.map((ip) =>
        ip.id === id
          ? {
              ...ip,
              ...patch,
              name: (patch.name ?? ip.name).trim() || ip.name,
              styleNote: (patch.styleNote ?? ip.styleNote ?? '').trim() || undefined,
              updatedAt: now,
            }
          : ip,
      ),
    )
  }

  /** 提交 AI 角色设定表任务；设定表只存在主 store 的图片里，保存后才写入 IP 库 */
  generateIpSheet(id: string): string | null {
    if (this.main.isDemo()) {
      this.set({ ipError: '演示模式不支持生成角色设定表' })
      return null
    }
    const ip = this.state.ipLibrary.find((item) => item.id === id)
    if (!ip) {
      this.set({ ipError: 'IP 不存在' })
      return null
    }
    if (!ip.name.trim()) {
      this.set({ ipError: '先填写 IP 名称' })
      return null
    }
    if (!this.main.getSettings().model.trim()) {
      this.set({ ipError: '还没有配置生图模型，请先去生图设置' })
      return null
    }
    const result = this.main.submitTask(
      buildIpSheetPrompt(ip),
      { size: '1536x1024', quality: 'high', background: 'opaque', output_format: 'png' },
      1,
    )
    if (!result.ok || !result.taskId) {
      this.set({ ipError: result.error ?? '提交 IP 设定表任务失败' })
      return null
    }
    const now = Date.now()
    this.setIps(
      this.state.ipLibrary.map((item) =>
        item.id === id
          ? {
              ...item,
              sheetTaskId: result.taskId,
              status: item.sheetBlob ? 'ready' : 'draft',
              error: undefined,
              updatedAt: now,
            }
          : item,
      ),
    )
    this.set({ ipError: undefined })
    this.main.log('info', `已提交 IP 设定表生成：${ip.name}`)
    return result.taskId
  }

  /** 把主 store 里生成好的设定表保存进 IP 库 */
  async saveIpSheet(id: string): Promise<boolean> {
    const ip = this.state.ipLibrary.find((item) => item.id === id)
    if (!ip?.sheetTaskId) {
      this.set({ ipError: '还没有可保存的设定表任务' })
      return false
    }
    const task = this.main.getTask(ip.sheetTaskId)
    if (!task || (task.status !== 'completed' && task.status !== 'partial')) {
      this.set({ ipError: '设定表还没有生成完成' })
      return false
    }
    const imageId =
      task.imageIds.find((id) => this.main.getImage(id)?.status === 'done') ??
      task.imageIds[0]
    if (!imageId) {
      this.set({ ipError: '设定表任务没有返回图片' })
      return false
    }
    try {
      const full = await this.main.getFullImage(imageId)
      const sheetBlob = full?.blob
      if (!sheetBlob) throw new Error('读取设定表图片失败')
      const now = Date.now()
      this.setIps(
        this.state.ipLibrary.map((item) =>
          item.id === id
            ? {
                ...item,
                sheetBlob,
                sheetMime: full?.mime || sheetBlob.type || 'image/png',
                sheetTaskId: undefined,
                status: 'ready',
                error: undefined,
                updatedAt: now,
              }
            : item,
        ),
      )
      this.set({ ipError: undefined })
      this.main.log('success', `IP 设定表已保存：${ip.name}`)
      return true
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ ipError: `保存设定表失败：${msg}` })
      return false
    }
  }

  deleteIp(id: string) {
    const next = this.state.ipLibrary.filter((ip) => ip.id !== id)
    this.setIps(next)
    const project = this.state.project
    if (project?.selectedIpId === id) {
      this.setProject({ ...project, selectedIpId: undefined })
      this.persistSoon()
    }
  }

  selectIp(id: string): boolean {
    const ip = this.state.ipLibrary.find((item) => item.id === id)
    if (!ip || ip.status !== 'ready' || !ip.sheetBlob) {
      this.set({ ipError: '这个 IP 还没有保存设定表，先生成并保存后再选为当前 IP' })
      return false
    }
    const project = this.state.project ?? this.ensureProject()
    this.setProject({ ...project, selectedIpId: id })
    this.persistSoon()
    this.set({ ipError: undefined })
    this.main.log('info', `当前原创 IP：${ip.name}`)
    return true
  }

  /** 导入 IP 库 JSON 解析后的角色；同 id 覆盖，最多保留 30 个 */
  importIps(characters: ReverseIpCharacter[]): number {
    const incoming = sanitizeIpLibrary(characters)
    if (incoming.length === 0) return 0
    const byId = new Map(this.state.ipLibrary.map((ip) => [ip.id, ip]))
    for (const ip of incoming) byId.set(ip.id, ip)
    const merged = Array.from(byId.values()).slice(0, MAX_IP_CHARACTERS)
    this.setIps(merged)
    this.set({ ipError: undefined })
    return incoming.length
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
    if (candidates.length === 0) return { ok: false, message: '还没有配置反推模型' }
    let last = ''
    for (const candidate of candidates) {
      try {
        await requestChatJson({
          baseUrl: candidate.settings.visionBaseUrl,
          apiKey: candidate.settings.visionApiKey,
          model: candidate.settings.visionModel,
          messages: [{ role: 'user', content: '请只回复 OK' }],
          maxTokens: 64,
          signal: AbortSignal.timeout(15000),
        })
        return { ok: true, message: `当前模型可用：${candidate.settings.visionModel}` }
      } catch (err) {
        last = err instanceof Error ? err.message : String(err)
      }
    }
    return { ok: false, message: last || '连接失败' }
  }

  setSourceNote(note: Pick<ReverseSourceNote, 'title' | 'author' | 'url'>) {
    const project = this.state.project ?? this.ensureProject()
    const title = note.title.trim() || project.name
    this.setProject({
      ...project,
      name: title,
      sourceNote: {
        title,
        author: note.author.trim(),
        url: note.url.trim(),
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
      this.set({ groupError: '还没有配置反推模型：请在「漫画」设置里配置文本模型，或在「反推设置」里配置视觉模型' })
      this.openSettings()
      return
    }
    const snapshotIds = project.items.map((item) => item.id)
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
            { signal: controller.signal },
          ),
        (message) => this.main.log('warn', message),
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
        sourceText: result.sourceText,
        suggestedSections: result.suggestedSections,
        styleUpdatedAt: Date.now(),
      })
      this.set({ groupWarning: result.warning })
      this.persistSoon()
      this.main.log('success', `整组反推完成（${snapshotIds.length} 张图片，纯风格 Prompt）`)
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
      if (aborted) {
        this.set({ groupWarning: this.groupAbortMessage ?? '已取消一起反推', groupError: undefined })
      } else {
        this.set({ groupError: err instanceof Error ? err.message : String(err) })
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
    const styleSnapshot = `${project.sharedPrompt}\n${project.articleStyle ?? ''}\n${project.sourceText ?? ''}`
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
      // 每次生成前重新读取文本设置，确保漫画设置里刚保存的新端点立即生效。
      const textSettings = await loadMangaSettings()
      const result = await generateGroupArticle({
        textSettings,
        stylePrompt: project.sharedPrompt,
        articleStyle: project.articleStyle,
        sourceText: project.sourceText,
        suggestedSections: project.suggestedSections,
        keywords: input,
        signal: controller.signal,
      })
      const current = this.state.project
      const currentStyle = `${current?.sharedPrompt ?? ''}\n${current?.articleStyle ?? ''}\n${current?.sourceText ?? ''}`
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
        articleUpdatedAt: now,
        visualsGeneratedAt: undefined,
        ipId: undefined,
        createdAt: now,
        updatedAt: now,
      }
      this.setProject({ ...current, groupPlan: plan })
      this.set({ articleWarning: result.warning })
      this.persistSoon()
      this.main.log('success', `完整文章生成完成（${result.sections.length} 段），下一步生成画面方案`)
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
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
    if (!ip || ip.status !== 'ready' || !ip.sheetBlob) {
      this.set({ visualsError: '请先在原创 IP 库里选择并保存一个 IP 设定表' })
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
    const controller = new AbortController()
    this.visualsAbort = controller
    this.set({ visualsGenerating: true, visualsError: undefined, visualsWarning: undefined })
    try {
      const textSettings = await loadMangaSettings()
      const result = await generateGroupVisuals({
        textSettings,
        stylePrompt,
        ip,
        title: plan.title,
        article: plan.article,
        sections: plan.sections,
        signal: controller.signal,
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
      this.set({ visualsWarning: result.warning })
      this.persistSoon()
      this.main.log('success', `画面方案生成完成（${sections.length} 段，系列标题：${result.seriesTitle}）`)
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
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
    ip: ReverseIpCharacter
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
    if (!ip || ip.status !== 'ready' || !ip.sheetBlob) {
      this.set({ groupImageError: '请先在原创 IP 库里选择并保存一个 IP 设定表' })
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
    ip: ReverseIpCharacter,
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
        `已提交 ${submitted} 张组图任务（IP：${ip.name}${this.state.useIpReference ? '，使用设定表参考' : '，仅文本描述'}）`,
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
      text = await loadMangaSettings()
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
    if (!item) return
    const candidates = await this.getReverseSettingsCandidates()
    if (candidates.length === 0) {
      this.setError('还没有配置反推模型：请在「漫画」设置里配置文本模型，或在「反推设置」里配置视觉模型')
      this.openSettings()
      return
    }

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
          reverse: reversePromptFromImage,
        },
        runWithVisionFallback,
        (message) => this.main.log('warn', message),
      )
      if (outcome.ok) {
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
      this.setError('还没有配置反推模型：请在「漫画」设置里配置文本模型，或在「反推设置」里配置视觉模型')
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
