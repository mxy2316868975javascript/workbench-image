/** 双格图文工作流状态：解析链接 → 两格文案/分镜 → 选形象 → 生成单格 → 固定模板合成 → QA → 导出交付包。 */

import { create } from 'zustand'
import { seedBuiltinCharacters } from '@/features/characters/seed'
import { buildCharacterPrompt, type CharacterCard, getCharacterImage, listCharacters } from '@/lib/characters'
import { deleteLinkImagesByIndexes, deleteLinkImagesByKinds } from '@/lib/db/linkImages'
import {
  deleteRedrawHistoryRecord,
  getRedrawHistoryRecord,
  listRedrawHistory,
  saveRedrawHistoryRecord,
  updateRedrawHistoryExport,
} from '@/lib/db/redrawRepo'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { prepareImageFile } from '@/lib/image-file'
import { cancelLinkJob, checkLinkHealth, createLinkJob, fetchLinkImage, pollLinkJob } from '@/lib/link/api'
import { type LinkHealth, platformLabel } from '@/lib/link/types'
import { parseLinkInput } from '@/lib/link/url'
import {
  adaptLimbLimitedText,
  buildPanelBriefs,
  fallbackBriefs,
  isLimbLimitedCharacter,
  type PanelBrief,
} from '@/lib/redraw/briefs'
import { type ComposeQa, type CoverQa, composeRedrawCover, composeRedrawImage } from '@/lib/redraw/compose'
import {
  characterPromptOf,
  createDefaultDraft,
  ensurePublishPlan,
  normalizeDraft,
  panelSnapshotKey,
  promptForCover,
  promptForPanel,
  type RedrawCopyItem,
  type RedrawDraft,
  type RedrawManualQa,
  type RedrawPanelName,
} from '@/lib/redraw/draft'
import { generateRedrawCharacterRef, generateRedrawCover, generateRedrawImage } from '@/lib/redraw/generate'
import { buildLinkRawText, extractGoldenCopy, GOLDEN_TEXT_MAX } from '@/lib/redraw/golden'
import {
  buildHistorySummary,
  createHistoryIdentity,
  type RedrawHistoryAction,
  type RedrawHistoryExport,
  type RedrawHistoryRecord,
  type RedrawHistorySummary,
} from '@/lib/redraw/history'
import { parseTwoPanelCopy, parseTwoPanelCopyBatch } from '@/lib/redraw/ocr'
import { buildRedrawPackageZip, composeHistoryAssets } from '@/lib/redraw/package'
import { buildCharacterPromptText, buildCharacterReferencePrompt, DEFAULT_STYLE_PROMPT } from '@/lib/redraw/prompt'
import {
  buildPublishPlan,
  type CoverPlan,
  fallbackCoverPlan,
  fallbackPublishPlan,
  optimizePlatformTags,
  type PlatformCopy,
  PUBLISH_PLATFORMS,
  type PublishPlan,
  type PublishPlatformId,
  platformSpec,
} from '@/lib/redraw/publish'
import { briefsSignature, copySignature, panelBriefSignature } from '@/lib/redraw/snapshots'
import {
  clearRedrawDraft,
  clearRedrawImages,
  fetchAssetDataUrl,
  loadRedrawDraft,
  loadRedrawImages,
  type RestoredRedrawImages,
  saveCharacterRefs,
  saveComposedImage,
  saveCoverComposed,
  saveCoverPanel,
  savePanelImage,
  saveRedrawDraft,
  saveSourceImages,
} from '@/lib/redraw/storage'
import { applySeriesTagToCopy, deriveSeriesTags, normalizeTag, type SeriesTags, syncTagItems } from '@/lib/redraw/tags'
import {
  type CharacterMode,
  missingPanels,
  panelIndexFor,
  REDRAW_ASSETS,
  REDRAW_GENERATION,
} from '@/lib/redraw/template'
import { downloadBlob } from '@/lib/zip'
import { useAppStore } from '@/store/appStore'

export type RedrawPanelStatus = 'idle' | 'generating' | 'done' | 'error'

export interface RedrawPanelMeta {
  status: RedrawPanelStatus
  error?: string
  elapsedMs?: number
  attempts: number
}

export interface RedrawCoverState {
  status: RedrawPanelStatus
  panel?: string
  composed?: string
  qa?: CoverQa
  prompt?: string
  error?: string
  attempts: number
}

interface PanelTask {
  imageIndex: number
  panel: RedrawPanelName
}

interface RedrawWorkflowState {
  booted: boolean
  draft: RedrawDraft
  sourceImages: Record<number, string>
  characterRefs: string[]
  panels: Record<number, string>
  panelMeta: Record<number, RedrawPanelMeta>
  panelPrompts: Record<number, string>
  composed: Record<number, string>
  composedQa: Record<number, ComposeQa>
  cover: RedrawCoverState
  characters: CharacterCard[]
  health: LinkHealth | null
  parsing: boolean
  parseMessage: string
  ocrBusy: boolean
  briefBusy: boolean
  publishBusy: boolean
  tagBusy: boolean
  characterLoading: boolean
  generating: boolean
  generatingDone: number
  generatingTotal: number
  composing: boolean
  exporting: boolean
  statusMessage: string
  error: string | null
  history: RedrawHistorySummary[]
  historyOpen: boolean
  historyBusyId: string | null

  boot: () => Promise<void>
  parseLink: (input: string) => Promise<void>
  parseText: (input: { text: string; title?: string }) => Promise<void>
  parseLinkText: (input: string) => Promise<void>
  stopParse: () => void
  setUrlInput: (value: string) => void
  createWorkflow: () => Promise<void>
  updateCopy: (index: number, patch: Partial<RedrawCopyItem>) => void
  updateBrief: (index: number, panel: RedrawPanelName, patch: Partial<PanelBrief>) => void
  reOcrImage: (index: number) => Promise<void>
  regenerateBriefs: () => Promise<void>
  toggleSelected: (index: number) => void
  selectAll: () => void
  setCharacterMode: (mode: CharacterMode) => void
  loadCharacters: () => Promise<void>
  selectCharacterCard: (cardId: string) => Promise<void>
  uploadCharacter: (file: File) => Promise<void>
  setCharacterName: (name: string) => void
  setCharacterDescription: (description: string) => void
  generateCharacterRef: () => Promise<void>
  setStylePrompt: (text: string) => void
  resetStylePrompt: () => void
  updateCredit: (patch: Partial<RedrawDraft['credit']>) => void
  setManualQa: (key: keyof RedrawManualQa, value: boolean) => void
  generatePanels: (imageIndexes?: number[]) => Promise<void>
  generateImage: (imageIndex: number) => Promise<void>
  regenerateImage: (imageIndex: number) => Promise<void>
  stopGenerate: () => void
  retryPanel: (imageIndex: number, panel: RedrawPanelName) => Promise<void>
  retryFailed: () => Promise<void>
  clearPanels: () => Promise<void>
  composeImage: (imageIndex: number) => Promise<void>
  composeAll: () => Promise<void>
  regeneratePublish: (platform?: PublishPlatformId) => Promise<void>
  optimizeTags: (platform?: PublishPlatformId | null) => Promise<void>
  updateSeriesTag: (language: 'zh' | 'en', tag: string) => void
  setActivePlatform: (platform: PublishPlatformId) => void
  updatePlatformCopy: (
    platform: PublishPlatformId,
    patch: Partial<Pick<PlatformCopy, 'primaryTitle' | 'body' | 'tags' | 'tagItems'>>,
  ) => void
  chooseTitle: (platform: PublishPlatformId, index: number) => void
  addTag: (platform: PublishPlatformId, tag: string) => void
  removeTag: (platform: PublishPlatformId, tag: string) => void
  updateCoverPlan: (patch: Partial<CoverPlan>) => void
  generateCover: () => Promise<void>
  adaptCoverAndRegenerate: () => Promise<void>
  composeCover: () => Promise<void>
  exportPackage: () => Promise<void>
  openHistoryDrawer: () => void
  closeHistoryDrawer: () => void
  refreshHistory: () => Promise<void>
  openHistoryRecord: (id: string) => Promise<void>
  exportHistoryRecord: (id: string) => Promise<void>
  deleteHistoryRecord: (id: string) => Promise<void>
  clearError: () => void
}

let runEpoch = 0
let activeControllers: AbortController[] = []
let parseController: AbortController | null = null
let activeJobId: string | null = null
const composingSet = new Set<number>()

const panelKey = panelIndexFor
const snapshotKeyForPanel = (key: number) => panelSnapshotKey(Math.floor(key / 2), key % 2 === 0 ? 'top' : 'bottom')

function panelStatusText(meta: RedrawPanelMeta | undefined): string {
  if (!meta) return '未生成'
  if (meta.status === 'done') return '成功'
  if (meta.status === 'error') return `失败：${meta.error ?? '未知错误'}`
  if (meta.status === 'generating') return '生成中'
  return '未生成'
}

async function runPool<T>(
  tasks: T[],
  concurrency: number,
  worker: (task: T) => Promise<void>,
  cancelled: () => boolean,
): Promise<void> {
  let next = 0
  async function run() {
    for (;;) {
      if (cancelled()) return
      const current = next
      next += 1
      const task = tasks[current]
      if (task === undefined) return
      await worker(task)
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), tasks.length) }, () => run()))
}

async function downloadSourceImages(
  urls: string[],
  signal: AbortSignal,
): Promise<{ dataUrls: string[]; warnings: string[] }> {
  const dataUrls = new Array<string>(urls.length).fill('')
  const warnings: string[] = []
  let next = 0
  async function run() {
    for (;;) {
      if (signal.aborted) return
      const index = next
      next += 1
      const url = urls[index]
      if (!url) return
      try {
        const blob = await fetchLinkImage(url, signal)
        dataUrls[index] = await blobToDataUrl(blob)
      } catch (error) {
        if (signal.aborted) return
        warnings.push(`第 ${index + 1} 张原图下载失败：${messageOf(error)}`)
        dataUrls[index] = url
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, urls.length) }, () => run()))
  return { dataUrls, warnings }
}

