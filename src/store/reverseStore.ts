/**
 * 反推重绘 Store：单项目自动保存原图/Prompt/任务映射。
 * 视觉反推走独立小弟队列；重绘复用主 store 的生成队列与历史。
 */
import { useSyncExternalStore } from 'react'
import {
  deleteReverseProject,
  loadReverseProject,
  loadVisionSettings,
  saveReverseProject,
  saveVisionSettings,
} from '../lib/db'
import { makeReverseSourceBlob, makeThumbBlob, uid } from '../lib/image-utils'
import { normalizeReverseFiles } from '../lib/refs'
import { reversePromptFromImage } from '../lib/vision'
import type {
  GenParams,
  ReverseAnalysis,
  ReverseItem,
  ReverseProject,
  VisionSettings,
} from '../lib/types'
import { DEFAULT_PARAMS, DEFAULT_VISION_SETTINGS } from '../lib/types'
import { store as mainStore } from './store'

export interface ReverseAppState {
  loaded: boolean
  settings: VisionSettings
  project: ReverseProject | null
  settingsOpen: boolean
  reversingCount: number
  error?: string
}

const VISION_CONCURRENCY = 2
const PERSIST_DEBOUNCE_MS = 500

function isBlob(value: unknown): value is Blob {
  return value instanceof Blob
}

function sanitizeParams(raw: unknown): GenParams {
  const p = (raw ?? {}) as Partial<GenParams>
  return {
    size: typeof p.size === 'string' ? p.size : DEFAULT_PARAMS.size,
    quality: typeof p.quality === 'string' ? p.quality : DEFAULT_PARAMS.quality,
    background: typeof p.background === 'string' ? p.background : DEFAULT_PARAMS.background,
    output_format: typeof p.output_format === 'string' ? p.output_format : DEFAULT_PARAMS.output_format,
  }
}

function sanitizeAnalysis(raw: unknown): ReverseAnalysis | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const pick = (key: string) => (typeof obj[key] === 'string' ? (obj[key] as string) : '')
  const analysis = {
    subject: pick('subject'),
    style: pick('style'),
    composition: pick('composition'),
    lighting: pick('lighting'),
    color: pick('color'),
    text: pick('text'),
    negative: pick('negative'),
  }
  return Object.values(analysis).some(Boolean) ? analysis : undefined
}

function sanitizeProject(raw: ReverseProject | undefined): ReverseProject | null {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.items)) return null
  const items: ReverseItem[] = []
  for (const item of raw.items) {
    if (!item || !isBlob(item.sourceBlob)) continue
    const interrupted = item.status === 'reversing'
    const status: ReverseItem['status'] = interrupted ? 'failed' : item.status
    items.push({
      id: typeof item.id === 'string' ? item.id : uid('ri_'),
      position: items.length,
      sourceBlob: item.sourceBlob,
      sourceThumb: isBlob(item.sourceThumb) ? item.sourceThumb : item.sourceBlob,
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      analysis: sanitizeAnalysis(item.analysis),
      status: ['uploaded', 'ready', 'failed'].includes(status) ? status : 'uploaded',
      error: interrupted ? '上次反推被中断，可重试' : typeof item.error === 'string' ? item.error : undefined,
      warning: typeof item.warning === 'string' ? item.warning : undefined,
      taskId: typeof item.taskId === 'string' ? item.taskId : undefined,
      resultImageIds: Array.isArray(item.resultImageIds)
        ? item.resultImageIds.filter((id): id is string => typeof id === 'string')
        : undefined,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    })
  }
  return {
    version: 1,
    id: typeof raw.id === 'string' ? raw.id : uid('rp_'),
    name: typeof raw.name === 'string' ? raw.name : '反推项目',
    items,
    params: sanitizeParams(raw.params),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  }
}

class ReverseStore {
  private state: ReverseAppState = {
    loaded: false,
    settings: { ...DEFAULT_VISION_SETTINGS },
    project: null,
    settingsOpen: false,
    reversingCount: 0,
  }

  private listeners = new Set<() => void>()
  private initPromise: Promise<void> | null = null
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  private visionAborts = new Map<string, AbortController>()
  private visionQueue: string[] = []
  private visionQueued = new Set<string>()
  private visionRunning = 0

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

