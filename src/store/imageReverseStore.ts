/**
 * 独立「图片反推」Store：
 * 上传一张或多张图片，逐张反推 Prompt；结果存本机草稿，不进入组图项目。
 */
import { useSyncExternalStore } from 'react'
import { useExternalStoreSelector } from './selector'
import {
  deleteImageReverseDraft,
  loadImageReverseDraft,
  loadVisionSettings,
  saveImageReverseDraft,
} from '../lib/db/reverse'
import { loadIllustrationSettings } from '../lib/db/illustration'
import { makeReverseSourceBlob, makeThumbBlob, uid } from '../lib/image-utils'
import { formatEndpoint, previewText, startOperation } from '../lib/operation-log'
import { MAX_IMAGE_REVERSE_ITEMS, sanitizeImageReverseDraft } from '../lib/image-reverse-draft'
import { normalizeReverseFiles } from '../lib/refs'
import { getReverseVisionCandidates, runWithVisionFallback } from '../lib/reverse-vision'
import { reversePromptFromImage } from '../lib/vision'
import type { ImageReverseItem } from '../lib/types'
import { mainStorePort } from './store'
import type { MainStorePort } from './ports'

export interface ImageReverseAppState {
  loaded: boolean
  items: ImageReverseItem[]
  /** 没有模型、上传失败等全局错误；单张错误在 item 上 */
  error?: string
}

const PERSIST_DEBOUNCE_MS = 500

class ImageReverseStore {
  private state: ImageReverseAppState = {
    loaded: false,
    items: [],
  }

  private listeners = new Set<() => void>()
  private initPromise: Promise<void> | null = null
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  private aborts = new Map<string, AbortController>()
  private readonly main: MainStorePort

  constructor(main: MainStorePort = mainStorePort) {
    this.main = main
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  getState = () => this.state

  private set(patch: Partial<ImageReverseAppState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((cb) => cb())
  }

  private setError(error: string | undefined) {
    this.set({ error })
  }

  clearError() {
    if (this.state.error) this.setError(undefined)
  }

  init() {
    this.initPromise ??= this.doInit()
    return this.initPromise
  }

  private async doInit() {
    if (this.main.isDemo()) {
      this.set({ loaded: true, items: [] })
      return
    }
    try {
      const raw = await loadImageReverseDraft()
      const draft = sanitizeImageReverseDraft(raw)
      this.set({ loaded: true, items: draft?.items ?? [] })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.set({ loaded: true })
      this.main.log('error', `图片反推草稿加载失败：${msg}`)
    }
  }

  /* ---------------- 上传 ---------------- */

  async addFiles(files: FileList | File[]) {
    // 先复制 File 引用：调用方可能在 change 事件里立刻清空 input.value，FileList 会变成空
    const list = Array.from(files as ArrayLike<File>)
    if (list.length === 0) return
    if (this.main.isDemo()) {
      this.setError('演示模式不支持图片反推上传')
      return
    }
    await this.init()
    const remaining = MAX_IMAGE_REVERSE_ITEMS - this.state.items.length
    if (remaining <= 0) {
      this.setError(`最多保留 ${MAX_IMAGE_REVERSE_ITEMS} 张图片，请先删除不用的图片`)
      return
    }

    const existing = this.state.items.map((item) => item.sourceBlob)
    const { accepted, rejected } = normalizeReverseFiles(list, existing)
    const tooMany = Math.max(0, accepted.length - remaining)
    const usable = accepted.slice(0, remaining)
    if (usable.length === 0) {
      this.setError(rejected[0]?.reason ?? (tooMany > 0 ? `最多保留 ${MAX_IMAGE_REVERSE_ITEMS} 张图片` : '没有可添加的图片'))
      return
    }

    const added: ImageReverseItem[] = []
    for (const file of usable) {
      const sourceBlob = await makeReverseSourceBlob(file)
      const sourceThumb = (await makeThumbBlob(sourceBlob)) ?? sourceBlob
      const now = Date.now()
      added.push({
        id: uid('ir_'),
        sourceBlob,
        sourceThumb,
        prompt: '',
        status: 'uploaded',
        createdAt: now,
        updatedAt: now,
      })
    }
    this.set({ items: [...this.state.items, ...added], error: undefined })
    this.persistNow()
    this.main.log('success', `图片反推添加了 ${added.length} 张图片`)
    if (rejected.length > 0 || tooMany > 0) {
      this.setError(
        rejected[0]?.reason ??
          `最多保留 ${MAX_IMAGE_REVERSE_ITEMS} 张图片，已忽略 ${tooMany} 张`,
      )
    }
  }

  /* ---------------- 反推 ---------------- */

  /** 返回 false 表示没有启动（无模型/无图片/演示模式）；接口失败仍返回 true */
  async reverseItem(id: string): Promise<boolean> {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持图片反推')
      return false
    }
    await this.init()
    const item = this.state.items.find((x) => x.id === id)
    if (!item || item.status === 'reversing') return false

    let text = { textBaseUrl: '', textApiKey: '', textModel: '' }
    try {
      text = await loadIllustrationSettings()
    } catch {
      // 文本设置读取失败时只用视觉端点
    }
    const vision = await loadVisionSettings()
    const candidates = getReverseVisionCandidates(vision, text)
    if (candidates.length === 0) {
      this.setError('还没有配置反推模型：请在「漫画」设置里配置文本模型，或在「反推设置」里配置视觉模型')
      return false
    }

    const first = candidates[0]
    const index = this.state.items.findIndex((entry) => entry.id === id) + 1
    const trace = startOperation({
      groupId: `image-reverse:${item.id}`,
      groupTitle: `图片反推 · 图片 #${index}`,
      workspace: 'image-reverse',
      kind: 'vision.single',
      title: `反推 · 图片 #${index}`,
      model: first?.settings.visionModel,
      modelSource: first?.source === 'vision' ? 'vision-settings' : 'fallback-text',
      endpoint: first ? formatEndpoint(first.settings.visionBaseUrl, '/chat/completions') : undefined,
      transport: 'chat',
      streaming: false,
      request: { imageCount: 1 },
      links: { itemId: item.id },
    })
    const controller = new AbortController()
    this.aborts.set(id, controller)
    this.setError(undefined)
    this.patchItem(id, { status: 'reversing', error: undefined, warning: undefined })
    this.persistSoon()
    try {
      const result = await runWithVisionFallback(
        candidates,
        (candidate) =>
          reversePromptFromImage(item.sourceBlob, candidate.settings, { signal: controller.signal, trace }),
        (message) => {
          trace.event('warn', 'fallback', message)
          this.main.log('warn', message)
        },
      )
      trace.finish({ preview: previewText(result.prompt), contentChars: result.prompt.length })
      this.patchItem(id, {
        status: 'ready',
        prompt: result.prompt,
        analysis: result.analysis,
        warning: result.warning,
        error: undefined,
      })
      if (result.warning) this.main.log('warn', `图片反推完成但有提示：${result.warning}`)
      else this.main.log('success', '图片反推提示词完成')
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError'
      if (aborted) trace.cancel('用户取消反推')
      else trace.fail(err)
      const msg = aborted ? '反推已取消' : err instanceof Error ? err.message : String(err)
      this.patchItem(id, { status: 'failed', error: msg })
      this.main.log(aborted ? 'warn' : 'error', `图片反推失败：${msg}`)
    } finally {
      this.aborts.delete(id)
      this.persistNow()
    }
    return true
  }

