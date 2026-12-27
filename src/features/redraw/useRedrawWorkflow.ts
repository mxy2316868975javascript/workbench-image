/** 双格图文工作流状态：解析链接 → 两格文案/分镜 → 选形象 → 生成单格 → 固定模板合成 → QA → 导出交付包。 */

import { create } from 'zustand'
import { seedBuiltinCharacters } from '@/features/characters/seed'
import { buildCharacterPrompt, type CharacterCard, getCharacterImage, listCharacters } from '@/lib/characters'
import { deleteLinkImagesByIndexes, deleteLinkImagesByKinds } from '@/lib/db/linkImages'
import { ENDPOINTS, isEndpointConfigured } from '@/lib/endpoints'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl, dataUrlToBlob } from '@/lib/image-data'
import { prepareImageFile } from '@/lib/image-file'
import { cancelLinkJob, checkLinkHealth, createLinkJob, fetchLinkImage, pollLinkJob } from '@/lib/link/api'
import { type LinkHealth, type LinkSource, platformLabel } from '@/lib/link/types'
import { parseLinkInput } from '@/lib/link/url'
import { buildPanelBriefs, fallbackBriefs } from '@/lib/redraw/briefs'
import { buildContactSheet, type ComposeQa, composeRedrawImage } from '@/lib/redraw/compose'
import {
  buildCopyMarkdown,
  buildGenerationRecordMarkdown,
  buildLayoutSpecJson,
  buildManifestJson,
  buildQaReportMarkdown,
  buildSourceAnalysisMarkdown,
  imageFileName,
  panelFileStem,
  type RedrawPackageData,
  redrawPackageFilename,
} from '@/lib/redraw/export'
import { generateRedrawCharacterRef, generateRedrawImage } from '@/lib/redraw/generate'
import { parseTwoPanelCopy, parseTwoPanelCopyBatch } from '@/lib/redraw/ocr'
import {
  buildCharacterPromptText,
  buildCharacterReferencePrompt,
  buildPanelPrompt,
  DEFAULT_STYLE_PROMPT,
} from '@/lib/redraw/prompt'
import {
  clearRedrawImages,
  fetchAssetDataUrl,
  loadRedrawDraft,
  loadRedrawImages,
  redrawDraftId,
  saveCharacterRefs,
  saveComposedImage,
  savePanelImage,
  saveRedrawDraft,
  saveSourceImages,
} from '@/lib/redraw/storage'
import { type CharacterMode, generationBlankRatios, REDRAW_ASSETS, REDRAW_GENERATION } from '@/lib/redraw/template'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'
import { useAppStore } from '@/store/appStore'

export interface RedrawCopyItem {
  index: number
  top: string
  bottom: string
}

export interface RedrawBriefItem {
  index: number
  top: string
  bottom: string
}

export type RedrawPanelStatus = 'idle' | 'generating' | 'done' | 'error'

export interface RedrawPanelMeta {
  status: RedrawPanelStatus
  error?: string
  elapsedMs?: number
  attempts: number
}

export type RedrawPanelName = 'top' | 'bottom'

export interface RedrawManualQa {
  copy: boolean
  character: boolean
  leak: boolean
  visual: boolean
}

export interface RedrawDraft {
  draftId: string
  url: string
  source: LinkSource | null
  copy: RedrawCopyItem[]
  briefs: RedrawBriefItem[]
  selected: number[]
  characterMode: CharacterMode
  characterCardId: string
  characterName: string
  characterDescription: string
  characterPrompt: string
  characterLabel: string
  characterTextGenerated: boolean
  stylePrompt: string
  credit: { originalAuthor: string; originalUrl: string; note: string }
  manualQa: RedrawManualQa
  warnings: string[]
  updatedAt: string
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
  characters: CharacterCard[]
  health: LinkHealth | null
  parsing: boolean
  parseMessage: string
  ocrBusy: boolean
  briefBusy: boolean
  characterLoading: boolean
  generating: boolean
  generatingDone: number
  generatingTotal: number
  composing: boolean
  exporting: boolean
  statusMessage: string
  error: string | null

