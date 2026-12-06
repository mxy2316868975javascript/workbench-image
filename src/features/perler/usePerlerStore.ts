/** 拼豆工作台状态：当前作品、参数、结果、自动保存和作品库动作。 */
import { create } from 'zustand'
import {
  createPerlerProject,
  deletePerlerProject,
  listPerlerProjects,
  loadPerlerProject,
  renamePerlerProject,
  savePerlerProject,
} from '@/lib/db/perlerRepo'
import type { PerlerProjectRecord } from '@/lib/db/types'
import { messageOf } from '@/lib/errors'
import {
  analyzePerlerDetail,
  computePerlerResult,
  DEFAULT_PERLER_CONFIG,
  decodePerlerBlob,
  normalizePerlerConfig,
  type PerlerConfig,
  type PerlerDetail,
  type PerlerResult,
  type PerlerView,
  type PerlerWorkImage,
  preparePerlerFile,
  renderThumbnail,
} from '@/lib/perler'
import { useAppStore } from '@/store/appStore'

const CURRENT_KEY = 'workbench-perler-current-v1'
const SAVE_DEBOUNCE = 600

export type PerlerStatus = 'idle' | 'restoring' | 'empty' | 'ready' | 'error'
export type PerlerSaveState = 'saved' | 'dirty' | 'saving' | 'error'
export type PerlerBusy = 'upload' | 'open' | null

interface PerlerStore {
  status: PerlerStatus
  busy: PerlerBusy
  project: PerlerProjectRecord | null
  config: PerlerConfig
  result: PerlerResult | null
  detail: PerlerDetail | null
  source: PerlerWorkImage | null
  fileName: string
  view: PerlerView
  split: number
  saveState: PerlerSaveState
  savedAt: number | null
  error: string | null
  libraryOpen: boolean
  exportOpen: boolean
  projects: PerlerProjectRecord[]
  projectsLoading: boolean
  init: () => Promise<void>
  upload: (file: File) => Promise<void>
  openProject: (id: string) => Promise<void>
  newProject: () => Promise<void>
  setProjectName: (name: string) => void
  updateConfig: (patch: Partial<PerlerConfig>) => void
  setView: (view: PerlerView) => void
  setSplit: (value: number) => void
  openLibrary: () => void
  closeLibrary: () => void
  refreshProjects: () => Promise<void>
  renameProject: (id: string, name: string) => Promise<void>
  removeProject: (id: string) => Promise<void>
  openExport: () => void
  closeExport: () => void
  flushSave: () => Promise<void>
  retrySave: () => void
  clearError: () => void
}

let initPromise: Promise<void> | null = null
let saveTimer: number | null = null
let saveChain: Promise<void> = Promise.resolve()
let disposed = false

function readCurrentId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

function writeCurrentId(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id)
    else localStorage.removeItem(CURRENT_KEY)
  } catch {
    /* 隐私模式下忽略 */
  }
}

function clearSaveTimer(): void {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
}

function baseName(fileName: string): string {
  const name = fileName.replace(/\.[^.]+$/, '').trim()
  return name || '未命名拼豆'
}

function summaryOf(result: PerlerResult | null): { colors: number; beads: number } | null {
  return result ? { colors: result.used.length, beads: result.total } : null
}

function recompute(source: PerlerWorkImage | null, config: PerlerConfig): PerlerResult | null {
  return source ? computePerlerResult(source.imageData, config) : null
}

