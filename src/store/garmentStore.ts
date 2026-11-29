/**
 * 服装拆解 Store：项目管理、上传、视觉拆解、部件出图、拆解图合成与改款。
 * 只依赖主 Store 的最小端口；生图并发由主 Store 统一控制。
 */
import { useSyncExternalStore } from 'react'
import {
  deleteGarmentProject,
  listGarmentProjects,
  loadGarmentSettings,
  putGarmentProject,
  saveGarmentSettings,
} from '../lib/db/garments'
import { analyzeGarment } from '../lib/garment/analysis'
import { buildPartPrompt, pickPartRefs, rebuildPartPrompts, withPartPrompts } from '../lib/garment/parts'
import { probeGarmentEndpoint, type GarmentProbeResult } from '../lib/garment/probe'
import { renderGarmentSheet } from '../lib/garment/sheet-render'
import { SHEET_SIZE } from '../lib/garment/sheet-layout'
import {
  createGarmentProject,
  defaultGarmentTitle,
  findPartPreset,
  GARMENT_CATEGORY_LABELS,
  GARMENT_PARTS,
  GARMENT_VARIANT_PRESET_LABELS,
  MAX_GARMENT_SOURCES,
} from '../lib/garment/spec'
import { buildVariantRenderPrompt, generateGarmentVariantPlan } from '../lib/garment/variant'
import type {
  GarmentPart,
  GarmentProject,
  GarmentSettings,
  GarmentSpec,
  GarmentVariant,
  GarmentVariantPreset,
} from '../lib/garment/types'
import { DEFAULT_SHEET_OPTIONS, type GarmentSheetOptions } from '../lib/garment/sheet-layout'
import { makeReverseSourceBlob, makeThumbBlob, uid } from '../lib/image-utils'
import { formatEndpoint, previewText, startOperation } from '../lib/operation-log'
import { normalizeReverseFiles, type RefReject } from '../lib/refs'
import { useExternalStoreSelector } from './selector'
import { mainStorePort } from './store'
import type { MainStorePort } from './ports'

const PERSIST_DEBOUNCE_MS = 500

export type GarmentStep = 1 | 2 | 3 | 4 | 5

export interface GarmentAppState {
  loaded: boolean
  projects: Record<string, GarmentProject>
  projectOrder: string[]
  activeProjectId?: string
  activeStep: GarmentStep
  settings: GarmentSettings
  settingsOpen: boolean
  settingsTesting: boolean
  probe?: GarmentProbeResult
  error?: string
  analyzing: boolean
  planningVariant: boolean
  composing: boolean
  sheetOptions: GarmentSheetOptions
}

const INITIAL_STATE: GarmentAppState = {
  loaded: false,
  projects: {},
  projectOrder: [],
  activeStep: 1,
  settings: { baseUrl: '', apiKey: '', model: '' },
  settingsOpen: false,
  settingsTesting: false,
  error: undefined,
  analyzing: false,
  planningVariant: false,
  composing: false,
  sheetOptions: { ...DEFAULT_SHEET_OPTIONS },
}

class GarmentStore {
  private state: GarmentAppState = INITIAL_STATE
  private listeners = new Set<() => void>()
  private initPromise: Promise<void> | null = null
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  private analyzeAbort: AbortController | null = null
  private variantAbort: AbortController | null = null
  private readonly main: MainStorePort