  boot: () => Promise<void>
  parseLink: (input: string) => Promise<void>
  stopParse: () => void
  updateCopy: (index: number, patch: Partial<RedrawCopyItem>) => void
  updateBrief: (index: number, patch: Partial<RedrawBriefItem>) => void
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
  stopGenerate: () => void
  retryPanel: (imageIndex: number, panel: RedrawPanelName) => Promise<void>
  retryFailed: () => Promise<void>
  clearPanels: () => Promise<void>
  composeImage: (imageIndex: number) => Promise<void>
  composeAll: () => Promise<void>
  exportPackage: () => Promise<void>
  clearError: () => void
}

let runEpoch = 0
let activeControllers: AbortController[] = []
let parseController: AbortController | null = null
let activeJobId: string | null = null
const composingSet = new Set<number>()

function createDefaultDraft(): RedrawDraft {
  return {
    draftId: 'redraw:scratch',
    url: '',
    source: null,
    copy: [],
    briefs: [],
    selected: [],
    characterMode: 'card',
    characterCardId: '',
    characterName: '',
    characterDescription: '',
    characterPrompt: '',
    characterLabel: '',
    characterTextGenerated: false,
    stylePrompt: DEFAULT_STYLE_PROMPT,
    credit: { originalAuthor: '', originalUrl: '', note: '' },
    manualQa: { copy: false, character: false, leak: false, visual: false },
    warnings: [],
    updatedAt: new Date().toISOString(),
  }
}

function normalizeDraft(raw: unknown): RedrawDraft {
  const base = createDefaultDraft()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  const record = raw as Partial<RedrawDraft>
  return {
    ...base,
    ...record,
    copy: Array.isArray(record.copy) ? record.copy : [],
    briefs: Array.isArray(record.briefs) ? record.briefs : [],
    selected: Array.isArray(record.selected) ? record.selected : [],
    warnings: Array.isArray(record.warnings) ? record.warnings : [],
    credit: { ...base.credit, ...(record.credit ?? {}) },
    manualQa: { ...base.manualQa, ...(record.manualQa ?? {}) },
    stylePrompt:
      typeof record.stylePrompt === 'string' && record.stylePrompt.trim() ? record.stylePrompt : base.stylePrompt,
  }
}

function panelKey(imageIndex: number, panel: RedrawPanelName): number {
  return imageIndex * 2 + (panel === 'top' ? 0 : 1)
}

function panelStatusText(meta: RedrawPanelMeta | undefined): string {
  if (!meta) return '未生成'
  if (meta.status === 'done') return '成功'
  if (meta.status === 'error') return `失败：${meta.error ?? '未知错误'}`
  if (meta.status === 'generating') return '生成中'
  return '未生成'
}