export const useRedrawWorkflow = create<RedrawWorkflowState>((set, get) => {
  let historyTimer: number | null = null
  let pendingHistoryAction: RedrawHistoryAction | null = null
  let historyChain: Promise<void> = Promise.resolve()
  let hydratingHistory = false

  const workflowBusy = (): boolean => {
    const state = get()
    return (
      state.parsing ||
      state.ocrBusy ||
      state.briefBusy ||
      state.publishBusy ||
      state.tagBusy ||
      state.generating ||
      state.composing ||
      state.exporting
    )
  }

  const snapshotCounts = (state: RedrawWorkflowState, action: RedrawHistoryAction) => {
    const generatedImages = state.draft.copy.filter(
      (item) =>
        Boolean(state.panels[panelKey(item.index, 'top')]) && Boolean(state.panels[panelKey(item.index, 'bottom')]),
    ).length
    return {
      generatedImages,
      composedImages: Object.values(state.composed).filter(Boolean).length,
      coverGenerated: Boolean(state.cover.composed),
      characterRefCount: state.characterRefs.length,
      lastAction: action,
    }
  }

  const derivedAction = (state: RedrawWorkflowState): RedrawHistoryAction => {
    if (state.cover.composed) return 'cover'
    if (Object.values(state.composed).some(Boolean)) return 'generated'
    if (state.draft.source || state.draft.copy.length > 0) return 'parsed'
    return 'edited'
  }

  const writeHistoryNow = async (
    action: RedrawHistoryAction,
    options?: { lastExport?: RedrawHistoryExport | null; record?: RedrawHistoryRecord; draft?: RedrawDraft },
  ): Promise<RedrawHistorySummary | null> => {
    const state = get()
    const draft = options?.draft ?? state.draft
    const historyId = draft.historyId
    if (!historyId) return null
    const existing = state.history.find((item) => item.id === historyId)
    let existingRecord = options?.record ?? null
    if (!existing && !existingRecord) {
      try {
        existingRecord = await getRedrawHistoryRecord(historyId)
      } catch {
        existingRecord = null
      }
    }
    const now = Date.now()
    const createdAt = existing?.createdAt ?? existingRecord?.createdAt ?? now
    const fallbackExport = existing?.lastExport ?? existingRecord?.summary.lastExport ?? null
    const lastExport = options && 'lastExport' in options ? (options.lastExport ?? null) : fallbackExport
    const record: RedrawHistoryRecord = {
      id: historyId,
      schemaVersion: 1,
      imageDraftId: draft.draftId,
      createdAt,
      updatedAt: now,
      summary: buildHistorySummary({
        id: historyId,
        imageDraftId: draft.draftId,
        createdAt,
        updatedAt: now,
        draft,
        counts: snapshotCounts(state, action),
        lastExport,
      }),
      draft,
    }
    await saveRedrawHistoryRecord(record)
    try {
      set({ history: await listRedrawHistory() })
    } catch (error) {
      console.warn('[双格重绘] 刷新历史列表失败', error)
    }
    return record.summary
  }

  const enqueueHistoryTask = (task: () => Promise<void>): Promise<void> => {
    historyChain = historyChain.then(task, task).catch((error) => {
      console.warn('[双格重绘] 历史记录保存失败', error)
    })
    return historyChain
  }

  const cancelPendingHistorySync = () => {
    if (historyTimer !== null) {
      window.clearTimeout(historyTimer)
      historyTimer = null
    }
    pendingHistoryAction = null
  }

  const queueHistorySync = (action: RedrawHistoryAction) => {
    if (hydratingHistory || !get().draft.historyId) return
    pendingHistoryAction = action
    if (historyTimer !== null) window.clearTimeout(historyTimer)
    historyTimer = window.setTimeout(() => {
      historyTimer = null
      const nextAction = pendingHistoryAction ?? 'edited'
      pendingHistoryAction = null
      void enqueueHistoryTask(async () => {
        await writeHistoryNow(nextAction)
      })
    }, 500)
  }

  const flushHistorySync = async (): Promise<void> => {
    const action = pendingHistoryAction
    cancelPendingHistorySync()
    if (action) {
      await enqueueHistoryTask(async () => {
        await writeHistoryNow(action)
      })
      return
    }
    await historyChain
  }

  const checkpointHistory = async (
    action: RedrawHistoryAction,
    options?: { lastExport?: RedrawHistoryExport | null },
  ): Promise<void> => {
    if (hydratingHistory || !get().draft.historyId) return
    cancelPendingHistorySync()
    await enqueueHistoryTask(async () => {
      await writeHistoryNow(action, options)
    })
  }

  const persist = (options?: { skipHistory?: boolean }) => {
    const draft = { ...get().draft, updatedAt: new Date().toISOString() }
    set({ draft })
    if (!saveRedrawDraft(draft)) {
      set({ error: '本地草稿保存失败：可能超出 localStorage 限额' })
    }
    if (!options?.skipHistory) queueHistorySync('edited')
  }

  const restoredState = (restored: RestoredRedrawImages) => {
    const panels: Record<number, string> = {}
    const panelMeta: Record<number, RedrawPanelMeta> = {}
    for (const [rawKey, dataUrl] of Object.entries(restored.panels)) {
      const key = Number(rawKey)
      if (!Number.isInteger(key)) continue
      panels[key] = dataUrl
      panelMeta[key] = { status: 'done', attempts: 1 }
    }
    const cover: RedrawCoverState = restored.coverPanel
      ? { status: 'done', panel: restored.coverPanel, composed: restored.coverComposed, attempts: 1 }
      : { status: 'idle', attempts: 0 }
    return {
      sourceImages: restored.source,
      characterRefs: restored.character,
      panels,
      panelMeta,
      panelPrompts: {} as Record<number, string>,
      composed: restored.composed,
      composedQa: {} as Record<number, ComposeQa>,
      cover,
    }
  }

  /** 旧版单草稿没有 historyId：保留原 draftId 作为 imageDraftId，补一个历史记录接住已有图片。 */
  const ensureCurrentHistory = async (preferredAction?: RedrawHistoryAction): Promise<void> => {
    const state = get()
    const draft = state.draft
    if (!draft.source && draft.copy.length === 0) return
    if (!draft.historyId) {
      const identity = createHistoryIdentity()
      const nextDraft: RedrawDraft = { ...draft, historyId: identity.historyId, updatedAt: new Date().toISOString() }
      set({ draft: nextDraft })
      saveRedrawDraft(nextDraft)
      await checkpointHistory(preferredAction ?? derivedAction(get()))
      return
    }
    const existing = state.history.find((item) => item.id === draft.historyId)
    await checkpointHistory(preferredAction ?? existing?.lastAction ?? derivedAction(state))
  }

  const runPanelTasks = async (tasks: PanelTask[]): Promise<void> => {
    if (tasks.length === 0) return
    const snapshot = get()
    const draft = snapshot.draft
    if (snapshot.generating) {
      set({ error: '正在生成中，请先停止或等待完成' })
      return
    }
    if (snapshot.characterRefs.length === 0) {
      set({ error: '先选择角色卡、上传参考图或生成形象参考图' })
      return
    }
    if (!isEndpointConfigured(ENDPOINTS.image)) {
      set({ error: '未配置图片模型，无法生成' })
      return
    }

    const epoch = ++runEpoch
    activeControllers = []
    set({
      generating: true,
      error: null,
      generatingDone: 0,
      generatingTotal: tasks.length,
      statusMessage: `开始生成 ${tasks.length} 格`,
    })

    let styleRef = ''
    try {
      styleRef = await fetchAssetDataUrl(REDRAW_ASSETS.styleRef)
    } catch (error) {
      set({ generating: false, error: `风格参考图加载失败：${messageOf(error)}` })
      return
    }

    const characterRefCount = snapshot.characterRefs.length
    let done = 0
    const composeTasks: Promise<void>[] = []

    const worker = async (task: PanelTask) => {
      if (epoch !== runEpoch || get().draft.draftId !== draft.draftId) return
      const key = panelKey(task.imageIndex, task.panel)
      const copy = draft.copy.find((item) => item.index === task.imageIndex)
      if (!copy) return
      const brief = draft.briefs.find((item) => item.index === task.imageIndex)
      const briefItem = task.panel === 'top' ? brief?.top : brief?.bottom
      const prompt = promptForPanel(draft, characterRefCount, copy, brief, task.panel)

      const controller = new AbortController()
      activeControllers.push(controller)
      const startedAt = Date.now()
      set((state) => ({
        panelMeta: {
          ...state.panelMeta,
          [key]: {
            status: 'generating',
            attempts: (state.panelMeta[key]?.attempts ?? 0) + 1,
          },
        },
        panelPrompts: { ...state.panelPrompts, [key]: prompt },
      }))

      try {
        const result = await generateRedrawImage({
          prompt,
          referenceImages: [
            ...snapshot.characterRefs.map((dataUrl, index) => ({
              dataUrl,
              name: `character-${index + 1}.webp`,
            })),
            { dataUrl: styleRef, name: 'style-ref.jpg' },
          ],
          signal: controller.signal,
          label: `第 ${task.imageIndex + 1} 张·${task.panel === 'top' ? '上格' : '下格'}`,
        })
        if (epoch !== runEpoch || get().draft.draftId !== draft.draftId) return
        await savePanelImage(draft.draftId, task.imageIndex, task.panel, result.dataUrl)
        set((state) => {
          const generation = state.draft.generation ?? { panels: {} }
          return {
            panels: { ...state.panels, [key]: result.dataUrl },
            panelMeta: {
              ...state.panelMeta,
              [key]: {
                status: 'done',
                elapsedMs: Date.now() - startedAt,
                attempts: state.panelMeta[key]?.attempts ?? 1,
              },
            },
            draft: {
              ...state.draft,
              generation: {
                ...generation,
                panels: {
                  ...generation.panels,
                  [panelSnapshotKey(task.imageIndex, task.panel)]: {
                    prompt,
                    copy: task.panel === 'top' ? copy.top : copy.bottom,
                    brief: panelBriefSignature(briefItem),
                    generatedAt: new Date().toISOString(),
                  },
                },
              },
            },
          }
        })
        const topKey = panelKey(task.imageIndex, 'top')
        const bottomKey = panelKey(task.imageIndex, 'bottom')
        if (get().panels[topKey] && get().panels[bottomKey]) {
          composeTasks.push(get().composeImage(task.imageIndex))
        }
      } catch (error) {
        if (controller.signal.aborted || epoch !== runEpoch) return
        set((state) => ({
          panelMeta: {
            ...state.panelMeta,
            [key]: {
              status: 'error',
              error: messageOf(error),
              attempts: state.panelMeta[key]?.attempts ?? 1,
            },
          },
        }))
      } finally {
        activeControllers = activeControllers.filter((item) => item !== controller)
        done += 1
        set({ generatingDone: done, statusMessage: `生成进度 ${done}/${tasks.length}` })
      }
    }

    await runPool(tasks, REDRAW_GENERATION.concurrency, worker, () => epoch !== runEpoch)
    await Promise.allSettled(composeTasks)

    if (epoch === runEpoch) {
      const failed = Object.values(get().panelMeta).filter((meta) => meta.status === 'error').length
      set({
        generating: false,
        statusMessage: failed > 0 ? `生成结束：${failed} 格失败，可单独重试` : '生成完成',
      })
      persist()
      await checkpointHistory('generated')
    }
  }

  return {
    booted: false,
    draft: createDefaultDraft(),
    sourceImages: {},
    characterRefs: [],
    panels: {},
    panelMeta: {},
    panelPrompts: {},
    composed: {},
    composedQa: {},
    cover: { status: 'idle', attempts: 0 },
    characters: [],
    health: null,
    parsing: false,
    parseMessage: '',
    ocrBusy: false,
    briefBusy: false,
    publishBusy: false,
    tagBusy: false,
    characterLoading: false,
    generating: false,
    generatingDone: 0,
    generatingTotal: 0,
    composing: false,
    exporting: false,
    statusMessage: '',
    error: null,
    history: [],
    historyOpen: false,
    historyBusyId: null,

    boot: async () => {
      if (get().booted) return
      set({ booted: true })
      const draft = normalizeDraft(loadRedrawDraft())
      set({ draft })
      try {
        const restored = await loadRedrawImages(draft.draftId)
        const next = restoredState(restored)
        set(next)
        if (Object.keys(next.panels).length > 0) void get().composeAll()
        if (restored.coverPanel) void get().composeCover()
      } catch (error) {
        console.warn('[双格重绘] 读取本地图片失败', error)
      }
      try {
        await get().refreshHistory()
        await ensureCurrentHistory()
      } catch (error) {
        console.warn('[双格重绘] 初始化历史记录失败', error)
      }
      void get().loadCharacters()
      void checkLinkHealth()
        .then((health) => set({ health }))
        .catch(() => undefined)
    },

    parseLink: async (input) => {
      const target = parseLinkInput(input)
      if (target.error || !target.url) {
        set({ error: target.error || '没有识别到链接' })
        return
      }
      get().stopGenerate()
      try {
        await flushHistorySync()
        await ensureCurrentHistory()
      } catch (error) {
        console.warn('[双格重绘] 切换任务前保存历史失败', error)
      }
      parseController?.abort()
      parseController = new AbortController()
      const signal = parseController.signal
      set({ parsing: true, error: null, parseMessage: '检查解析服务…', statusMessage: '开始解析链接' })

      try {
        const health = await checkLinkHealth(signal)
        set({ health })
        if (!health.ego) throw new Error('解析服务不可用：需要先安装并启动 ego-browser')
        const { jobId } = await createLinkJob(target.url, signal)
        activeJobId = jobId
        const snapshot = await pollLinkJob(jobId, {
          signal,
          onSnapshot: (item) => set({ parseMessage: item.message ? `${item.phase} · ${item.message}` : item.phase }),
        })
        activeJobId = null
        if (snapshot.status !== 'done' || !snapshot.result) {
          throw new Error(snapshot.error || '链接解析失败')
        }
        const source = snapshot.result.source
        if (source.imageUrls.length === 0) {
          throw new Error('这条链接没有可用的图文图片（视频笔记暂不支持）')
        }

        const previousDraft = get().draft
        const reuseBlank =
          Boolean(previousDraft.historyId) &&
          previousDraft.copy.length === 0 &&
          !previousDraft.source &&
          !previousDraft.textSource
        const identity = reuseBlank
          ? { historyId: previousDraft.historyId, draftId: previousDraft.draftId }
          : createHistoryIdentity()
        const draftId = identity.draftId
        if (previousDraft.draftId !== draftId && !previousDraft.historyId) {
          try {
            await clearRedrawImages(previousDraft.draftId)
          } catch (error) {
            console.warn('[双格重绘] 清理空白草稿图片失败', error)
          }
        }

        set({
          sourceImages: {},
          panels: {},
          panelMeta: {},
          panelPrompts: {},
          composed: {},
          composedQa: {},
          cover: { status: 'idle', attempts: 0 },
          generatingDone: 0,
          generatingTotal: 0,
          publishBusy: false,
        })
        set((state) => ({
          draft: {
            ...state.draft,
            draftId,
            historyId: identity.historyId,
            url: target.url,
            urlInput: target.url,
            source,
            textSource: null,
            copy: [],
            briefs: [],
            selected: [],
            credit: { originalAuthor: '', originalUrl: '', note: '' },
            manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
            publish: null,
            warnings: [],
            generation: { panels: {} },
          },
        }))

        const urls = source.imageUrls.slice(0, REDRAW_GENERATION.maxSourceImages)
        set({ parseMessage: `下载原图 0/${urls.length}` })
        const { dataUrls, warnings } = await downloadSourceImages(urls, signal)
        if (signal.aborted) throw new Error('已停止解析')
        const sourceMap: Record<number, string> = {}
        for (const [index, dataUrl] of dataUrls.entries()) {
          if (dataUrl) sourceMap[index] = dataUrl
        }
        set({ sourceImages: sourceMap })
        await saveSourceImages(draftId, dataUrls)

        if (get().characterRefs.length > 0) {
          await saveCharacterRefs(draftId, get().characterRefs, get().draft.characterTextGenerated)
        }

        set({ ocrBusy: true, parseMessage: `识别两格文案 0/${dataUrls.length}` })
        let copyItems = dataUrls.map(() => ({ top: '', bottom: '', confidence: 0 }))
        if (isEndpointConfigured(ENDPOINTS.text)) {
          try {
            const ocr = await parseTwoPanelCopyBatch({
              images: dataUrls.map((value) => value || ''),
              signal,
              onProgress: (done, total) => set({ parseMessage: `识别两格文案 ${done}/${total}` }),
            })
            copyItems = ocr.items
            warnings.push(...ocr.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`文案识别失败：${messageOf(error)}`)
          }
        } else {
          warnings.push('未配置文本模型：两格文案需要手动填写')
        }
        if (signal.aborted) throw new Error('已停止解析')

        const copy: RedrawCopyItem[] = copyItems.map((item, index) => ({
          index,
          top: item.top,
          bottom: item.bottom,
        }))
        set((state) => ({
          draft: {
            ...state.draft,
            copy,
            briefs: fallbackBriefs(copy),
            selected: copy.map((item) => item.index),
          },
        }))

        let briefs = fallbackBriefs(copy)
        if (copy.some((item) => item.top || item.bottom) && isEndpointConfigured(ENDPOINTS.text)) {
          set({ briefBusy: true, parseMessage: '生成分镜提示词…' })
          try {
            const briefResult = await buildPanelBriefs({
              panels: copy,
              character: characterPromptOf(get().draft) || '参考角色参考图',
              style: get().draft.stylePrompt,
              signal,
            })
            briefs = briefResult.briefs
            warnings.push(...briefResult.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`分镜提示词生成失败，已用占位描述：${messageOf(error)}`)
          }
        }
        if (signal.aborted) throw new Error('已停止解析')

        let publish: PublishPlan | null = null
        if (copy.some((item) => item.top || item.bottom) && isEndpointConfigured(ENDPOINTS.text)) {
          set({ publishBusy: true, parseMessage: '生成 9 平台标题与标签…' })
          try {
            const result = await buildPublishPlan({
              copy,
              briefs,
              source,
              character: characterPromptOf(get().draft) || '参考角色参考图',
              style: get().draft.stylePrompt,
              signal,
            })
            const derivedSeries = deriveSeriesTags(copy, source)
            const seriesTag: SeriesTags = {
              zh: result.seriesTags?.zh || derivedSeries.zh,
              en: result.seriesTags?.en || derivedSeries.en,
            }
            publish = {
              platforms: result.platforms,
              cover: result.cover ?? fallbackCoverPlan(copy),
              seriesTag,
              activePlatform: 'xhs',
              generatedAt: new Date().toISOString(),
              model: result.model,
              warnings: result.warnings,
            }
            warnings.push(...result.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`发布文案生成失败，已用本地兜底模板：${messageOf(error)}`)
            const fallback = fallbackPublishPlan(copy, source)
            publish = {
              platforms: fallback.platforms,
              cover: fallback.cover,
              seriesTag: fallback.seriesTag,
              activePlatform: 'xhs',
              generatedAt: new Date().toISOString(),
              model: '兜底模板',
              warnings: ['发布文案使用本地兜底模板'],
            }
          }
        }
        if (signal.aborted) throw new Error('已停止解析')
        set((state) => {
          const generation = state.draft.generation ?? { panels: {} }
          return {
            draft: {
              ...state.draft,
              briefs,
              publish,
              warnings: [...state.draft.warnings, ...warnings],
              generation: publish
                ? {
                    ...generation,
                    publishBasedOn: { copy: copySignature(copy), brief: briefsSignature(briefs) },
                  }
                : generation,
            },
            parsing: false,
            ocrBusy: false,
            briefBusy: false,
            publishBusy: false,
            parseMessage: '',
            statusMessage: `解析完成：${platformLabel(source.platform)} · ${urls.length} 张图 · 9 平台发布文案`,
          }
        })
        persist()
        await checkpointHistory('parsed')
      } catch (error) {
        if (signal.aborted) {
          set({
            parsing: false,
            ocrBusy: false,
            briefBusy: false,
            publishBusy: false,
            parseMessage: '',
            statusMessage: '已停止解析',
          })
          return
        }
        set({
          parsing: false,
          ocrBusy: false,
          briefBusy: false,
          publishBusy: false,
          parseMessage: '',
          error: messageOf(error),
        })
      } finally {
        parseController = null
        activeJobId = null
      }
    },

    parseText: async ({ text, title }) => {
      const rawInput = text.trim()
      if (!rawInput) {
        set({ error: '请先粘贴完整文案' })
        return
      }
      const rawChars = Array.from(rawInput)
      const truncated = rawChars.length > GOLDEN_TEXT_MAX
      const rawText = truncated ? rawChars.slice(0, GOLDEN_TEXT_MAX).join('') : rawInput
      const inputTitle = (title ?? '').trim()
      get().stopGenerate()
      try {
        await flushHistorySync()
        await ensureCurrentHistory()
      } catch (error) {
        console.warn('[双格重绘] 切换任务前保存历史失败', error)
      }
      parseController?.abort()
      parseController = new AbortController()
      const signal = parseController.signal
      set({ parsing: true, error: null, parseMessage: '提炼金句…', statusMessage: '开始提炼金句' })

      try {
        const previousDraft = get().draft
        const reuseBlank =
          Boolean(previousDraft.historyId) &&
          previousDraft.copy.length === 0 &&
          !previousDraft.source &&
          !previousDraft.textSource
        const identity = reuseBlank
          ? { historyId: previousDraft.historyId, draftId: previousDraft.draftId }
          : createHistoryIdentity()
        const draftId = identity.draftId
        if (previousDraft.draftId !== draftId && !previousDraft.historyId) {
          try {
            await clearRedrawImages(previousDraft.draftId)
          } catch (error) {
            console.warn('[双格重绘] 清理空白草稿图片失败', error)
          }
        }
        set({
          sourceImages: {},
          panels: {},
          panelMeta: {},
          panelPrompts: {},
          composed: {},
          composedQa: {},
          cover: { status: 'idle', attempts: 0 },
          generatingDone: 0,
          generatingTotal: 0,
          publishBusy: false,
          tagBusy: false,
        })
        set((state) => ({
          draft: {
            ...state.draft,
            draftId,
            historyId: identity.historyId,
            url: '',
            urlInput: '',
            source: null,
            textSource: { title: inputTitle, rawText },
            copy: [],
            briefs: [],
            selected: [],
            credit: { originalAuthor: '', originalUrl: '', note: '' },
            manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
            publish: null,
            warnings: [],
            generation: { panels: {} },
          },
        }))
        if (get().characterRefs.length > 0) {
          await saveCharacterRefs(draftId, get().characterRefs, get().draft.characterTextGenerated)
        }

        const warnings: string[] = []
        if (truncated) warnings.push(`粘贴文案超过 ${GOLDEN_TEXT_MAX} 字，已截断超长部分`)
        set({ parseMessage: `提炼金句（${rawText.length} 字）…` })
        const golden = await extractGoldenCopy({ rawText, title: inputTitle || undefined, signal })
        if (signal.aborted) throw new Error('已停止解析')
        warnings.push(...golden.warnings)
        const copy: RedrawCopyItem[] = golden.quotes.map((quote) => ({
          index: quote.index,
          top: quote.top,
          bottom: quote.bottom,
        }))
        if (copy.length === 0) throw new Error('没有提炼出可用金句')
        const finalTitle = inputTitle || golden.title || copy[0]?.top || '未命名工作流'

        set((state) => ({
          draft: {
            ...state.draft,
            textSource: { title: finalTitle, rawText },
            copy,
            briefs: fallbackBriefs(copy),
            selected: copy.map((item) => item.index),
          },
        }))

        let briefs = fallbackBriefs(copy)
        if (isEndpointConfigured(ENDPOINTS.text)) {
          set({ briefBusy: true, parseMessage: `已提炼 ${copy.length} 组金句，生成分镜…` })
          try {
            const briefResult = await buildPanelBriefs({
              panels: copy,
              character: characterPromptOf(get().draft) || '参考角色参考图',
              style: get().draft.stylePrompt,
              signal,
            })
            briefs = briefResult.briefs
            warnings.push(...briefResult.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`分镜提示词生成失败，已用占位描述：${messageOf(error)}`)
          }
        }
        if (signal.aborted) throw new Error('已停止解析')

        let publish: PublishPlan | null = null
        if (isEndpointConfigured(ENDPOINTS.text)) {
          set({ publishBusy: true, parseMessage: '生成 9 平台标题与标签…' })
          try {
            const result = await buildPublishPlan({
              copy,
              briefs,
              source: null,
              character: characterPromptOf(get().draft) || '参考角色参考图',
              style: get().draft.stylePrompt,
              signal,
            })
            const derivedSeries = deriveSeriesTags(copy, null)
            publish = {
              platforms: result.platforms,
              cover: result.cover ?? fallbackCoverPlan(copy),
              seriesTag: {
                zh: result.seriesTags?.zh || derivedSeries.zh,
                en: result.seriesTags?.en || derivedSeries.en,
              },
              activePlatform: 'xhs',
              generatedAt: new Date().toISOString(),
              model: result.model,
              warnings: result.warnings,
            }
            warnings.push(...result.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`发布文案生成失败，已用本地兜底模板：${messageOf(error)}`)
            const fallback = fallbackPublishPlan(copy, null)
            publish = {
              platforms: fallback.platforms,
              cover: fallback.cover,
              seriesTag: fallback.seriesTag,
              activePlatform: 'xhs',
              generatedAt: new Date().toISOString(),
              model: '兜底模板',
              warnings: ['发布文案使用本地兜底模板'],
            }
          }
        }
        if (signal.aborted) throw new Error('已停止解析')

        const statusMessage = publish
          ? `金句提炼完成：${copy.length} 组 · 9 平台发布文案`
          : `金句提炼完成：${copy.length} 组`
        set((state) => {
          const generation = state.draft.generation ?? { panels: {} }
          return {
            draft: {
              ...state.draft,
              textSource: { title: finalTitle, rawText },
              briefs,
              publish,
              warnings: [...state.draft.warnings, ...warnings],
              generation: publish
                ? {
                    ...generation,
                    publishBasedOn: { copy: copySignature(copy), brief: briefsSignature(briefs) },
                  }
                : generation,
            },
            parsing: false,
            ocrBusy: false,
            briefBusy: false,
            publishBusy: false,
            parseMessage: '',
            statusMessage,
          }
        })
        persist()
        await checkpointHistory('parsed')
      } catch (error) {
        if (signal.aborted) {
          set({
            parsing: false,
            ocrBusy: false,
            briefBusy: false,
            publishBusy: false,
            parseMessage: '',
            statusMessage: '已停止解析',
          })
          return
        }
        set({
          parsing: false,
          ocrBusy: false,
          briefBusy: false,
          publishBusy: false,
          parseMessage: '',
          error: messageOf(error),
        })
      } finally {
        parseController = null
      }
    },

    parseLinkText: async (input) => {
      const target = parseLinkInput(input)
      if (target.error || !target.url) {
        set({ error: target.error || '没有识别到链接' })
        return
      }
      get().stopGenerate()
      try {
        await flushHistorySync()
        await ensureCurrentHistory()
      } catch (error) {
        console.warn('[双格重绘] 切换任务前保存历史失败', error)
      }
      parseController?.abort()
      parseController = new AbortController()
      const signal = parseController.signal
      set({ parsing: true, error: null, parseMessage: '检查解析服务…', statusMessage: '开始解析链接内容' })

      try {
        const health = await checkLinkHealth(signal)
        set({ health })
        if (!health.ego) throw new Error('解析服务不可用：需要先安装并启动 ego-browser')
        const { jobId } = await createLinkJob(target.url, signal)
        activeJobId = jobId
        const snapshot = await pollLinkJob(jobId, {
          signal,
          onSnapshot: (item) => set({ parseMessage: item.message ? `${item.phase} · ${item.message}` : item.phase }),
        })
        activeJobId = null
        if (snapshot.status !== 'done' || !snapshot.result) {
          throw new Error(snapshot.error || '链接解析失败')
        }
        const source = snapshot.result.source
        const warnings: string[] = []
        if (source.imageUrls.length === 0) warnings.push('链接没有原图，仅使用标题/正文/标签提炼')

        const previousDraft = get().draft
        const reuseBlank =
          Boolean(previousDraft.historyId) &&
          previousDraft.copy.length === 0 &&
          !previousDraft.source &&
          !previousDraft.textSource
        const identity = reuseBlank
          ? { historyId: previousDraft.historyId, draftId: previousDraft.draftId }
          : createHistoryIdentity()
        const draftId = identity.draftId
        if (previousDraft.draftId !== draftId && !previousDraft.historyId) {
          try {
            await clearRedrawImages(previousDraft.draftId)
          } catch (error) {
            console.warn('[双格重绘] 清理空白草稿图片失败', error)
          }
        }

        set({
          sourceImages: {},
          panels: {},
          panelMeta: {},
          panelPrompts: {},
          composed: {},
          composedQa: {},
          cover: { status: 'idle', attempts: 0 },
          generatingDone: 0,
          generatingTotal: 0,
          publishBusy: false,
          tagBusy: false,
        })
        set((state) => ({
          draft: {
            ...state.draft,
            draftId,
            historyId: identity.historyId,
            url: target.url,
            urlInput: target.url,
            source,
            textSource: { title: source.title || '', rawText: '' },
            copy: [],
            briefs: [],
            selected: [],
            credit: { originalAuthor: '', originalUrl: '', note: '' },
            manualQa: { copy: false, character: false, leak: false, visual: false, publish: false },
            publish: null,
            warnings: [],
            generation: { panels: {} },
          },
        }))

        const urls = source.imageUrls.slice(0, REDRAW_GENERATION.maxSourceImages)
        let dataUrls: string[] = []
        if (urls.length > 0) {
          set({ parseMessage: `下载原图 0/${urls.length}` })
          const downloaded = await downloadSourceImages(urls, signal)
          dataUrls = downloaded.dataUrls
          warnings.push(...downloaded.warnings)
          if (signal.aborted) throw new Error('已停止解析')
          const sourceMap: Record<number, string> = {}
          for (const [index, dataUrl] of dataUrls.entries()) {
            if (dataUrl) sourceMap[index] = dataUrl
          }
          set({ sourceImages: sourceMap })
          await saveSourceImages(draftId, dataUrls)
        }
        if (get().characterRefs.length > 0) {
          await saveCharacterRefs(draftId, get().characterRefs, get().draft.characterTextGenerated)
        }

        const imageInputs = dataUrls.map((value) => value || '')
        const hasImages = imageInputs.some((value) => value.startsWith('data:image/'))
        let ocrItems: Array<{ top: string; bottom: string }> = []
        if (hasImages && isEndpointConfigured(ENDPOINTS.text)) {
          set({ ocrBusy: true, parseMessage: `识别原图文字 0/${imageInputs.length}` })
          try {
            const ocr = await parseTwoPanelCopyBatch({
              images: imageInputs,
              signal,
              onProgress: (done, total) => set({ parseMessage: `识别原图文字 ${done}/${total}` }),
            })
            ocrItems = ocr.items
            warnings.push(...ocr.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`原图文字识别失败，仅使用链接正文：${messageOf(error)}`)
          }
          set({ ocrBusy: false })
        } else if (hasImages) {
          warnings.push('未配置文本模型：跳过原图文字识别，仅使用链接标题/正文/标签')
        }
        if (signal.aborted) throw new Error('已停止解析')

        const mergedRaw = buildLinkRawText({ source, ocrItems })
        if (!mergedRaw.trim()) throw new Error('链接没有可提炼的文字内容')
        const rawChars = Array.from(mergedRaw)
        const truncated = rawChars.length > GOLDEN_TEXT_MAX
        const rawText = truncated ? rawChars.slice(0, GOLDEN_TEXT_MAX).join('') : mergedRaw
        if (truncated) warnings.push(`合并素材超过 ${GOLDEN_TEXT_MAX} 字，已截断超长部分`)

        set({ parseMessage: `提炼金句（合并素材 ${rawText.length} 字）…` })
        const golden = await extractGoldenCopy({ rawText, title: source.title || undefined, signal })
        if (signal.aborted) throw new Error('已停止解析')
        warnings.push(...golden.warnings)
        const copy: RedrawCopyItem[] = golden.quotes.map((quote) => ({
          index: quote.index,
          top: quote.top,
          bottom: quote.bottom,
        }))
        if (copy.length === 0) throw new Error('没有提炼出可用金句')
        const finalTitle = source.title.trim() || golden.title || copy[0]?.top || '未命名工作流'

        set((state) => ({
          draft: {
            ...state.draft,
            textSource: { title: finalTitle, rawText },
            copy,
            briefs: fallbackBriefs(copy),
            selected: copy.map((item) => item.index),
          },
        }))

        let briefs = fallbackBriefs(copy)
        if (isEndpointConfigured(ENDPOINTS.text)) {
          set({ briefBusy: true, parseMessage: `已提炼 ${copy.length} 组金句，生成分镜…` })
          try {
            const briefResult = await buildPanelBriefs({
              panels: copy,
              character: characterPromptOf(get().draft) || '参考角色参考图',
              style: get().draft.stylePrompt,
              signal,
            })
            briefs = briefResult.briefs
            warnings.push(...briefResult.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`分镜提示词生成失败，已用占位描述：${messageOf(error)}`)
          }
        }
        if (signal.aborted) throw new Error('已停止解析')

        let publish: PublishPlan | null = null
        if (isEndpointConfigured(ENDPOINTS.text)) {
          set({ publishBusy: true, parseMessage: '生成 9 平台标题与标签…' })
          try {
            const result = await buildPublishPlan({
              copy,
              briefs,
              source,
              character: characterPromptOf(get().draft) || '参考角色参考图',
              style: get().draft.stylePrompt,
              signal,
            })
            const derivedSeries = deriveSeriesTags(copy, source)
            publish = {
              platforms: result.platforms,
              cover: result.cover ?? fallbackCoverPlan(copy),
              seriesTag: {
                zh: result.seriesTags?.zh || derivedSeries.zh,
                en: result.seriesTags?.en || derivedSeries.en,
              },
              activePlatform: 'xhs',
              generatedAt: new Date().toISOString(),
              model: result.model,
              warnings: result.warnings,
            }
            warnings.push(...result.warnings)
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`发布文案生成失败，已用本地兜底模板：${messageOf(error)}`)
            const fallback = fallbackPublishPlan(copy, source)
            publish = {
              platforms: fallback.platforms,
              cover: fallback.cover,
              seriesTag: fallback.seriesTag,
              activePlatform: 'xhs',
              generatedAt: new Date().toISOString(),
              model: '兜底模板',
              warnings: ['发布文案使用本地兜底模板'],
            }
          }
        }
        if (signal.aborted) throw new Error('已停止解析')

        const statusMessage = publish
          ? `链接内容提炼完成：${copy.length} 组 · 9 平台发布文案`
          : `链接内容提炼完成：${copy.length} 组`
        set((state) => {
          const generation = state.draft.generation ?? { panels: {} }
          return {
            draft: {
              ...state.draft,
              textSource: { title: finalTitle, rawText },
              briefs,
              publish,
              warnings: [...state.draft.warnings, ...warnings],
              generation: publish
                ? {
                    ...generation,
                    publishBasedOn: { copy: copySignature(copy), brief: briefsSignature(briefs) },
                  }
                : generation,
            },
            parsing: false,
            ocrBusy: false,
            briefBusy: false,
            publishBusy: false,
            parseMessage: '',
            statusMessage,
          }
        })
        persist()
        await checkpointHistory('parsed')
      } catch (error) {
        if (signal.aborted) {
          set({
            parsing: false,
            ocrBusy: false,
            briefBusy: false,
            publishBusy: false,
            tagBusy: false,
            parseMessage: '',
            statusMessage: '已停止解析',
          })
          return
        }
        set({
          parsing: false,
          ocrBusy: false,
          briefBusy: false,
          publishBusy: false,
          parseMessage: '',
          error: messageOf(error),
        })
      } finally {
        parseController = null
        activeJobId = null
      }
    },

    stopParse: () => {
      parseController?.abort()
      if (activeJobId) void cancelLinkJob(activeJobId)
      activeJobId = null
      set({
        parsing: false,
        ocrBusy: false,
        briefBusy: false,
        publishBusy: false,
        tagBusy: false,
        parseMessage: '',
        statusMessage: '已停止解析',
      })
    },

    setUrlInput: (value) => {
      set((state) => ({ draft: { ...state.draft, urlInput: value } }))
      persist()
    },

    createWorkflow: async () => {
      const state = get()
      if (workflowBusy()) {
        set({ error: '当前有任务进行中，完成或停止后再新建工作流' })
        return
      }
      await flushHistorySync()
      parseController?.abort()
      parseController = null
      const previousDraft = state.draft
      const identity = createHistoryIdentity()
      const draftId = identity.draftId
      if (previousDraft.draftId !== draftId && !previousDraft.historyId) {
        try {
          await clearRedrawImages(previousDraft.draftId)
        } catch (error) {
          console.warn('[双格重绘] 清理空白草稿图片失败', error)
        }
      }
      if (state.characterRefs.length > 0) {
        try {
          await saveCharacterRefs(draftId, state.characterRefs, previousDraft.characterTextGenerated)
        } catch (error) {
          console.warn('[双格重绘] 保存角色参考图失败', error)
        }
      }
      const draft: RedrawDraft = {
        ...createDefaultDraft(),
        draftId,
        historyId: identity.historyId,
        characterMode: previousDraft.characterMode,
        characterCardId: previousDraft.characterCardId,
        characterName: previousDraft.characterName,
        characterDescription: previousDraft.characterDescription,
        characterPrompt: previousDraft.characterPrompt,
        characterLabel: previousDraft.characterLabel,
        characterTextGenerated: previousDraft.characterTextGenerated,
        stylePrompt: previousDraft.stylePrompt,
        updatedAt: new Date().toISOString(),
      }
      set({
        draft,
        sourceImages: {},
        panels: {},
        panelMeta: {},
        panelPrompts: {},
        composed: {},
        composedQa: {},
        cover: { status: 'idle', attempts: 0 },
        parsing: false,
        parseMessage: '',
        ocrBusy: false,
        briefBusy: false,
        publishBusy: false,
        tagBusy: false,
        generating: false,
        generatingDone: 0,
        generatingTotal: 0,
        composing: false,
        exporting: false,
        statusMessage: '已新建工作流',
        error: null,
        historyOpen: false,
      })
      saveRedrawDraft(draft)
      await checkpointHistory('created')
    },

    updateCopy: (index, patch) => {
      set((state) => ({
        draft: {
          ...state.draft,
          copy: state.draft.copy.map((item) => (item.index === index ? { ...item, ...patch } : item)),
        },
      }))
      persist()
    },

    updateBrief: (index, panel, patch) => {
      set((state) => ({
        draft: {
          ...state.draft,
          briefs: state.draft.briefs.map((item) => {
            if (item.index !== index) return item
            return panel === 'top'
              ? { ...item, top: { ...item.top, ...patch } }
              : { ...item, bottom: { ...item.bottom, ...patch } }
          }),
        },
      }))
      persist()
    },

    reOcrImage: async (index) => {
      const image = get().sourceImages[index]
      if (!image) {
        set({ error: '这张原图还没有下载成功' })
        return
      }
      set({ ocrBusy: true, error: null })
      try {
        const result = await parseTwoPanelCopy({ image })
        set((state) => ({
          draft: {
            ...state.draft,
            copy: state.draft.copy.map((item) =>
              item.index === index ? { ...item, top: result.top, bottom: result.bottom } : item,
            ),
          },
          ocrBusy: false,
        }))
        persist()
      } catch (error) {
        set({ ocrBusy: false, error: messageOf(error) })
      }
    },

    regenerateBriefs: async () => {
      const state = get()
      if (state.briefBusy) return
      if (state.draft.copy.length === 0) {
        set({ error: '还没有可用的文案' })
        return
      }
      set({ briefBusy: true, error: null, statusMessage: '重新生成分镜提示词…' })
      try {
        const briefResult = await buildPanelBriefs({
          panels: state.draft.copy,
          character: characterPromptOf(state.draft) || '参考角色参考图',
          style: state.draft.stylePrompt,
        })
        set((current) => ({
          draft: {
            ...current.draft,
            briefs: briefResult.briefs,
            warnings: [...current.draft.warnings, ...briefResult.warnings],
          },
          briefBusy: false,
          statusMessage: '分镜提示词已更新',
        }))
        persist()
      } catch (error) {
        set((current) => ({
          draft: {
            ...current.draft,
            briefs: fallbackBriefs(current.draft.copy),
            warnings: [...current.draft.warnings, `分镜提示词生成失败，已用占位描述：${messageOf(error)}`],
          },
          briefBusy: false,
          statusMessage: '已回退到占位分镜',
        }))
        persist()
      }
    },

    toggleSelected: (index) => {
      set((state) => {
        const exists = state.draft.selected.includes(index)
        return {
          draft: {
            ...state.draft,
            selected: exists
              ? state.draft.selected.filter((item) => item !== index)
              : [...state.draft.selected, index].sort((a, b) => a - b),
          },
        }
      })
      persist()
    },

    selectAll: () => {
      set((state) => ({
        draft: { ...state.draft, selected: state.draft.copy.map((item) => item.index) },
      }))
      persist()
    },

    setCharacterMode: (mode) => {
      set((state) => ({
        characterRefs: [],
        draft: {
          ...state.draft,
          characterMode: mode,
          characterCardId: '',
          characterName: '',
          characterDescription: '',
          characterPrompt: buildCharacterPromptText({ mode, name: '', description: '' }),
          characterLabel: '',
          characterTextGenerated: false,
        },
      }))
      persist()
    },

    loadCharacters: async () => {
      set({ characterLoading: true })
      try {
        await seedBuiltinCharacters()
        const cards = await listCharacters()
        set({ characters: cards, characterLoading: false })
      } catch (error) {
        set({ characterLoading: false, error: `读取角色卡失败：${messageOf(error)}` })
      }
    },

    selectCharacterCard: async (cardId) => {
      const card = get().characters.find((item) => item.id === cardId)
      if (!card) {
        set({ error: '角色卡不存在，请刷新角色列表' })
        return
      }
      set({ characterLoading: true, error: null })
      try {
        const imageIds = [card.coverImageId, ...card.referenceImageIds].filter(
          (value): value is string => typeof value === 'string' && value.length > 0,
        )
        const uniqueIds = [...new Set(imageIds)].slice(0, 3)
        const refs: string[] = []
        for (const id of uniqueIds) {
          const record = await getCharacterImage(id)
          if (record) refs.push(await blobToDataUrl(record.blob))
        }
        if (refs.length === 0) {
          throw new Error('这个角色卡没有参考图，先在角色卡里补一张参考图')
        }
        const characterPrompt = buildCharacterPromptText({
          mode: 'card',
          name: card.name,
          description: '',
          cardText: buildCharacterPrompt(card),
        })
        await saveCharacterRefs(get().draft.draftId, refs, false)
        set((state) => ({
          characterRefs: refs,
          characterLoading: false,
          draft: {
            ...state.draft,
            characterMode: 'card',
            characterCardId: card.id,
            characterName: card.name,
            characterDescription: '',
            characterPrompt,
            characterLabel: `角色卡 · ${card.name}`,
            characterTextGenerated: false,
          },
        }))
        persist()
      } catch (error) {
        set({ characterLoading: false, error: messageOf(error) })
      }
    },

    uploadCharacter: async (file) => {
      set({ characterLoading: true, error: null })
      try {
        const prepared = await prepareImageFile(file, { maxEdge: 1536 })
        const dataUrl = await blobToDataUrl(prepared.blob)
        const { characterName, characterDescription } = get().draft
        const characterPrompt = buildCharacterPromptText({
          mode: 'upload',
          name: characterName,
          description: characterDescription,
        })
        await saveCharacterRefs(get().draft.draftId, [dataUrl], false)
        set((state) => ({
          characterRefs: [dataUrl],
          characterLoading: false,
          draft: {
            ...state.draft,
            characterMode: 'upload',
            characterCardId: '',
            characterPrompt,
            characterLabel: `上传图${characterName.trim() ? ` · ${characterName.trim()}` : ''}`,
            characterTextGenerated: false,
          },
        }))
        persist()
      } catch (error) {
        set({ characterLoading: false, error: messageOf(error) })
      }
    },

    setCharacterName: (name) => {
      set((state) => {
        const mode = state.draft.characterMode
        return {
          draft: {
            ...state.draft,
            characterName: name,
            characterPrompt:
              mode === 'card'
                ? state.draft.characterPrompt
                : buildCharacterPromptText({
                    mode,
                    name,
                    description: state.draft.characterDescription,
                  }),
          },
        }
      })
      persist()
    },

    setCharacterDescription: (description) => {
      set((state) => {
        const mode = state.draft.characterMode
        return {
          draft: {
            ...state.draft,
            characterDescription: description,
            characterPrompt:
              mode === 'card'
                ? state.draft.characterPrompt
                : buildCharacterPromptText({
                    mode,
                    name: state.draft.characterName,
                    description,
                  }),
          },
        }
      })
      persist()
    },

    generateCharacterRef: async () => {
      const draft = get().draft
      if (draft.characterMode !== 'text') {
        set({ error: '先切到「文字描述」再生成形象参考图' })
        return
      }
      if (!draft.characterDescription.trim()) {
        set({ error: '先写一段角色描述' })
        return
      }
      if (get().characterLoading) return
      set({ characterLoading: true, error: null, statusMessage: '生成形象参考图…' })
      const controller = new AbortController()
      activeControllers.push(controller)
      try {
        const prompt = buildCharacterReferencePrompt({
          name: draft.characterName,
          description: draft.characterDescription,
        })
        const result = await generateRedrawCharacterRef({ prompt, signal: controller.signal })
        await saveCharacterRefs(draft.draftId, [result.dataUrl], true)
        const characterPrompt = buildCharacterPromptText({
          mode: 'text',
          name: draft.characterName,
          description: draft.characterDescription,
        })
        set((state) => ({
          characterRefs: [result.dataUrl],
          characterLoading: false,
          statusMessage: '形象参考图已生成',
          draft: {
            ...state.draft,
            characterPrompt,
            characterLabel: `文字描述 · ${draft.characterName.trim() || '原创角色'}`,
            characterTextGenerated: true,
          },
        }))
        persist()
      } catch (error) {
        set({
          characterLoading: false,
          error: controller.signal.aborted ? '已停止生成' : messageOf(error),
        })
      } finally {
        activeControllers = activeControllers.filter((item) => item !== controller)
      }
    },

    setStylePrompt: (text) => {
      set((state) => ({ draft: { ...state.draft, stylePrompt: text } }))
      persist()
    },

    resetStylePrompt: () => {
      set((state) => ({ draft: { ...state.draft, stylePrompt: DEFAULT_STYLE_PROMPT } }))
      persist()
    },

    updateCredit: (patch) => {
      set((state) => ({ draft: { ...state.draft, credit: { ...state.draft.credit, ...patch } } }))
      persist()
    },

    setManualQa: (key, value) => {
      set((state) => ({
        draft: { ...state.draft, manualQa: { ...state.draft.manualQa, [key]: value } },
      }))
      persist()
    },

    generatePanels: async (imageIndexes) => {
      const state = get()
      const targets = (imageIndexes ?? state.draft.selected).filter(
        (index) => index >= 0 && index < state.draft.copy.length,
      )
      if (targets.length === 0) {
        set({ error: '先勾选要生成的图片' })
        return
      }
      const empty = targets.filter((index) => {
        const copy = state.draft.copy.find((item) => item.index === index)
        return !copy || (!copy.top.trim() && !copy.bottom.trim())
      })
      if (empty.length > 0) {
        set({ error: `第 ${empty.map((index) => index + 1).join('、')} 张文案为空，请先填写` })
        return
      }
      const tasks: PanelTask[] = []
      for (const imageIndex of targets) {
        for (const panel of ['top', 'bottom'] as const) {
          const key = panelKey(imageIndex, panel)
          if (!state.panels[key]) tasks.push({ imageIndex, panel })
        }
      }
      if (tasks.length === 0) {
        set({ statusMessage: '选中的图片都已生成' })
        return
      }
      await runPanelTasks(tasks)
    },

    generateImage: async (imageIndex) => {
      if (!get().draft.selected.includes(imageIndex)) {
        set({ error: '先在文案区勾选这张，再单张生成' })
        return
      }
      if (get().generating) {
        set({ error: '正在生成中，请先停止或等待完成' })
        return
      }
      const copy = get().draft.copy.find((item) => item.index === imageIndex)
      if (!copy || (!copy.top.trim() && !copy.bottom.trim())) {
        set({ error: '这张的文案为空，请先填写' })
        return
      }
      const missing = missingPanels(get().panels, imageIndex)
      if (missing.length === 0) {
        set({ statusMessage: `第 ${imageIndex + 1} 张已生成，可用「重做这张」` })
        return
      }
      await runPanelTasks(missing.map((panel) => ({ imageIndex, panel })))
    },

    regenerateImage: async (imageIndex) => {
      if (!get().draft.selected.includes(imageIndex)) {
        set({ error: '先在文案区勾选这张，再单张重做' })
        return
      }
      if (get().generating) {
        set({ error: '正在生成中，请先停止或等待完成' })
        return
      }
      if (get().characterRefs.length === 0) {
        set({ error: '先选择角色卡、上传参考图或生成形象参考图' })
        return
      }
      const copy = get().draft.copy.find((item) => item.index === imageIndex)
      if (!copy || (!copy.top.trim() && !copy.bottom.trim())) {
        set({ error: '这张的文案为空，请先填写' })
        return
      }
      const draftId = get().draft.draftId
      const topKey = panelKey(imageIndex, 'top')
      const bottomKey = panelKey(imageIndex, 'bottom')
      try {
        await deleteLinkImagesByIndexes(draftId, [topKey, bottomKey], ['generated'])
        await deleteLinkImagesByIndexes(draftId, [imageIndex], ['sample'])
      } catch (error) {
        console.warn('[双格重绘] 删除旧单格失败', error)
      }
      set((state) => {
        const panels = { ...state.panels }
        delete panels[topKey]
        delete panels[bottomKey]
        const composed = { ...state.composed }
        delete composed[imageIndex]
        const composedQa = { ...state.composedQa }
        delete composedQa[imageIndex]
        const panelMeta = { ...state.panelMeta }
        delete panelMeta[topKey]
        delete panelMeta[bottomKey]
        const generation = state.draft.generation ?? { panels: {} }
        const snapshots = { ...generation.panels }
        delete snapshots[snapshotKeyForPanel(topKey)]
        delete snapshots[snapshotKeyForPanel(bottomKey)]
        return {
          panels,
          composed,
          composedQa,
          panelMeta,
          draft: { ...state.draft, generation: { ...generation, panels: snapshots } },
        }
      })
      await runPanelTasks([
        { imageIndex, panel: 'top' },
        { imageIndex, panel: 'bottom' },
      ])
    },

    stopGenerate: () => {
      runEpoch += 1
      for (const controller of activeControllers) controller.abort()
      activeControllers = []
      set((state) => {
        const panelMeta: Record<number, RedrawPanelMeta> = {}
        for (const [rawKey, meta] of Object.entries(state.panelMeta)) {
          const key = Number(rawKey)
          panelMeta[key] = meta.status === 'generating' ? { ...meta, status: 'idle' } : meta
        }
        return {
          generating: false,
          characterLoading: false,
          panelMeta,
          cover:
            state.cover.status === 'generating' ? { ...state.cover, status: 'idle' as RedrawPanelStatus } : state.cover,
          statusMessage: '已停止生成',
        }
      })
      persist()
    },

    retryPanel: async (imageIndex, panel) => {
      if (get().generating) {
        set({ error: '正在生成中，请先停止' })
        return
      }
      const key = panelKey(imageIndex, panel)
      const draftId = get().draft.draftId
      try {
        await deleteLinkImagesByIndexes(draftId, [key], ['generated'])
      } catch {
        // 删除旧面板失败不影响重新生成
      }
      set((state) => {
        const panels = { ...state.panels }
        delete panels[key]
        const generation = state.draft.generation ?? { panels: {} }
        const snapshots = { ...generation.panels }
        delete snapshots[panelSnapshotKey(imageIndex, panel)]
        return {
          panels,
          draft: { ...state.draft, generation: { ...generation, panels: snapshots } },
        }
      })
      await runPanelTasks([{ imageIndex, panel }])
    },

    retryFailed: async () => {
      if (get().generating) {
        set({ error: '正在生成中，请先停止' })
        return
      }
      const tasks: PanelTask[] = []
      for (const [rawKey, meta] of Object.entries(get().panelMeta)) {
        const key = Number(rawKey)
        if (!Number.isInteger(key) || meta.status !== 'error') continue
        tasks.push({ imageIndex: Math.floor(key / 2), panel: key % 2 === 0 ? 'top' : 'bottom' })
      }
      if (tasks.length === 0) {
        set({ statusMessage: '没有失败的格子需要重试' })
        return
      }
      await runPanelTasks(tasks)
    },

    clearPanels: async () => {
      if (get().generating) {
        set({ error: '正在生成中，请先停止' })
        return
      }
      const draftId = get().draft.draftId
      try {
        await deleteLinkImagesByKinds(draftId, ['generated', 'sample'])
      } catch (error) {
        console.warn('[双格重绘] 清空本地图片失败', error)
      }
      set((state) => {
        const generation = state.draft.generation ?? { panels: {} }
        return {
          panels: {},
          composed: {},
          composedQa: {},
          panelMeta: {},
          panelPrompts: {},
          cover: { status: 'idle', attempts: 0 },
          generatingDone: 0,
          generatingTotal: 0,
          draft: {
            ...state.draft,
            generation: { ...generation, panels: {}, cover: undefined },
          },
          statusMessage: '已清空单格、成图与封面，保留来源图、文案和形象参考图',
        }
      })
      persist()
      await checkpointHistory('cleared')
    },

    composeImage: async (imageIndex) => {
      const state = get()
      const top = state.panels[panelKey(imageIndex, 'top')]
      const bottom = state.panels[panelKey(imageIndex, 'bottom')]
      const copy = state.draft.copy.find((item) => item.index === imageIndex)
      if (!top || !bottom || !copy) return
      if (composingSet.has(imageIndex)) return
      composingSet.add(imageIndex)
      const draftId = state.draft.draftId
      try {
        const result = await composeRedrawImage({
          parchmentSrc: REDRAW_ASSETS.parchment,
          topPanelSrc: top,
          bottomPanelSrc: bottom,
          topTitle: copy.top,
          bottomTitle: copy.bottom,
        })
        if (get().draft.draftId !== draftId) return
        set((current) => ({
          composed: { ...current.composed, [imageIndex]: result.dataUrl },
          composedQa: { ...current.composedQa, [imageIndex]: result.qa },
        }))
        await saveComposedImage(draftId, imageIndex, result.dataUrl)
      } catch (error) {
        if (get().draft.draftId === draftId) {
          set({ error: `第 ${imageIndex + 1} 张合成失败：${messageOf(error)}` })
        }
      } finally {
        composingSet.delete(imageIndex)
      }
    },

    composeAll: async () => {
      const state = get()
      if (state.composing) return
      const indexes = state.draft.copy
        .map((item) => item.index)
        .filter(
          (index) => Boolean(state.panels[panelKey(index, 'top')]) && Boolean(state.panels[panelKey(index, 'bottom')]),
        )
      if (indexes.length === 0) return
      set({ composing: true })
      try {
        for (const index of indexes) {
          if (get().draft.draftId !== state.draft.draftId) return
          await get().composeImage(index)
        }
      } finally {
        set({ composing: false })
      }
    },

    regeneratePublish: async (platform) => {
      const state = get()
      if (state.publishBusy) return
      if (state.draft.copy.length === 0) {
        set({ error: '还没有可用的文案' })
        return
      }
      set({
        publishBusy: true,
        error: null,
        statusMessage: platform ? `重写 ${platformSpec(platform).label} 文案…` : '重新生成 9 平台发布文案…',
      })
      try {
        const currentPublish = ensurePublishPlan(state.draft)
        const result = await buildPublishPlan({
          copy: state.draft.copy,
          briefs: state.draft.briefs,
          source: state.draft.source,
          character: characterPromptOf(state.draft),
          style: state.draft.stylePrompt,
          platform: platform ?? null,
          seriesTags: currentPublish.seriesTag,
        })
        const platforms = platform ? { ...currentPublish.platforms, ...result.platforms } : result.platforms
        const derivedSeries = deriveSeriesTags(state.draft.copy, state.draft.source)
        const seriesTag: SeriesTags = {
          zh:
            (platform ? currentPublish.seriesTag?.zh : result.seriesTags?.zh) ||
            currentPublish.seriesTag?.zh ||
            derivedSeries.zh,
          en:
            (platform ? currentPublish.seriesTag?.en : result.seriesTags?.en) ||
            currentPublish.seriesTag?.en ||
            derivedSeries.en,
        }
        const publish: PublishPlan = {
          platforms,
          cover: platform ? currentPublish.cover : (result.cover ?? fallbackCoverPlan(state.draft.copy)),
          seriesTag,
          activePlatform: platform ?? currentPublish.activePlatform ?? 'xhs',
          generatedAt: new Date().toISOString(),
          model: result.model,
          warnings: result.warnings,
        }
        set((current) => {
          const generation = current.draft.generation ?? { panels: {} }
          return {
            draft: {
              ...current.draft,
              publish,
              warnings: [...current.draft.warnings, ...result.warnings],
              generation: {
                ...generation,
                publishBasedOn: {
                  copy: copySignature(current.draft.copy),
                  brief: briefsSignature(current.draft.briefs),
                },
              },
            },
            publishBusy: false,
            statusMessage: platform ? `${platformSpec(platform).label} 文案已更新` : '9 平台发布文案已更新',
          }
        })
        persist()
      } catch (error) {
        set({ publishBusy: false, error: messageOf(error) })
      }
    },

    optimizeTags: async (platform) => {
      const state = get()
      if (state.tagBusy) return
      if (state.draft.copy.length === 0) {
        set({ error: '还没有可用的文案' })
        return
      }
      const currentPublish = ensurePublishPlan(state.draft)
      set({
        tagBusy: true,
        error: null,
        statusMessage: platform ? `优化 ${platformSpec(platform).label} 话题标签…` : '优化 9 平台话题标签…',
      })
      try {
        const result = await optimizePlatformTags({
          copy: state.draft.copy,
          briefs: state.draft.briefs,
          source: state.draft.source,
          publish: currentPublish,
          platform: platform ?? null,
        })
        const current = get()
        const basePublish = ensurePublishPlan(current.draft)
        const platforms = { ...basePublish.platforms }
        for (const [id, item] of Object.entries(result.platforms)) {
          if (!item) continue
          const key = id as PublishPlatformId
          const existing = platforms[key]
          if (!existing) continue
          platforms[key] = { ...existing, tags: item.tags, tagItems: item.tagItems }
        }
        const derivedSeries = deriveSeriesTags(current.draft.copy, current.draft.source)
        const seriesTag: SeriesTags = {
          zh: basePublish.seriesTag?.zh || result.seriesTags?.zh || derivedSeries.zh,
          en: basePublish.seriesTag?.en || result.seriesTags?.en || derivedSeries.en,
        }
        const publish: PublishPlan = {
          ...basePublish,
          platforms,
          seriesTag,
          generatedAt: new Date().toISOString(),
          model: result.model || basePublish.model,
          warnings: result.warnings,
        }
        const message = platform ? `${platformSpec(platform).label} 话题标签已优化` : '9 平台话题标签已优化'
        set({
          draft: {
            ...current.draft,
            publish,
            warnings: [...current.draft.warnings, ...result.warnings],
          },
          tagBusy: false,
          statusMessage: message,
        })
        useAppStore.getState().pushToast('success', message)
        persist()
      } catch (error) {
        set({ tagBusy: false, error: messageOf(error) })
      }
    },

    updateSeriesTag: (language, tag) => {
      const state = get()
      if (!state.draft.publish) return
      const normalized = normalizeTag(tag, language)
      if (!normalized) {
        set({ error: '系列标签不能为空' })
        return
      }
      const basePublish = ensurePublishPlan(state.draft)
      const derivedSeries = deriveSeriesTags(state.draft.copy, state.draft.source)
      const seriesTag: SeriesTags = {
        zh: normalizeTag(basePublish.seriesTag?.zh || derivedSeries.zh, 'zh') || derivedSeries.zh,
        en: normalizeTag(basePublish.seriesTag?.en || derivedSeries.en, 'en') || derivedSeries.en,
      }
      if (language === 'zh') seriesTag.zh = normalized
      else seriesTag.en = normalized
      const platforms = { ...basePublish.platforms }
      for (const spec of PUBLISH_PLATFORMS) {
        if (spec.language !== language) continue
        const copy = platforms[spec.id]
        if (!copy) continue
        const next = applySeriesTagToCopy(copy, spec, normalized)
        platforms[spec.id] = { ...copy, tags: next.tags, tagItems: next.tagItems }
      }
      set({
        draft: {
          ...state.draft,
          publish: { ...basePublish, platforms, seriesTag },
        },
        error: null,
        statusMessage: `系列标签已同步到${language === 'zh' ? '中文' : '英文'}平台`,
      })
      persist()
    },

    setActivePlatform: (platform) => {
      set((state) => {
        if (!state.draft.publish) return {}
        return {
          draft: {
            ...state.draft,
            publish: { ...state.draft.publish, activePlatform: platform },
          },
        }
      })
      persist()
    },

    updatePlatformCopy: (platform, patch) => {
      set((state) => {
        const publish = state.draft.publish
        const current = publish?.platforms[platform]
        if (!publish || !current) return {}
        return {
          draft: {
            ...state.draft,
            publish: {
              ...publish,
              platforms: { ...publish.platforms, [platform]: { ...current, ...patch } },
            },
          },
        }
      })
      persist()
    },

    chooseTitle: (platform, index) => {
      const copy = get().draft.publish?.platforms[platform]
      const title = copy?.titles[index]
      if (!copy || !title) return
      get().updatePlatformCopy(platform, { primaryTitle: title.text })
    },

    addTag: (platform, tag) => {
      const copy = get().draft.publish?.platforms[platform]
      if (!copy) return
      const spec = platformSpec(platform)
      const next = normalizeTag(tag, spec.language)
      if (!next) return
      if (copy.tags.some((item) => item.toLowerCase() === next.toLowerCase())) return
      if (copy.tags.length >= spec.tagMax) {
        set({ error: `${spec.label}最多 ${spec.tagMax} 个话题标签` })
        return
      }
      const items = syncTagItems(copy.tags, copy.tagItems, spec.language)
      const seriesTag = get().draft.publish?.seriesTag?.[spec.language]
      const lastTag = copy.tags[copy.tags.length - 1]
      const tags =
        seriesTag && lastTag === seriesTag ? [...copy.tags.slice(0, -1), next, seriesTag] : [...copy.tags, next]
      const seriesIndex = items.findIndex((item) => item.tier === 'series')
      const newItem = { tag: next, tier: 'niche' as const, reason: '手动添加' }
      const tagItems =
        seriesIndex >= 0 ? [...items.slice(0, seriesIndex), newItem, ...items.slice(seriesIndex)] : [...items, newItem]
      get().updatePlatformCopy(platform, { tags, tagItems })
    },

    removeTag: (platform, tag) => {
      const copy = get().draft.publish?.platforms[platform]
      if (!copy) return
      const spec = platformSpec(platform)
      const key = tag.toLowerCase()
      const tags = copy.tags.filter((item) => item.toLowerCase() !== key)
      const tagItems = copy.tagItems
        ? syncTagItems(copy.tags, copy.tagItems, spec.language).filter((item) => item.tag.toLowerCase() !== key)
        : undefined
      get().updatePlatformCopy(platform, tagItems ? { tags, tagItems } : { tags })
    },

    updateCoverPlan: (patch) => {
      set((state) => {
        const publish = state.draft.publish ?? ensurePublishPlan(state.draft)
        return {
          draft: {
            ...state.draft,
            publish: { ...publish, cover: { ...publish.cover, ...patch } },
          },
        }
      })
      persist()
    },

    generateCover: async () => {
      const state = get()
      if (state.cover.status === 'generating') return
      if (state.characterRefs.length === 0) {
        set({ error: '先选择角色卡、上传参考图或生成形象参考图' })
        return
      }
      if (!isEndpointConfigured(ENDPOINTS.image)) {
        set({ error: '未配置图片模型，无法生成封面' })
        return
      }
      const draft = state.draft
      const publish = ensurePublishPlan(draft)
      const prompt = promptForCover(draft, state.characterRefs.length, publish.cover)
      const controller = new AbortController()
      activeControllers.push(controller)
      set((current) => ({
        cover: {
          ...current.cover,
          status: 'generating',
          error: undefined,
          prompt,
          attempts: current.cover.attempts + 1,
        },
        error: null,
        statusMessage: '生成封面…',
      }))
      try {
        const styleRef = await fetchAssetDataUrl(REDRAW_ASSETS.styleRef)
        const result = await generateRedrawCover({
          prompt,
          referenceImages: [
            ...state.characterRefs.map((dataUrl, index) => ({
              dataUrl,
              name: `character-${index + 1}.webp`,
            })),
            { dataUrl: styleRef, name: 'style-ref.jpg' },
          ],
          signal: controller.signal,
        })
        const draftId = get().draft.draftId
        await saveCoverPanel(draftId, result.dataUrl)
        set((current) => {
          const generation = current.draft.generation ?? { panels: {} }
          return {
            cover: { ...current.cover, status: 'done', panel: result.dataUrl, prompt, error: undefined },
            draft: {
              ...current.draft,
              generation: {
                ...generation,
                cover: {
                  prompt,
                  title: publish.cover.title,
                  subtitle: publish.cover.subtitle,
                  generatedAt: new Date().toISOString(),
                },
              },
            },
            statusMessage: '封面已生成，正在合成…',
          }
        })
        await get().composeCover()
        if (get().draft.draftId === draftId) {
          set({ statusMessage: '封面已生成' })
          persist()
          await checkpointHistory('cover')
        }
      } catch (error) {
        if (controller.signal.aborted) {
          set((current) => ({ cover: { ...current.cover, status: 'idle' }, statusMessage: '已停止生成' }))
          return
        }
        const message = messageOf(error)
        set((current) => ({
          cover: { ...current.cover, status: 'error', error: message },
          error: message,
        }))
      } finally {
        activeControllers = activeControllers.filter((item) => item !== controller)
      }
    },

    adaptCoverAndRegenerate: async () => {
      const state = get()
      if (state.cover.status === 'generating') return
      if (state.characterRefs.length === 0) {
        set({ error: '先选择角色卡、上传参考图或生成形象参考图' })
        return
      }
      if (!isLimbLimitedCharacter(characterPromptOf(state.draft))) {
        await get().generateCover()
        return
      }
      const publish = ensurePublishPlan(state.draft)
      const cover = publish.cover
      const action = adaptLimbLimitedText(cover.action)
      const gesture = adaptLimbLimitedText(cover.gesture)
      if (action !== cover.action || gesture !== cover.gesture) {
        set((current) => ({
          draft: {
            ...current.draft,
            publish: { ...publish, cover: { ...cover, action, gesture } },
          },
        }))
        persist()
      }
      await get().generateCover()
    },

    composeCover: async () => {
      const state = get()
      const panel = state.cover.panel
      if (!panel) return
      const publish = ensurePublishPlan(state.draft)
      const draftId = state.draft.draftId
      try {
        const result = await composeRedrawCover({
          parchmentSrc: REDRAW_ASSETS.parchment,
          panelSrc: panel,
          title: publish.cover.title,
          subtitle: publish.cover.subtitle,
        })
        if (get().draft.draftId !== draftId) return
        set((current) => ({
          cover: { ...current.cover, status: 'done', composed: result.dataUrl, qa: result.qa, error: undefined },
        }))
        await saveCoverComposed(draftId, result.dataUrl)
      } catch (error) {
        set({ error: `封面合成失败：${messageOf(error)}` })
      }
    },

    exportPackage: async () => {
      const state = get()
      if (state.exporting) return
      if (Object.keys(state.composed).length === 0) {
        set({ error: '还没有合成好的成图，先生成并合成' })
        return
      }
      set({ exporting: true, error: null, statusMessage: '正在合成并打包…' })
      try {
        await get().composeAll()
        if (get().cover.panel) await get().composeCover()
        const current = get()
        const panelStatus = Object.fromEntries(
          current.draft.copy.map((item) => [
            item.index,
            {
              top: panelStatusText(current.panelMeta[panelKey(item.index, 'top')]),
              bottom: panelStatusText(current.panelMeta[panelKey(item.index, 'bottom')]),
            },
          ]),
        )
        const built = await buildRedrawPackageZip({
          draft: current.draft,
          characterRefCount: current.characterRefs.length,
          composed: current.composed,
          composedQa: current.composedQa,
          cover: { composed: current.cover.composed, qa: current.cover.qa ?? null, prompt: current.cover.prompt },
          panelStatus,
        })
        downloadBlob(built.blob, built.filename)
        const lastExport: RedrawHistoryExport = { filename: built.filename, exportedAt: built.exportedAt }
        set({ exporting: false, statusMessage: `已导出 ${built.filename}` })
        useAppStore.getState().pushToast('success', `交付包已导出：${built.filename}`)
        persist()
        await checkpointHistory('exported', { lastExport })
      } catch (error) {
        set({ exporting: false, error: messageOf(error) })
      }
    },

    openHistoryDrawer: () => {
      set({ historyOpen: true })
      void get().refreshHistory()
    },

    closeHistoryDrawer: () => set({ historyOpen: false }),

    refreshHistory: async () => {
      try {
        set({ history: await listRedrawHistory() })
      } catch (error) {
        console.warn('[双格重绘] 读取历史记录失败', error)
      }
    },

    openHistoryRecord: async (id) => {
      const state = get()
      if (state.historyBusyId) return
      if (state.draft.historyId === id) {
        set({ historyOpen: false })
        return
      }
      if (workflowBusy()) {
        set({ error: '生成或解析进行中，请完成后再切换历史记录' })
        return
      }
      await flushHistorySync()
      set({ historyBusyId: id, error: null })
      try {
        const record = await getRedrawHistoryRecord(id)
        if (!record) throw new Error('历史记录不存在或已删除')
        const restored = await loadRedrawImages(record.imageDraftId)
        const draft = normalizeDraft(record.draft)
        draft.historyId = record.id
        draft.draftId = record.imageDraftId
        const next = restoredState(restored)
        hydratingHistory = true
        try {
          set({
            draft,
            ...next,
            generatingDone: 0,
            generatingTotal: 0,
            parseMessage: '',
            statusMessage: `已打开历史记录：${record.summary.title}`,
            historyOpen: false,
            historyBusyId: null,
            error: null,
          })
          saveRedrawDraft(draft)
        } finally {
          hydratingHistory = false
        }
        if (Object.keys(next.panels).length > 0) void get().composeAll()
        if (restored.coverPanel) void get().composeCover()
      } catch (error) {
        set({ historyBusyId: null, error: messageOf(error) })
      }
    },

    exportHistoryRecord: async (id) => {
      const state = get()
      if (state.historyBusyId) return
      if (workflowBusy()) {
        set({ error: '生成或解析进行中，请完成后再导出历史记录' })
        return
      }
      await flushHistorySync()
      set({ historyBusyId: id, error: null, statusMessage: '正在合成并打包历史记录…' })
      try {
        const record = await getRedrawHistoryRecord(id)
        if (!record) throw new Error('历史记录不存在或已删除')
        const restored = await loadRedrawImages(record.imageDraftId)
        const draft = normalizeDraft(record.draft)
        const assets = await composeHistoryAssets(draft, restored.panels, restored.coverPanel)
        if (Object.keys(assets.composed).length === 0) throw new Error('这条历史记录还没有可导出的成图')
        const built = await buildRedrawPackageZip({
          draft,
          characterRefCount: restored.character.length,
          composed: assets.composed,
          composedQa: assets.composedQa,
          cover: assets.cover,
          panelStatus: assets.panelStatus,
        })
        downloadBlob(built.blob, built.filename)
        const lastExport: RedrawHistoryExport = { filename: built.filename, exportedAt: built.exportedAt }
        await updateRedrawHistoryExport(id, lastExport)
        set({
          history: await listRedrawHistory(),
          historyBusyId: null,
          statusMessage: `已导出 ${built.filename}`,
        })
        useAppStore.getState().pushToast('success', `历史交付包已导出：${built.filename}`)
      } catch (error) {
        set({ historyBusyId: null, error: messageOf(error) })
      }
    },

    deleteHistoryRecord: async (id) => {
      const state = get()
      if (state.historyBusyId) return
      if (workflowBusy()) {
        set({ error: '生成或解析进行中，请完成后再删除历史记录' })
        return
      }
      const isCurrent = state.draft.historyId === id
      if (isCurrent) {
        cancelPendingHistorySync()
        await historyChain
      }
      set({ historyBusyId: id, error: null })
      try {
        await deleteRedrawHistoryRecord(id)
        if (isCurrent) {
          hydratingHistory = true
          try {
            set({
              draft: createDefaultDraft(),
              sourceImages: {},
              characterRefs: [],
              panels: {},
              panelMeta: {},
              panelPrompts: {},
              composed: {},
              composedQa: {},
              cover: { status: 'idle', attempts: 0 },
              generatingDone: 0,
              generatingTotal: 0,
              parseMessage: '',
              statusMessage: '已删除当前历史记录，工作台已清空',
              historyOpen: false,
              error: null,
            })
            clearRedrawDraft()
          } finally {
            hydratingHistory = false
          }
        }
        set({ history: await listRedrawHistory(), historyBusyId: null })
        useAppStore.getState().pushToast('success', isCurrent ? '已删除当前历史记录，工作台已清空' : '已删除历史记录')
      } catch (error) {
        set({ historyBusyId: null, error: messageOf(error) })
      }
    },

    clearError: () => set({ error: null }),
  }
})
