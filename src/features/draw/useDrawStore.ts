/** 独立生图状态：表单、参考图、生成历史与历史回填。 */

import { create } from 'zustand'
import {
  clearDrawGenerations,
  deleteDrawGeneration,
  getDrawGeneration,
  listDrawGenerations,
  pruneDrawGenerations,
  saveDrawGeneration,
} from '@/lib/db/drawRepo'
import { isQuotaExceeded } from '@/lib/db/storage'
import type { DrawGenerationRecord, DrawImageRecord } from '@/lib/db/types'
import {
  createDrawParams,
  DEFAULT_DRAW_FORM,
  type DrawForm,
  type DrawReference,
  MAX_DRAW_REFERENCES,
  normalizeDrawForm,
} from '@/lib/draw/types'
import { messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { createImageThumbDataUrl, imageSourceToBlob, readImageSize } from '@/lib/image-source'
import { useAppStore } from '@/store/appStore'

const FORM_KEY = 'workbench-draw-form-v1'
const HISTORY_KEEP = 24

export interface DrawSelectedImage {
  id: string
  url: string
  width: number
  height: number
}

export interface DrawSelectedReference {
  id: string
  url: string
  blob: Blob
  width: number
  height: number
}

export interface DrawSelectedView {
  generation: DrawGenerationRecord
  images: DrawSelectedImage[]
  references: DrawSelectedReference[]
}

export interface SaveDrawGenerationInput {
  form: DrawForm
  model: string
  elapsedMs: number | null
  references: DrawReference[]
  /** data URL 或 http(s) 图片地址 */
  sources: string[]
}

interface DrawState {
  form: DrawForm
  references: DrawReference[]
  history: DrawGenerationRecord[]
  historyLoading: boolean
  selected: DrawSelectedView | null
  selectedLoading: boolean
  saving: boolean
  error: string | null
  initialized: boolean
  init: () => Promise<void>
  setForm: (patch: Partial<DrawForm>) => void
  addReferences: (references: DrawReference[]) => void
  addReferenceFromSource: (input: { source: string; name?: string }) => Promise<boolean>
  removeReference: (id: string) => void
  clearReferences: () => void
  saveGeneration: (input: SaveDrawGenerationInput) => Promise<boolean>
  refreshHistory: () => Promise<void>
  loadGeneration: (id: string) => Promise<boolean>
  reuseGeneration: (id: string) => Promise<boolean>
  continueFromGeneration: (id: string) => Promise<boolean>
  deleteGeneration: (id: string) => Promise<void>
  clearHistory: () => Promise<void>
  clearSelection: () => void
  clearError: () => void
  dispose: () => void
}

let initPromise: Promise<void> | null = null
let formTimer: ReturnType<typeof setTimeout> | null = null

function readStoredForm(): DrawForm {
  try {
    const raw = localStorage.getItem(FORM_KEY)
    return raw ? normalizeDrawForm(JSON.parse(raw)) : DEFAULT_DRAW_FORM
  } catch {
    return DEFAULT_DRAW_FORM
  }
}

function scheduleFormSave(form: DrawForm): void {
  if (formTimer) clearTimeout(formTimer)
  formTimer = setTimeout(() => {
    try {
      localStorage.setItem(FORM_KEY, JSON.stringify(form))
    } catch {
      // 隐私模式下 localStorage 可能不可写，表单仍可正常使用。
    }
  }, 300)
}

function revokeSelected(selected: DrawSelectedView | null): void {
  for (const image of selected?.images ?? []) URL.revokeObjectURL(image.url)
  for (const reference of selected?.references ?? []) URL.revokeObjectURL(reference.url)
}

async function referenceFromBlob(blob: Blob, name: string, width: number, height: number): Promise<DrawReference> {
  return {
    id: crypto.randomUUID(),
    name,
    blob,
    dataUrl: await blobToDataUrl(blob),
    width,
    height,
  }
}

async function referenceFromSource(source: string, name: string): Promise<DrawReference> {
  const blob = await imageSourceToBlob(source)
  const size = await readImageSize(blob).catch(() => ({ width: 0, height: 0 }))
  return referenceFromBlob(blob, name, size.width, size.height)
}

function buildImageRecord(
  generationId: string,
  kind: DrawImageRecord['kind'],
  blob: Blob,
  size: { width: number; height: number },
  createdAt: number,
): DrawImageRecord {
  return {
    id: crypto.randomUUID(),
    generationId,
    kind,
    blob,
    mime: blob.type || 'image/png',
    width: size.width,
    height: size.height,
    createdAt,
  }
}

export const useDrawStore = create<DrawState>((set, get) => ({
  form: DEFAULT_DRAW_FORM,
  references: [],
  history: [],
  historyLoading: false,
  selected: null,
  selectedLoading: false,
  saving: false,
  error: null,
  initialized: false,

  init: async () => {
    if (initPromise) return initPromise
    initPromise = (async () => {
      if (!get().initialized) {
        set({ form: readStoredForm(), initialized: true })
      }
      if (get().history.length === 0) await get().refreshHistory()
      if (!get().selected) {
        const latest = get().history[0]
        if (latest) await get().loadGeneration(latest.id)
      }
    })().finally(() => {
      initPromise = null
    })
    return initPromise
  },

  setForm: (patch) => {
    const form = normalizeDrawForm({ ...get().form, ...patch })
    set({ form, error: null })
    scheduleFormSave(form)
  },

  addReferences: (references) => {
    if (references.length === 0) return
    set((state) => ({
      references: [...state.references, ...references].slice(0, MAX_DRAW_REFERENCES),
      error: null,
    }))
  },

  addReferenceFromSource: async ({ source, name }) => {
    try {
      const reference = await referenceFromSource(source, name?.trim() || `生成结果 ${get().references.length + 1}`)
      const previous = get().references
      set({ references: [reference, ...previous].slice(0, MAX_DRAW_REFERENCES), error: null })
      useAppStore
        .getState()
        .pushToast(
          'success',
          previous.length >= MAX_DRAW_REFERENCES
            ? '已加入参考图，并替换最早的一张'
            : '已加入参考图，可修改提示词后继续生成',
        )
      return true
    } catch (error) {
      const message = `加入参考图失败：${messageOf(error)}`
      set({ error: message })
      useAppStore.getState().pushToast('error', message)
      return false
    }
  },

  removeReference: (id) => {
    set((state) => ({ references: state.references.filter((reference) => reference.id !== id) }))
  },

  clearReferences: () => set({ references: [] }),

  saveGeneration: async (input) => {
    const form = normalizeDrawForm(input.form)
    const prompt = form.prompt.trim()
    if (!prompt) {
      set({ error: '提示词为空，无法保存历史' })
      return false
    }
    if (input.sources.length === 0) {
      set({ error: '没有可保存的图片' })
      return false
    }

    set({ saving: true, error: null })
    try {
      const generationId = crypto.randomUUID()
      const now = Date.now()
      const images: DrawImageRecord[] = []
      const failures: string[] = []

      for (const [index, source] of input.sources.entries()) {
        try {
          const blob = await imageSourceToBlob(source)
          const size = await readImageSize(blob).catch(() => ({ width: 0, height: 0 }))
          images.push(buildImageRecord(generationId, 'result', blob, size, now + index))
        } catch (error) {
          failures.push(messageOf(error))
        }
      }

      if (images.length === 0) {
        throw new Error(failures[0] ?? '图片写入失败')
      }

      const references = input.references.map((reference, index) =>
        buildImageRecord(
          generationId,
          'reference',
          reference.blob,
          { width: reference.width, height: reference.height },
          now + index,
        ),
      )
      const coverThumb = images[0] ? await createImageThumbDataUrl(images[0].blob) : null
      const record: DrawGenerationRecord = {
        id: generationId,
        model: input.model.trim(),
        prompt,
        negativePrompt: form.negativePrompt.trim(),
        seed: form.seedMode === 'fixed' ? form.seed : null,
        params: createDrawParams(form),
        coverThumb,
        imageIds: images.map((image) => image.id),
        referenceIds: references.map((reference) => reference.id),
        elapsedMs: input.elapsedMs,
        createdAt: now,
      }

      await saveDrawGeneration(record, [...images, ...references])
      await pruneDrawGenerations(HISTORY_KEEP)
      await get().refreshHistory()

      if (failures.length > 0) {
        useAppStore
          .getState()
          .pushToast('error', `已保存 ${images.length} 张，${failures.length} 张失败：${failures[0]}`)
      } else {
        useAppStore.getState().pushToast('success', `已保存 ${images.length} 张到历史`)
      }
      return true
    } catch (error) {
      const message = isQuotaExceeded(error)
        ? '本机存储空间不足，图片未保存；请清理历史后再试。'
        : `保存生图历史失败：${messageOf(error)}`
      set({ error: message })
      useAppStore.getState().pushToast('error', message)
      return false
    } finally {
      set({ saving: false })
    }
  },

  refreshHistory: async () => {
    set({ historyLoading: true })
    try {
      const history = await listDrawGenerations(HISTORY_KEEP)
      set({ history, historyLoading: false })
    } catch (error) {
      set({ historyLoading: false, error: `读取生图历史失败：${messageOf(error)}` })
    }
  },

  loadGeneration: async (id) => {
    set({ selectedLoading: true, error: null })
    try {
      const detail = await getDrawGeneration(id)
      if (!detail) {
        set({ selectedLoading: false })
        useAppStore.getState().pushToast('error', '历史记录不存在或已被删除')
        return false
      }

      const selected: DrawSelectedView = {
        generation: detail.generation,
        images: detail.images.map((image) => ({
          id: image.id,
          url: URL.createObjectURL(image.blob),
          width: image.width,
          height: image.height,
        })),
        references: detail.references.map((reference) => ({
          id: reference.id,
          url: URL.createObjectURL(reference.blob),
          blob: reference.blob,
          width: reference.width,
          height: reference.height,
        })),
      }
      revokeSelected(get().selected)
      set({ selected, selectedLoading: false })
      return true
    } catch (error) {
      set({ selectedLoading: false, error: `读取历史图片失败：${messageOf(error)}` })
      return false
    }
  },

  reuseGeneration: async (id) => {
    try {
      const detail = await getDrawGeneration(id)
      if (!detail) {
        useAppStore.getState().pushToast('error', '历史记录不存在或已被删除')
        return false
      }

      const references: DrawReference[] = []
      for (const [index, reference] of detail.references.entries()) {
        references.push({
          id: reference.id,
          name: `参考图 ${index + 1}`,
          blob: reference.blob,
          dataUrl: await blobToDataUrl(reference.blob),
          width: reference.width,
          height: reference.height,
        })
      }

      const form = normalizeDrawForm({
        prompt: detail.generation.prompt,
        negativePrompt: detail.generation.negativePrompt,
        ...detail.generation.params,
        seed: detail.generation.seed,
      })
      set({ form, references, error: null })
      scheduleFormSave(form)
      useAppStore.getState().pushToast('success', '已回填提示词、参数和参考图')
      return true
    } catch (error) {
      set({ error: `回填历史参数失败：${messageOf(error)}` })
      return false
    }
  },

  continueFromGeneration: async (id) => {
    try {
      const detail = await getDrawGeneration(id)
      const first = detail?.images[0]
      if (!detail || !first) {
        useAppStore.getState().pushToast('error', '这条历史没有可用图片')
        return false
      }

      const reference = await referenceFromBlob(first.blob, '上次生成结果', first.width, first.height)
      const form = normalizeDrawForm({
        prompt: detail.generation.prompt,
        negativePrompt: detail.generation.negativePrompt,
        ...detail.generation.params,
        seed: detail.generation.seed,
      })
      set({ form, references: [reference], error: null })
      scheduleFormSave(form)
      useAppStore.getState().pushToast('success', '已基于上次结果继续，可修改提示词后生成')
      return true
    } catch (error) {
      const message = `基于历史结果继续失败：${messageOf(error)}`
      set({ error: message })
      useAppStore.getState().pushToast('error', message)
      return false
    }
  },

  deleteGeneration: async (id) => {
    try {
      if (get().selected?.generation.id === id) {
        revokeSelected(get().selected)
        set({ selected: null })
      }
      await deleteDrawGeneration(id)
      await get().refreshHistory()
      useAppStore.getState().pushToast('success', '已删除该条历史')
    } catch (error) {
      const message = `删除历史失败：${messageOf(error)}`
      set({ error: message })
      useAppStore.getState().pushToast('error', message)
    }
  },

  clearHistory: async () => {
    try {
      revokeSelected(get().selected)
      set({ selected: null })
      await clearDrawGenerations()
      set({ history: [] })
      useAppStore.getState().pushToast('success', '已清空生图历史')
    } catch (error) {
      const message = `清空历史失败：${messageOf(error)}`
      set({ error: message })
      useAppStore.getState().pushToast('error', message)
    }
  },

  clearSelection: () => {
    revokeSelected(get().selected)
    set({ selected: null })
  },

  clearError: () => set({ error: null }),

  dispose: () => {
    if (formTimer) {
      clearTimeout(formTimer)
      formTimer = null
    }
    try {
      localStorage.setItem(FORM_KEY, JSON.stringify(get().form))
    } catch {
      // 隐私模式下写入失败不影响页面卸载。
    }
    revokeSelected(get().selected)
    set({ selected: null, selectedLoading: false })
  },
}))