function promptForPanel(
  draft: RedrawDraft,
  characterRefCount: number,
  copy: RedrawCopyItem,
  brief: RedrawBriefItem | undefined,
  panel: RedrawPanelName,
): string {
  const title = panel === 'top' ? copy.top : copy.bottom
  const ratios = generationBlankRatios(title)
  const characterPrompt =
    draft.characterPrompt ||
    buildCharacterPromptText({
      mode: draft.characterMode,
      name: draft.characterName,
      description: draft.characterDescription,
    })
  return buildPanelPrompt({
    characterPrompt,
    characterRefCount: Math.max(1, characterRefCount),
    brief: panel === 'top' ? (brief?.top ?? '') : (brief?.bottom ?? ''),
    stylePrompt: draft.stylePrompt,
    topBlankRatio: ratios.topBlankRatio,
    illustrationTopRatio: ratios.illustrationTopRatio,
  })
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
  const persist = () => {
    const draft = { ...get().draft, updatedAt: new Date().toISOString() }
    set({ draft })
    if (!saveRedrawDraft(draft)) {
      set({ error: '本地草稿保存失败：可能超出 localStorage 限额' })
    }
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

    const characterPrompt =
      draft.characterPrompt ||
      buildCharacterPromptText({
        mode: draft.characterMode,
        name: draft.characterName,
        description: draft.characterDescription,
      })
    const characterRefCount = snapshot.characterRefs.length
    let done = 0
    const composeTasks: Promise<void>[] = []

    const worker = async (task: PanelTask) => {
      if (epoch !== runEpoch || get().draft.draftId !== draft.draftId) return
      const key = panelKey(task.imageIndex, task.panel)
      const copy = draft.copy.find((item) => item.index === task.imageIndex)
      if (!copy) return
      const brief = draft.briefs.find((item) => item.index === task.imageIndex)
      const ratios = generationBlankRatios(task.panel === 'top' ? copy.top : copy.bottom)
      const prompt = buildPanelPrompt({
        characterPrompt,
        characterRefCount,
        brief: task.panel === 'top' ? (brief?.top ?? '') : (brief?.bottom ?? ''),
        stylePrompt: draft.stylePrompt,
        topBlankRatio: ratios.topBlankRatio,
        illustrationTopRatio: ratios.illustrationTopRatio,
      })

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
        set((state) => ({
          panels: { ...state.panels, [key]: result.dataUrl },
          panelMeta: {
            ...state.panelMeta,
            [key]: {
              status: 'done',
              elapsedMs: Date.now() - startedAt,
              attempts: state.panelMeta[key]?.attempts ?? 1,
            },
          },
        }))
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
    characters: [],
    health: null,
    parsing: false,
    parseMessage: '',
    ocrBusy: false,
    briefBusy: false,
    characterLoading: false,
    generating: false,
    generatingDone: 0,
    generatingTotal: 0,
    composing: false,
    exporting: false,
    statusMessage: '',
    error: null,

    boot: async () => {
      if (get().booted) return
      set({ booted: true })
      const draft = normalizeDraft(loadRedrawDraft())
      set({ draft })
      try {
        const restored = await loadRedrawImages(draft.draftId)
        const panels: Record<number, string> = {}
        const panelMeta: Record<number, RedrawPanelMeta> = {}
        for (const [rawKey, dataUrl] of Object.entries(restored.panels)) {
          const key = Number(rawKey)
          if (!Number.isInteger(key)) continue
          panels[key] = dataUrl
          panelMeta[key] = { status: 'done', attempts: 1 }
        }
        set({
          sourceImages: restored.source,
          characterRefs: restored.character,
          panels,
          panelMeta,
          composed: restored.composed,
        })
        if (Object.keys(panels).length > 0) void get().composeAll()
      } catch (error) {
        console.warn('[双格重绘] 读取本地图片失败', error)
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

        const previousDraftId = get().draft.draftId
        const draftId = redrawDraftId(source)
        if (previousDraftId !== draftId) await clearRedrawImages(previousDraftId)

        set({
          sourceImages: {},
          panels: {},
          panelMeta: {},
          panelPrompts: {},
          composed: {},
          composedQa: {},
          generatingDone: 0,
          generatingTotal: 0,
        })
        set((state) => ({
          draft: {
            ...state.draft,
            draftId,
            url: target.url,
            source,
            copy: [],
            briefs: [],
            selected: [],
            credit: { originalAuthor: '', originalUrl: '', note: '' },
            manualQa: { copy: false, character: false, leak: false, visual: false },
            warnings: [],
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
            briefs = await buildPanelBriefs({
              panels: copy,
              character: get().draft.characterPrompt || get().draft.characterDescription || '参考角色参考图',
              style: get().draft.stylePrompt,
              signal,
            })
          } catch (error) {
            if (signal.aborted) throw error
            warnings.push(`分镜提示词生成失败，已用占位描述：${messageOf(error)}`)
          }
        }
        if (signal.aborted) throw new Error('已停止解析')
        set((state) => ({
          draft: {
            ...state.draft,
            briefs,
            warnings: [...state.draft.warnings, ...warnings],
          },
          parsing: false,
          ocrBusy: false,
          briefBusy: false,
          parseMessage: '',
          statusMessage: `解析完成：${platformLabel(source.platform)} · ${urls.length} 张图`,
        }))
        persist()
      } catch (error) {
        if (signal.aborted) {
          set({
            parsing: false,
            ocrBusy: false,
            briefBusy: false,
            parseMessage: '',
            statusMessage: '已停止解析',
          })
          return
        }
        set({
          parsing: false,
          ocrBusy: false,
          briefBusy: false,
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
      set({ parsing: false, ocrBusy: false, briefBusy: false, parseMessage: '', statusMessage: '已停止解析' })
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

    updateBrief: (index, patch) => {
      set((state) => ({
        draft: {
          ...state.draft,
          briefs: state.draft.briefs.map((item) => (item.index === index ? { ...item, ...patch } : item)),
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
        const briefs = await buildPanelBriefs({
          panels: state.draft.copy,
          character: state.draft.characterPrompt || state.draft.characterDescription || '参考角色参考图',
          style: state.draft.stylePrompt,
        })
        set((current) => ({
          draft: { ...current.draft, briefs },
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
        return { generating: false, characterLoading: false, panelMeta, statusMessage: '已停止生成' }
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
        return { panels }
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
      set({
        panels: {},
        composed: {},
        composedQa: {},
        panelMeta: {},
        panelPrompts: {},
        generatingDone: 0,
        generatingTotal: 0,
        statusMessage: '已清空单格与成图，保留来源图、文案和形象参考图',
      })
      persist()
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
        const current = get()
        const draft = current.draft
        const imageIndexes = Object.keys(current.composed)
          .map((key) => Number(key))
          .filter((index) => Number.isInteger(index))
          .sort((a, b) => a - b)
        if (imageIndexes.length === 0) throw new Error('没有可导出的成图')

        const title = draft.source?.title || '未命名'
        const exportedAt = new Date().toISOString()
        const prompts = draft.copy.map((item) => {
          const brief = draft.briefs.find((entry) => entry.index === item.index)
          return {
            index: item.index,
            top: promptForPanel(draft, current.characterRefs.length, item, brief, 'top'),
            bottom: promptForPanel(draft, current.characterRefs.length, item, brief, 'bottom'),
          }
        })
        const packageData: RedrawPackageData = {
          title,
          exportedAt,
          source: draft.source,
          copy: draft.copy,
          briefs: draft.briefs,
          prompts,
          images: imageIndexes.map((index) => ({
            index,
            qa: current.composedQa[index] ?? null,
            panelStatus: {
              top: panelStatusText(current.panelMeta[panelKey(index, 'top')]),
              bottom: panelStatusText(current.panelMeta[panelKey(index, 'bottom')]),
            },
          })),
          character: {
            mode: draft.characterMode,
            label: draft.characterLabel,
            description: draft.characterDescription || draft.characterPrompt,
          },
          stylePrompt: draft.stylePrompt,
          credit: draft.credit,
          manualQa: draft.manualQa,
          model: ENDPOINTS.image.model,
          endpoint: ENDPOINTS.image.baseUrl,
          warnings: draft.warnings,
        }

        const entries: ZipEntry[] = []
        const files: string[] = []
        for (const index of imageIndexes) {
          const dataUrl = current.composed[index]
          if (!dataUrl) continue
          const blob = dataUrlToBlob(dataUrl)
          const path = `images/${imageFileName(index)}`
          entries.push({ path, data: new Uint8Array(await blob.arrayBuffer()) })
          files.push(path)
        }

        const contactSources = imageIndexes
          .map((index) => current.composed[index])
          .filter((value): value is string => Boolean(value))
        try {
          const sheet = await buildContactSheet(contactSources)
          const path = 'preview/contact.jpg'
          entries.push({ path, data: new Uint8Array(await sheet.blob.arrayBuffer()) })
          files.push(path)
        } catch (error) {
          packageData.warnings.push(`预览拼图生成失败：${messageOf(error)}`)
        }

        const textEntries: [string, string][] = [
          ['reports/source-analysis.md', buildSourceAnalysisMarkdown(packageData)],
          ['reports/qa-report.md', buildQaReportMarkdown(packageData)],
          ['reports/copy.md', buildCopyMarkdown(packageData)],
          ['reports/generation-record.md', buildGenerationRecordMarkdown(packageData)],
          ['prompts/style.txt', draft.stylePrompt],
          ['specs/layout-spec.json', buildLayoutSpecJson()],
        ]
        for (const prompt of prompts) {
          textEntries.push([`prompts/${panelFileStem(prompt.index, 'top')}.txt`, prompt.top])
          textEntries.push([`prompts/${panelFileStem(prompt.index, 'bottom')}.txt`, prompt.bottom])
        }
        for (const [path, data] of textEntries) {
          entries.push({ path, data })
          files.push(path)
        }

        const manifestPath = 'manifest.json'
        entries.push({ path: manifestPath, data: buildManifestJson(packageData, [...files, manifestPath]) })
        const zip = buildZip(entries)
        const filename = redrawPackageFilename(title, imageIndexes.length)
        downloadBlob(zip, filename)
        set({ exporting: false, statusMessage: `已导出 ${filename}` })
        useAppStore.getState().pushToast('success', `交付包已导出：${filename}`)
      } catch (error) {
        set({ exporting: false, error: messageOf(error) })
      }
    },

    clearError: () => set({ error: null }),
  }
})