export const usePerlerStore = create<PerlerStore>()((set, get) => {
  async function persistOnce(): Promise<void> {
    const state = get()
    if (!state.project) return
    set({ saveState: 'saving' })
    try {
      const latest = get()
      const project = latest.project
      if (!project) return
      const thumb = latest.result ? renderThumbnail(latest.result) : project.thumbDataUrl
      const saved = await savePerlerProject({
        ...project,
        config: latest.config,
        thumbDataUrl: thumb,
        summary: summaryOf(latest.result) ?? project.summary,
      })
      set((current) => ({
        // 保留输入框里正在编辑的名字，避免清空后被默认名覆盖
        project: current.project
          ? {
              ...current.project,
              updatedAt: saved.updatedAt,
              config: saved.config,
              thumbDataUrl: saved.thumbDataUrl,
              summary: saved.summary,
            }
          : saved,
        saveState: 'saved',
        savedAt: Date.now(),
        projects: [saved, ...current.projects.filter((item) => item.id !== saved.id)],
      }))
    } catch (error) {
      set({ saveState: 'error', error: messageOf(error) })
    }
  }

  function saveNow(): Promise<void> {
    clearSaveTimer()
    saveChain = saveChain.then(persistOnce, persistOnce)
    return saveChain
  }

  function scheduleSave(): void {
    clearSaveTimer()
    set({ saveState: 'dirty' })
    saveTimer = window.setTimeout(() => {
      saveTimer = null
      void saveNow()
    }, SAVE_DEBOUNCE)
  }

  async function clearWorkspace(): Promise<void> {
    clearSaveTimer()
    writeCurrentId(null)
    set({
      status: 'empty',
      busy: null,
      project: null,
      config: { ...DEFAULT_PERLER_CONFIG },
      result: null,
      detail: null,
      source: null,
      fileName: '',
      view: 'compare',
      split: 50,
      saveState: 'saved',
      savedAt: null,
      error: null,
    })
  }

  async function applyProject(id: string): Promise<void> {
    set({ busy: 'open', error: null })
    const loaded = await loadPerlerProject(id)
    if (!loaded) {
      writeCurrentId(null)
      await clearWorkspace()
      set({ error: '作品不存在或已被删除' })
      return
    }
    if (!loaded.source) {
      await clearWorkspace()
      set({ error: '作品原图缺失，请重新上传图片' })
      return
    }

    const source = await decodePerlerBlob(loaded.source.blob)
    const result = recompute(source, loaded.project.config)
    const detail = analyzePerlerDetail(source.imageData, loaded.project.config.cropScale)
    writeCurrentId(loaded.project.id)
    set({
      status: 'ready',
      busy: null,
      project: loaded.project,
      config: loaded.project.config,
      result,
      detail,
      source,
      fileName: loaded.source.fileName,
      view: 'compare',
      split: 50,
      saveState: 'saved',
      savedAt: loaded.project.updatedAt,
      error: null,
    })
  }

  return {
    status: 'idle',
    busy: null,
    project: null,
    config: { ...DEFAULT_PERLER_CONFIG },
    result: null,
    detail: null,
    source: null,
    fileName: '',
    view: 'compare',
    split: 50,
    saveState: 'saved',
    savedAt: null,
    error: null,
    libraryOpen: false,
    exportOpen: false,
    projects: [],
    projectsLoading: false,

    init: async () => {
      if (initPromise) return initPromise
      disposed = false
      initPromise = (async () => {
        set({ status: 'restoring' })
        const id = readCurrentId()
        if (!id) {
          set({ status: 'empty' })
          return
        }
        try {
          await applyProject(id)
        } catch (error) {
          writeCurrentId(null)
          set({
            status: 'empty',
            busy: null,
            error: `恢复上次作品失败：${messageOf(error)}`,
          })
        } finally {
          if (!disposed && get().status === 'restoring') set({ status: 'empty' })
        }
      })().catch((error) => {
        initPromise = null
        set({ status: 'error', busy: null, error: messageOf(error) })
      })
      return initPromise
    },

    upload: async (file) => {
      if (get().busy) return
      await get().flushSave()
      set({ busy: 'upload', error: null })
      try {
        const prepared = await preparePerlerFile(file)
        const current = normalizePerlerConfig(get().config)
        const detail = analyzePerlerDetail(prepared.work.imageData, current.cropScale)
        // 每次上传都是一件新作品，按这张图的细节重新推荐尺寸；用户随后仍可手动改
        const config = normalizePerlerConfig({
          ...current,
          grid: detail.recommendedGrid,
        })
        const result = recompute(prepared.work, config)
        const thumb = result ? renderThumbnail(result) : null
        const project = await createPerlerProject({
          name: baseName(prepared.fileName),
          config,
          source: {
            blob: prepared.blob,
            mime: prepared.mime,
            width: prepared.width,
            height: prepared.height,
            fileName: prepared.fileName,
          },
          thumbDataUrl: thumb,
          summary: summaryOf(result),
        })
        writeCurrentId(project.id)
        set((state) => ({
          status: 'ready',
          busy: null,
          project,
          config,
          result,
          detail,
          source: prepared.work,
          fileName: prepared.fileName,
          view: 'compare',
          split: 50,
          saveState: 'saved',
          savedAt: Date.now(),
          error: null,
          projects: [project, ...state.projects.filter((item) => item.id !== project.id)],
        }))
        if (config.grid !== current.grid) {
          useAppStore.getState().pushToast('success', `这张图细节较多，已按推荐改用 ${config.grid}×${config.grid}`)
        }
      } catch (error) {
        set((state) => ({
          busy: null,
          status: state.project ? 'ready' : 'empty',
          error: messageOf(error),
        }))
      }
    },

    openProject: async (id) => {
      set({ libraryOpen: false })
      if (get().project?.id === id && get().status === 'ready') return
      await get().flushSave()
      try {
        await applyProject(id)
      } catch (error) {
        set({ busy: null, error: `打开作品失败：${messageOf(error)}` })
      }
    },

    newProject: async () => {
      await get().flushSave()
      await clearWorkspace()
    },

    setProjectName: (name) => {
      const project = get().project
      if (!project) return
      set({ project: { ...project, name }, saveState: 'dirty' })
      scheduleSave()
    },

    updateConfig: (patch) => {
      const source = get().source
      const config = normalizePerlerConfig({ ...get().config, ...patch })
      const result = recompute(source, config)
      // 取景变化会改变对“需要多少格”的判断，其他参数不影响细节评估
      const detail =
        patch.cropScale !== undefined && source ? analyzePerlerDetail(source.imageData, config.cropScale) : get().detail
      set({ config, result, detail })
      if (get().project) scheduleSave()
    },

    setView: (view) => set({ view }),
    setSplit: (value) => set({ split: Math.max(0, Math.min(100, value)) }),

    openLibrary: () => {
      set({ libraryOpen: true })
      void get().refreshProjects()
    },
    closeLibrary: () => set({ libraryOpen: false }),

    refreshProjects: async () => {
      set({ projectsLoading: true })
      try {
        const projects = await listPerlerProjects()
        set({ projects, projectsLoading: false })
      } catch (error) {
        set({ projectsLoading: false, error: `读取作品库失败：${messageOf(error)}` })
      }
    },

    renameProject: async (id, name) => {
      await get().flushSave()
      try {
        const renamed = await renamePerlerProject(id, name)
        if (!renamed) return
        set((state) => ({
          projects: state.projects.map((item) => (item.id === id ? renamed : item)),
          project: state.project?.id === id ? renamed : state.project,
        }))
      } catch (error) {
        set({ error: `重命名失败：${messageOf(error)}` })
      }
    },

    removeProject: async (id) => {
      try {
        if (get().project?.id === id) {
          clearSaveTimer()
          await saveChain
        } else {
          await get().flushSave()
        }
        await deletePerlerProject(id)
        set((state) => ({ projects: state.projects.filter((item) => item.id !== id) }))
        if (get().project?.id === id) await clearWorkspace()
      } catch (error) {
        set({ error: `删除失败：${messageOf(error)}` })
      }
    },

    openExport: () => set({ exportOpen: true }),
    closeExport: () => set({ exportOpen: false }),

    flushSave: async () => {
      clearSaveTimer()
      if (get().project && get().saveState !== 'saved') await saveNow()
      else await saveChain
    },

    retrySave: () => {
      void saveNow()
    },

    clearError: () => set({ error: null }),
  }
})

/** 页面卸载或切走前把待保存的改动落库；进行中的保存继续完成。 */
export function disposePerlerStore(): void {
  disposed = true
  clearSaveTimer()
  if (usePerlerStore.getState().project) void usePerlerStore.getState().flushSave()
}