  constructor(main: MainStorePort = mainStorePort) {
    this.main = main
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  getState = () => this.state

  private set(patch: Partial<GarmentAppState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((cb) => cb())
  }

  private setError(error: string | undefined) {
    this.set({ error })
  }

  clearError() {
    if (this.state.error) this.setError(undefined)
  }

  getActiveProject(): GarmentProject | undefined {
    const id = this.state.activeProjectId
    return id ? this.state.projects[id] : undefined
  }

  private upsert(project: GarmentProject, options: { active?: boolean } = {}) {
    project.updatedAt = Date.now()
    const exists = !!this.state.projects[project.id]
    this.set({
      projects: { ...this.state.projects, [project.id]: project },
      projectOrder: exists ? this.state.projectOrder : [project.id, ...this.state.projectOrder],
      ...(options.active === false ? {} : { activeProjectId: project.id }),
    })
  }

  private patchProject(id: string, patch: Partial<GarmentProject>) {
    const project = this.state.projects[id]
    if (!project) return
    this.upsert({ ...project, ...patch })
    this.persistSoon()
  }

  /* ---------------- 初始化与持久化 ---------------- */

  init() {
    this.initPromise ??= this.doInit()
    return this.initPromise
  }

  private async doInit(): Promise<void> {
    if (this.main.isDemo()) {
      this.set({ loaded: true })
      return
    }
    try {
      const [settings, projects] = await Promise.all([loadGarmentSettings(), listGarmentProjects()])
      const map: Record<string, GarmentProject> = {}
      for (const project of projects) map[project.id] = project
      this.set({
        loaded: true,
        settings,
        projects: map,
        projectOrder: projects.map((project) => project.id),
        activeProjectId: projects[0]?.id,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.set({ loaded: true, error: `读取服装拆解项目失败：${message}` })
      this.main.log('error', `读取服装拆解项目失败：${message}`)
    }
  }

  private persistSoon() {
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => this.persistNow(), PERSIST_DEBOUNCE_MS)
  }

  private persistNow() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    const project = this.getActiveProject()
    if (!project || this.main.isDemo()) return
    void putGarmentProject(project).catch((err) => {
      const message = err instanceof Error ? err.message : String(err)
      this.setError(`服装拆解项目保存失败：${message}`)
      this.main.log('error', `服装拆解项目保存失败：${message}`)
    })
  }

  async flushPersist() {
    this.persistNow()
  }

  /* ---------------- 项目 ---------------- */

  createProject(): GarmentProject {
    const project = createGarmentProject()
    this.upsert(project)
    this.set({ activeStep: 1, error: undefined })
    this.persistNow()
    return project
  }

  setActiveProject(id: string) {
    if (!this.state.projects[id]) return
    this.set({ activeProjectId: id, error: undefined })
    this.persistNow()
  }

  setStep(step: GarmentStep) {
    this.set({ activeStep: step })
  }

  updateTitle(title: string) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, { title: title.trim() || '未命名服装' })
  }

  deleteProject(id: string) {
    const order = this.state.projectOrder.filter((item) => item !== id)
    const projects = { ...this.state.projects }
    delete projects[id]
    this.set({
      projects,
      projectOrder: order,
      activeProjectId: this.state.activeProjectId === id ? order[0] : this.state.activeProjectId,
      activeStep: 1,
    })
    if (!this.main.isDemo()) {
      void deleteGarmentProject(id).catch((err) => {
        const message = err instanceof Error ? err.message : String(err)
        this.setError(`删除项目失败：${message}`)
      })
    }
  }

  /* ---------------- 源图 ---------------- */

  private ensureProject(): GarmentProject {
    return this.getActiveProject() ?? this.createProject()
  }

  async addFiles(files: FileList | File[]): Promise<{ added: number; rejected: RefReject[] }> {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持上传')
      return { added: 0, rejected: [] }
    }
    const project = this.ensureProject()
    const normalized = normalizeReverseFiles(files, project.sources.map((source) => source.blob))
    const rejected = [...normalized.rejected]
    const remaining = Math.max(0, MAX_GARMENT_SOURCES - project.sources.length)
    const accepted = normalized.accepted.slice(0, remaining)
    if (normalized.accepted.length > remaining) {
      rejected.push({ name: '超出数量', reason: `最多 ${MAX_GARMENT_SOURCES} 张` })
    }
    if (accepted.length === 0) {
      return { added: 0, rejected }
    }

    const sources = [...project.sources]
    for (const blob of accepted) {
      const index = sources.length
      const sourceBlob = await makeReverseSourceBlob(blob)
      const thumb = (await makeThumbBlob(sourceBlob)) ?? sourceBlob
      sources.push({
        id: uid('gs_'),
        blob: sourceBlob,
        thumb,
        view: index === 0 ? 'front' : index === 1 ? 'back' : 'detail',
        name: `商品图 ${index + 1}`,
      })
    }
    this.patchProject(project.id, { sources })
    this.persistNow()
    this.main.log('info', `服装拆解已上传 ${accepted.length} 张图片`)
    return { added: accepted.length, rejected }
  }

  removeSource(id: string) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, { sources: project.sources.filter((source) => source.id !== id) })
  }

  setSourceView(id: string, view: GarmentProject['sources'][number]['view']) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, {
      sources: project.sources.map((source) => (source.id === id ? { ...source, view } : source)),
    })
  }

  setParams(patch: Partial<GarmentProject['params']>) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, { params: { ...project.params, ...patch } })
  }

  /* ---------------- 视觉拆解 ---------------- */

  async analyze() {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持视觉拆解')
      return
    }
    const project = this.getActiveProject()
    if (!project) {
      this.setError('请先新建项目并上传图片')
      return
    }
    if (project.sources.length === 0) {
      this.setError('请先上传至少一张服装图片')
      return
    }
    const settings = this.state.settings
    if (!settings.baseUrl.trim() || !settings.model.trim()) {
      this.setError('请先配置服装拆解端点与模型')
      this.set({ settingsOpen: true })
      return
    }

    this.analyzeAbort?.abort()
    const controller = new AbortController()
    this.analyzeAbort = controller
    const trace = startOperation({
      groupId: `${project.id}:analyze`,
      groupTitle: `${project.title} · 服装拆解`,
      workspace: 'garment',
      kind: 'vision.garment',
      title: `拆解 · ${project.sources.length} 张图`,
      model: settings.model,
      modelSource: 'garment-settings',
      endpoint: formatEndpoint(settings.baseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      request: { imageCount: project.sources.length, preview: previewText(project.title) },
      links: { projectId: project.id },
    })

    this.set({ analyzing: true, error: undefined })
    this.patchProject(project.id, { analysisStatus: 'analyzing', analysisError: undefined, analysisWarning: undefined })

    try {
      const result = await analyzeGarment({
        sources: project.sources,
        settings,
        signal: controller.signal,
        trace,
      })
      const parts = withPartPrompts(result.parts, result.spec)
      const current = this.state.projects[project.id] ?? project
      this.patchProject(project.id, {
        spec: result.spec,
        parts,
        analysisStatus: 'ready',
        analysisWarning: result.warnings.length > 0 ? result.warnings.join('；') : undefined,
        title: current.title === '未命名服装' ? defaultGarmentTitle(result.spec) : current.title,
      })
      trace.finish()
      this.set({ analyzing: false, activeStep: 2 })
      this.main.log(
        'success',
        `服装拆解完成：${GARMENT_CATEGORY_LABELS[result.spec.category]}，${parts.length} 个部件，${result.spec.unknowns.length} 项待确认`,
      )
    } catch (err) {
      const message = controller.signal.aborted ? '已取消拆解' : err instanceof Error ? err.message : String(err)
      if (controller.signal.aborted) trace.cancel(message)
      else trace.fail(err)
      this.patchProject(project.id, { analysisStatus: 'failed', analysisError: message })
      this.set({ analyzing: false, error: message })
      this.main.log('error', `服装拆解失败：${message}`)
    } finally {
      if (this.analyzeAbort === controller) this.analyzeAbort = null
    }
  }

  cancelAnalysis() {
    this.analyzeAbort?.abort()
  }

  updateSpec(patch: Partial<GarmentSpec>) {
    const project = this.getActiveProject()
    if (!project?.spec) return
    this.patchProject(project.id, { spec: { ...project.spec, ...patch } })
  }

  /** spec 改完后手动重建部件 Prompt；会覆盖手改内容 */
  rebuildPrompts() {
    const project = this.getActiveProject()
    if (!project?.spec) return
    this.patchProject(project.id, { parts: rebuildPartPrompts(project.parts, project.spec) })
  }

  updatePart(id: string, patch: Partial<GarmentPart>) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, {
      parts: project.parts.map((part) => (part.id === id ? { ...part, ...patch } : part)),
    })
  }

  togglePart(id: string) {
    const project = this.getActiveProject()
    const part = project?.parts.find((item) => item.id === id)
    if (!part) return
    this.updatePart(id, { enabled: !part.enabled })
  }

  addPart(name: string) {
    const project = this.getActiveProject()
    const trimmed = name.trim()
    if (!project || !trimmed) return
    const preset = project.spec ? findPartPreset(project.spec.category, trimmed) : undefined
    const part: GarmentPart = {
      id: uid('gp_'),
      name: trimmed,
      nameEn: preset?.nameEn ?? 'component',
      role: preset?.role ?? '',
      evidence: 'assumed',
      enabled: true,
      prompt: '',
      status: 'idle',
      imageIds: [],
    }
    this.patchProject(project.id, { parts: [...project.parts, part] })
  }

  removePart(id: string) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, { parts: project.parts.filter((part) => part.id !== id) })
  }

  /* ---------------- 部件出图 ---------------- */

  private submitPart(project: GarmentProject, part: GarmentPart): string | null {
    const spec = project.spec
    if (!spec) return null
    const prompt = part.prompt.trim() || buildPartPrompt(part, spec)
    const refs = pickPartRefs(project.sources).map((source) => source.blob)
    if (refs.length === 0) {
      this.setError('没有可用的参考图')
      return null
    }
    const result = this.main.submitTask(prompt, project.params, 1, refs, {
      origin: 'garment',
      garmentProjectId: project.id,
      garmentPartId: part.id,
    })
    if (!result.ok || !result.taskId) {
      this.setError(result.error ?? '提交部件任务失败')
      return null
    }
    this.updatePart(part.id, {
      prompt,
      status: 'generating',
      taskId: result.taskId,
      imageIds: this.main.getTask(result.taskId)?.imageIds ?? [],
      error: undefined,
    })
    return result.taskId
  }

  generatePart(id: string): boolean {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持生成')
      return false
    }
    const project = this.getActiveProject()
    const part = project?.parts.find((item) => item.id === id)
    if (!project || !part) return false
    if (!project.spec) {
      this.setError('请先完成拆解')
      return false
    }
    const taskId = this.submitPart(project, part)
    if (!taskId) return false
    this.persistSoon()
    this.main.log('info', `已提交部件图：${part.name}`)
    return true
  }

  generateAllParts(): number {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持生成')
      return 0
    }
    const project = this.getActiveProject()
    if (!project?.spec) {
      this.setError('请先完成拆解')
      return 0
    }
    let submitted = 0
    for (const part of project.parts) {
      if (!part.enabled) continue
      if (part.taskId && part.imageIds.length > 0) continue
      if (this.submitPart(project, part)) submitted += 1
    }
    this.persistNow()
    if (submitted === 0) this.setError('没有待生成的部件')
    else this.main.log('success', `已提交 ${submitted} 个部件图任务`)
    return submitted
  }

  retryPart(id: string) {
    this.updatePart(id, { error: undefined, status: 'idle' })
    return this.generatePart(id)
  }

  /* ---------------- 拆解图 ---------------- */

  setSheetOptions(patch: Partial<GarmentSheetOptions>) {
    this.set({ sheetOptions: { ...this.state.sheetOptions, ...patch } })
  }

  async composeSheet(): Promise<Blob | undefined> {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持导出拆解图')
      return undefined
    }
    const project = this.getActiveProject()
    if (!project?.spec) {
      this.setError('请先完成拆解')
      return undefined
    }
    this.set({ composing: true, error: undefined })
    try {
      const parts = []
      for (const part of project.parts) {
        if (!part.enabled) continue
        const imageId = part.imageIds[0]
        const image = imageId ? await this.main.getFullImage(imageId) : undefined
        parts.push({ name: part.name, evidence: part.evidence, blob: image?.blob })
      }
      const cover = project.sources.find((source) => source.view === 'front') ?? project.sources[0]
      const blob = await renderGarmentSheet({
        title: project.title,
        subtitle: `${GARMENT_CATEGORY_LABELS[project.spec.category]} · ${project.spec.silhouette || '廓形待确认'} · ${project.spec.colors[0]?.name || '配色待确认'}`,
        spec: project.spec,
        cover: cover?.blob,
        parts,
        options: this.state.sheetOptions,
        createdAt: Date.now(),
      })
      this.patchProject(project.id, {
        sheet: { blob, width: SHEET_SIZE.width, height: SHEET_SIZE.height, createdAt: Date.now() },
      })
      this.persistNow()
      this.main.log('success', '拆解图已生成')
      return blob
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.setError(`生成拆解图失败：${message}`)
      this.main.log('error', `生成拆解图失败：${message}`)
      return undefined
    } finally {
      this.set({ composing: false })
    }
  }

  /* ---------------- 改款 ---------------- */

  async planVariant(preset: GarmentVariantPreset, requirement: string) {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持改款')
      return
    }
    const project = this.getActiveProject()
    if (!project?.spec) {
      this.setError('请先完成拆解')
      return
    }
    const settings = this.state.settings
    if (!settings.baseUrl.trim() || !settings.model.trim()) {
      this.setError('请先配置服装拆解端点与模型')
      this.set({ settingsOpen: true })
      return
    }

    this.variantAbort?.abort()
    const controller = new AbortController()
    this.variantAbort = controller
    const trace = startOperation({
      groupId: `${project.id}:variant`,
      groupTitle: `${project.title} · 改款方案`,
      workspace: 'garment',
      kind: 'text.garment',
      title: `${GARMENT_VARIANT_PRESET_LABELS[preset]}方案`,
      model: settings.model,
      modelSource: 'garment-settings',
      endpoint: formatEndpoint(settings.baseUrl, '/chat/completions'),
      transport: 'chat',
      streaming: false,
      request: { preview: previewText(requirement || preset) },
      links: { projectId: project.id },
    })

    this.set({ planningVariant: true, error: undefined })
    try {
      const plan = await generateGarmentVariantPlan({
        settings,
        spec: project.spec,
        preset,
        requirement,
        signal: controller.signal,
        trace,
      })
      const variant: GarmentVariant = {
        id: uid('gv_'),
        name: plan.name,
        preset,
        changes: plan.changes,
        prompt: buildVariantRenderPrompt(plan),
        status: 'idle',
        imageIds: [],
      }
      this.patchProject(project.id, { variants: [...project.variants, variant] })
      trace.finish()
      this.set({ planningVariant: false, activeStep: 5 })
      this.main.log('success', `改款方案已生成：${plan.name}（${plan.changes.length} 项改动）`)
    } catch (err) {
      const message = controller.signal.aborted ? '已取消改款方案' : err instanceof Error ? err.message : String(err)
      if (controller.signal.aborted) trace.cancel(message)
      else trace.fail(err)
      this.set({ planningVariant: false, error: message })
      this.main.log('error', `改款方案生成失败：${message}`)
    } finally {
      if (this.variantAbort === controller) this.variantAbort = null
    }
  }

  cancelVariant() {
    this.variantAbort?.abort()
  }

  updateVariant(id: string, patch: Partial<GarmentVariant>) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, {
      variants: project.variants.map((variant) => (variant.id === id ? { ...variant, ...patch } : variant)),
    })
  }

  removeVariant(id: string) {
    const project = this.getActiveProject()
    if (!project) return
    this.patchProject(project.id, { variants: project.variants.filter((variant) => variant.id !== id) })
  }

  async renderVariant(id: string): Promise<boolean> {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持生成')
      return false
    }
    const project = this.getActiveProject()
    const variant = project?.variants.find((item) => item.id === id)
    if (!project || !variant) return false
    if (variant.changes.length === 0) {
      this.setError('改款方案没有任何改动，不能生成')
      return false
    }
    if (project.sources.length === 0) {
      this.setError('没有可用的参考图')
      return false
    }

    const refs = pickPartRefs(project.sources, 2).map((source) => source.blob)
    const doneParts = project.parts.filter((part) => part.imageIds.length > 0).slice(0, 2)
    for (const part of doneParts) {
      if (refs.length >= 4) break
      const image = await this.main.getFullImage(part.imageIds[0])
      if (image?.blob) refs.push(image.blob)
    }

    const prompt = buildVariantRenderPrompt({ prompt: variant.prompt })
    const result = this.main.submitTask(prompt, project.params, 1, refs, {
      origin: 'garment',
      garmentProjectId: project.id,
      garmentVariantId: variant.id,
    })
    if (!result.ok || !result.taskId) {
      this.setError(result.error ?? '提交改款任务失败')
      return false
    }
    this.updateVariant(id, {
      prompt,
      status: 'generating',
      taskId: result.taskId,
      imageIds: this.main.getTask(result.taskId)?.imageIds ?? [],
      error: undefined,
    })
    this.persistSoon()
    this.main.log('info', `已提交改款图：${variant.name}`)
    return true
  }

  /* ---------------- 设置 ---------------- */

  openSettings() {
    this.set({ settingsOpen: true })
  }

  closeSettings() {
    this.set({ settingsOpen: false, settingsTesting: false, probe: undefined })
  }

  async testSettings(next: GarmentSettings) {
    this.set({ settingsTesting: true, probe: undefined })
    const probe = await probeGarmentEndpoint({
      baseUrl: next.baseUrl.trim(),
      apiKey: next.apiKey.trim(),
      model: next.model.trim(),
    })
    this.set({ settingsTesting: false, probe })
  }

  async saveSettings(next: GarmentSettings) {
    const settings = {
      baseUrl: next.baseUrl.trim(),
      apiKey: next.apiKey.trim(),
      model: next.model.trim(),
    }
    try {
      if (!this.main.isDemo()) await saveGarmentSettings(settings)
      this.set({ settings, settingsOpen: false, probe: undefined })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.setError(`保存设置失败：${message}`)
    }
  }

  /** 供面板列出当前品类的预设部件 */
  partPresets() {
    const category = this.getActiveProject()?.spec?.category
    return category ? GARMENT_PARTS[category] : []
  }
}

export const garmentStore = new GarmentStore()

export function useGarmentStore(): GarmentAppState {
  return useSyncExternalStore(garmentStore.subscribe, garmentStore.getState)
}

export function useGarmentStoreSelector<Selected>(
  selector: (state: GarmentAppState) => Selected,
  equality?: (previous: Selected, next: Selected) => boolean,
): Selected {
  return useExternalStoreSelector(garmentStore, selector, equality)
}