  private ensureProject(): ReverseProject {
    if (this.state.project) return this.state.project
    const now = Date.now()
    const project: ReverseProject = {
      version: 1,
      id: uid('rp_'),
      name: '反推项目',
      items: [],
      params: { ...mainStore.getState().settings.defaultParams },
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
    if (mainStore.getState().demo) {
      this.set({ loaded: true, settings: { ...DEFAULT_VISION_SETTINGS }, project: null })
      return
    }
    try {
      const [settings, raw] = await Promise.all([loadVisionSettings(), loadReverseProject()])
      const project = sanitizeProject(raw)
      this.set({ loaded: true, settings, project })
      if (raw && !project) mainStore.log('warn', '反推项目记录损坏，已忽略')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ loaded: true })
      mainStore.log('error', `反推项目加载失败：${msg}`)
    }
  }

  /* ---------------- 项目与上传 ---------------- */

  async addFiles(files: FileList | File[]) {
    if (mainStore.getState().demo) {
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
    this.setProject({ ...project, items: [...project.items, ...added] })
    this.persistNow()
    this.setError(undefined)
    mainStore.log('success', `反推项目添加了 ${added.length} 张图片`)
    if (rejected.length > 0) {
      mainStore.log('warn', `有 ${rejected.length} 张图片未添加：${rejected[0].reason}`)
    }
  }

  removeItem(id: string) {
    const project = this.state.project
    if (!project) return
    this.visionAborts.get(id)?.abort()
    this.visionAborts.delete(id)
    const items = project.items
      .filter((item) => item.id !== id)
      .map((item, position) => ({ ...item, position }))
    this.setProject({ ...project, items })
    this.persistNow()
  }

  clearProject() {
    for (const controller of this.visionAborts.values()) controller.abort()
    this.visionAborts.clear()
    this.visionQueue = []
    this.visionQueued.clear()
    this.set({ project: null, error: undefined, reversingCount: 0 })
    if (this.persistTimer) clearTimeout(this.persistTimer)
    void deleteReverseProject().catch((err) => {
      mainStore.log('warn', `清空反推项目失败：${err instanceof Error ? err.message : String(err)}`)
    })
    mainStore.log('info', '反推项目已清空（历史任务保留）')
  }

  updatePrompt(id: string, prompt: string) {
    this.patchItem(id, { prompt, warning: undefined })
    this.persistSoon()
  }

  updateParams(params: GenParams) {
    const project = this.state.project
    if (!project) return
    this.setProject({ ...project, params })
    this.persistSoon()
  }

  /* ---------------- 视觉设置 ---------------- */

  openSettings() {
    if (mainStore.getState().demo) {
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
    mainStore.log('info', `反推设置已保存（视觉模型=${settings.visionModel || '未填写'}）`)
  }

  /* ---------------- 反推 ---------------- */

  private async runVision(id: string): Promise<void> {
    const project = this.state.project
    const item = project?.items.find((x) => x.id === id)
    if (!item) return
    const { settings } = this.state
    if (!settings.visionModel.trim()) {
      this.setError('还没有配置反推模型')
      this.openSettings()
      return
    }

    const controller = new AbortController()
    this.visionAborts.set(id, controller)
    this.patchItem(id, { status: 'reversing', error: undefined, warning: undefined })
    this.set({ reversingCount: this.visionAborts.size })
    try {
      const result = await reversePromptFromImage(item.sourceBlob, settings, { signal: controller.signal })
      this.patchItem(id, {
        status: 'ready',
        prompt: result.prompt,
        analysis: result.analysis,
        warning: result.warning,
        error: undefined,
      })
      if (result.warning) mainStore.log('warn', `反推完成但有提示：${result.warning}`)
      else mainStore.log('success', '反推提示词完成')
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
      const msg = aborted ? '反推已取消' : err instanceof Error ? err.message : String(err)
      this.patchItem(id, { status: 'failed', error: msg })
      mainStore.log(aborted ? 'warn' : 'error', `反推失败：${msg}`)
    } finally {
      this.visionAborts.delete(id)
      this.set({ reversingCount: this.visionAborts.size })
      this.persistSoon()
    }
  }

  async reverseItem(id: string) {
    if (mainStore.getState().demo) {
      this.setError('演示模式不支持反推')
      return
    }
    await this.init()
    await this.runVision(id)
  }

  async reverseAll() {
    if (mainStore.getState().demo) {
      this.setError('演示模式不支持反推')
      return
    }
    await this.init()
    if (!this.state.settings.visionModel.trim()) {
      this.setError('还没有配置反推模型')
      this.openSettings()
      return
    }
    const project = this.state.project
    if (!project) return
    const ids = project.items
      .filter((item) => item.status !== 'ready' && item.status !== 'reversing')
      .map((item) => item.id)
    if (ids.length === 0) {
      this.setError('没有待反推的图片')
      return
    }
    this.setError(undefined)
    this.visionQueue.push(...ids.filter((id) => !this.visionQueued.has(id)))
    for (const id of ids) this.visionQueued.add(id)
    this.pumpVision()
  }

  private pumpVision() {
    while (this.visionRunning < VISION_CONCURRENCY && this.visionQueue.length > 0) {
      const id = this.visionQueue.shift()!
      this.visionRunning++
      void this.runVision(id).finally(() => {
        this.visionRunning--
        this.visionQueued.delete(id)
        this.pumpVision()
      })
    }
  }

  cancelReverse() {
    for (const controller of this.visionAborts.values()) controller.abort()
    this.visionQueue = []
    this.visionQueued.clear()
    this.setError('已取消反推')
  }

  /* ---------------- 重绘 ---------------- */

  generateItem(id: string) {
    if (mainStore.getState().demo) {
      this.setError('演示模式不支持重绘')
      return false
    }
    const project = this.state.project
    const item = project?.items.find((x) => x.id === id)
    if (!project || !item) return false
    const prompt = item.prompt.trim()
    if (!prompt) {
      this.setError('Prompt 为空，不能重绘')
      return false
    }
    const result = mainStore.submitTask(prompt, project.params, 1, [item.sourceBlob], {
      origin: 'reverse',
      reverseItemId: item.id,
    })
    if (!result.ok || !result.taskId) {
      this.setError(result.error ?? '提交重绘任务失败')
      return false
    }
    const task = mainStore.getState().tasks[result.taskId]
    this.patchItem(id, {
      taskId: result.taskId,
      resultImageIds: task?.imageIds ?? [],
      error: undefined,
    })
    this.persistSoon()
    mainStore.log('info', '反推项目已提交重绘（原图参考）')
    return true
  }

  generateAll(): number {
    if (mainStore.getState().demo) {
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
    if (submitted > 0) mainStore.log('success', `已提交 ${submitted} 个反推重绘任务`)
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
      mainStore.log('error', `反推项目保存失败：${msg}`)
    })
  }
}

export const reverseStore = new ReverseStore()

export function useReverseStore(): ReverseAppState {
  return useSyncExternalStore(reverseStore.subscribe, reverseStore.getState)
}