  async reverseAll() {
    if (this.main.isDemo()) {
      this.setError('演示模式不支持图片反推')
      return
    }
    await this.init()
    const ids = this.state.items
      .filter((item) => item.status !== 'ready' && item.status !== 'reversing')
      .map((item) => item.id)
    if (ids.length === 0) {
      this.setError('没有待反推的图片')
      return
    }
    this.setError(undefined)
    for (const id of ids) {
      const started = await this.reverseItem(id)
      if (!started) break
    }
  }

  cancelReverse() {
    for (const controller of this.aborts.values()) controller.abort()
    this.aborts.clear()
    this.setError(undefined)
    this.main.log('warn', '已取消图片反推')
  }

  updatePrompt(id: string, prompt: string) {
    this.patchItem(id, { prompt })
    this.persistSoon()
  }

  removeItem(id: string) {
    this.aborts.get(id)?.abort()
    this.aborts.delete(id)
    const items = this.state.items.filter((item) => item.id !== id)
    this.set({ items })
    if (items.length === 0) {
      this.deleteDraft()
    } else {
      this.persistNow()
    }
  }

  clear() {
    for (const controller of this.aborts.values()) controller.abort()
    this.aborts.clear()
    this.set({ items: [], error: undefined })
    this.deleteDraft()
    this.main.log('info', '图片反推已清空（历史与生图任务保留）')
  }

  private patchItem(id: string, patch: Partial<ImageReverseItem>) {
    const items = this.state.items.map((item) =>
      item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
    )
    this.set({ items })
  }

  /* ---------------- 草稿持久化 ---------------- */

  private persistSoon() {
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => this.persistNow(), PERSIST_DEBOUNCE_MS)
  }

  private persistNow() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    const items = this.state.items
    if (items.length === 0) return
    void saveImageReverseDraft({ version: 1, items, updatedAt: Date.now() }).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err)
      this.setError(`图片反推草稿保存失败：${msg}`)
      this.main.log('error', `图片反推草稿保存失败：${msg}`)
    })
  }

  private deleteDraft() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    void deleteImageReverseDraft().catch((err) => {
      const msg = err instanceof Error ? err.message : String(err)
      this.main.log('warn', `图片反推草稿清理失败：${msg}`)
    })
  }
}

export const imageReverseStore = new ImageReverseStore()

export function useImageReverseStore(): ImageReverseAppState {
  return useSyncExternalStore(imageReverseStore.subscribe, imageReverseStore.getState)
}

export function useImageReverseStoreSelector<Selected>(
  selector: (state: ImageReverseAppState) => Selected,
  equality?: (previous: Selected, next: Selected) => boolean,
): Selected {
  return useExternalStoreSelector(imageReverseStore, selector, equality)
}
