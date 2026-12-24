/** 美甲工作台状态：项目读写、上传素材、批量出图、Canvas 合成与导出。 */

import { create } from 'zustand'
import { deleteNailImage, listNailImages, putNailImageDataUrl, saveNailSourceImage } from '@/lib/db/nailImages'
import { deleteNailProject, getNailProject, listNailProjects, saveNailProject } from '@/lib/db/nailRepo'
import type { NailImageRecord, NailProjectRecord } from '@/lib/db/types'
import { AppError, messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { prepareImageFile } from '@/lib/image-file'
import { analyzeNailDesign, applyNailAnalysis } from '@/lib/nail/analyze'
import { composeNailCard, isNailCompositeSlot } from '@/lib/nail/compose'
import { generateNailImage } from '@/lib/nail/generate'
import { createNailDraft, syncNailPlans } from '@/lib/nail/plan'
import type { NailCopy, NailDraft, NailMode, NailPlan, NailSlot, NailSpec } from '@/lib/nail/types'
import { downloadBlob } from '@/lib/zip'
import { useAppStore } from '@/store/appStore'
import { exportNailPackage } from './exportPackage'

const CURRENT_KEY = 'workbench-nail-current'

let runEpoch = 0
let saveTimer: number | null = null
let activeControllers: AbortController[] = []

export function currentNailDraftId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

function rememberCurrent(id: string): void {
  try {
    localStorage.setItem(CURRENT_KEY, id)
  } catch {
    // localStorage 不可用时不影响主流程
  }
}

function firstDesignDataUrl(draft: NailDraft, sourceDataUrls: Record<string, string>): string | null {
  for (const id of draft.designImageIds) {
    const value = sourceDataUrls[id]
    if (value) return value
  }
  return null
}

function handDataUrlOf(draft: NailDraft, sourceDataUrls: Record<string, string>): string | null {
  if (!draft.handImageId) return null
  return sourceDataUrls[draft.handImageId] ?? null
}

function upsertProject(projects: NailProjectRecord[], record: NailProjectRecord): NailProjectRecord[] {
  const others = projects.filter((item) => item.id !== record.id)
  return [record, ...others].sort((a, b) => b.updatedAt - a.updatedAt)
}

function patchPlanInDraft(draft: NailDraft, slot: NailSlot, patch: Partial<NailPlan>): NailDraft {
  return {
    ...draft,
    updatedAt: new Date().toISOString(),
    plans: draft.plans.map((plan) => (plan.slot === slot ? { ...plan, ...patch } : plan)),
  }
}

async function readProjectImages(project: NailProjectRecord): Promise<{
  records: NailImageRecord[]
  sourceDataUrls: Record<string, string>
  results: Record<string, string>
}> {
  const records = await listNailImages(project.id)
  const sourceDataUrls: Record<string, string> = {}
  const results: Record<string, string> = {}
  const doneSlots = new Set(project.draft.plans.filter((plan) => plan.status === 'done').map((plan) => plan.slot))
  for (const record of records) {
    if (record.kind === 'source') {
      sourceDataUrls[record.id] = await blobToDataUrl(record.blob)
    } else if (doneSlots.has(record.slot as NailSlot)) {
      results[record.slot] = await blobToDataUrl(record.blob)
    }
  }
  return { records, sourceDataUrls, results }
}

export interface NailWorkflowState {
  draft: NailDraft
  projects: NailProjectRecord[]
  sourceDataUrls: Record<string, string>
  results: Record<string, string>
  partials: Record<string, string>
  booted: boolean
  running: boolean
  analyzing: boolean
  exporting: boolean
  statusMessage: string | null
  error: string | null
  boot: () => Promise<void>
  newProject: (mode?: NailMode) => Promise<void>
  loadProject: (id: string) => Promise<void>
  deleteProject: (id: string) => Promise<void>
  saveCurrent: () => Promise<void>
  setMode: (mode: NailMode) => void
  updateDraft: (patch: Partial<NailDraft>) => void
  updateSpec: (patch: Partial<NailSpec>) => void
  updateCopy: (patch: Partial<NailCopy>) => void
  addSourceImage: (role: 'design' | 'hand', file: File) => Promise<void>
  removeSourceImage: (id: string) => Promise<void>
  analyzeDesign: () => Promise<void>
  togglePlanSelected: (slot: NailSlot) => void
  selectAllPlans: (selected: boolean) => void
  runBatch: (options?: { slots?: NailSlot[]; force?: boolean }) => Promise<void>
  generateSlot: (slot: NailSlot) => Promise<void>
  stop: () => void
  exportPackage: () => Promise<void>
  clearError: () => void
}

export const useNailWorkflow = create<NailWorkflowState>((set, get) => {
  const persistDraft = async (): Promise<boolean> => {
    try {
      const saved = await saveNailProject(get().draft)
      rememberCurrent(saved.id)
      set((state) => ({ projects: upsertProject(state.projects, saved) }))
      return true
    } catch (error) {
      set({ error: `保存失败：${messageOf(error)}` })
      return false
    }
  }

  const schedulePersist = (): void => {
    if (saveTimer !== null) window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => {
      saveTimer = null
      void persistDraft()
    }, 400)
  }

  const abortRunning = (): void => {
    for (const controller of activeControllers) controller.abort()
    activeControllers = []
  }

  const stop = (): void => {
    runEpoch += 1
    abortRunning()
    set((state) => ({
      running: false,
      statusMessage: null,
      partials: {},
      draft: {
        ...state.draft,
        plans: state.draft.plans.map((plan) =>
          plan.status === 'generating' ? { ...plan, status: 'pending', error: null } : plan,
        ),
      },
    }))
    schedulePersist()
  }

  const applyPlanPatch = (slot: NailSlot, patch: Partial<NailPlan>): void => {
    set((state) => ({ draft: patchPlanInDraft(state.draft, slot, patch) }))
  }

  const runPlan = async (
    plan: NailPlan,
    epoch: number,
    snapshot: NailDraft,
    controller: AbortController,
    sourceDataUrls: Record<string, string>,
    conceptDataUrl?: string,
  ): Promise<void> => {
    if (epoch !== runEpoch || get().draft.id !== snapshot.id) return
    const designDataUrl = firstDesignDataUrl(snapshot, sourceDataUrls) ?? conceptDataUrl
    const handDataUrl = handDataUrlOf(snapshot, sourceDataUrls)

    applyPlanPatch(plan.slot, { status: 'generating', error: null })
    set((state) => {
      const nextPartial = { ...state.partials }
      delete nextPartial[plan.slot]
      return { partials: nextPartial, statusMessage: `正在生成「${plan.title}」…` }
    })

    try {
      let dataUrl = ''
      if (plan.kind === 'composite') {
        if (!isNailCompositeSlot(plan.slot)) {
          throw new AppError({ kind: 'validation', message: `未知的合成卡槽位：${plan.slot}` })
        }
        const state = get()
        const thumbDataUrl =
          designDataUrl ??
          state.results.hero ??
          state.results['preview-full'] ??
          state.results['preview-close'] ??
          state.results.hand ??
          state.results.detail ??
          undefined
        dataUrl = await composeNailCard({
          draft: snapshot,
          slot: plan.slot,
          designDataUrl: thumbDataUrl,
          width: plan.width,
          height: plan.height,
        })
        await putNailImageDataUrl({
          projectId: snapshot.id,
          slot: plan.slot,
          kind: 'composite',
          dataUrl,
          width: plan.width,
          height: plan.height,
        })
      } else {
        const result = await generateNailImage({
          draft: snapshot,
          plan,
          designDataUrl: designDataUrl ?? undefined,
          handDataUrl: handDataUrl ?? undefined,
          signal: controller.signal,
          onPartial: (partial) => {
            if (epoch !== runEpoch || get().draft.id !== snapshot.id) return
            set((state) => ({ partials: { ...state.partials, [plan.slot]: partial } }))
          },
        })
        dataUrl = result.dataUrl
        await putNailImageDataUrl({
          projectId: snapshot.id,
          slot: plan.slot,
          kind: 'generated',
          dataUrl,
          width: plan.width,
          height: plan.height,
        })
      }

      if (epoch !== runEpoch || get().draft.id !== snapshot.id) return
      set((state) => ({
        results: { ...state.results, [plan.slot]: dataUrl },
        partials: (() => {
          const next = { ...state.partials }
          delete next[plan.slot]
          return next
        })(),
        draft: patchPlanInDraft(state.draft, plan.slot, { status: 'done', error: null }),
      }))
      schedulePersist()
    } catch (error) {
      if (error instanceof AppError && error.kind === 'aborted') return
      if (epoch !== runEpoch || get().draft.id !== snapshot.id) return
      const message = messageOf(error)
      applyPlanPatch(plan.slot, { status: 'error', error: message })
      set((state) => {
        const nextPartial = { ...state.partials }
        delete nextPartial[plan.slot]
        return { partials: nextPartial, error: `「${plan.title}」生成失败：${message}` }
      })
      schedulePersist()
    }
  }

  const runBatch: NailWorkflowState['runBatch'] = async (options) => {
    if (get().running) return
    const currentDraft = syncNailPlans(get().draft)
    set({ draft: currentDraft })
    const sourceDataUrls = get().sourceDataUrls
    const requested = new Set(options?.slots ?? [])
    const targets = currentDraft.plans.filter((plan) => {
      if (requested.size > 0) return requested.has(plan.slot)
      return options?.force === true || plan.status !== 'done'
    })
    if (targets.length === 0) {
      set({ statusMessage: '全部槽位已生成，可单张重新生成或直接导出' })
      return
    }

    runEpoch += 1
    const epoch = runEpoch
    abortRunning()
    const controller = new AbortController()
    activeControllers.push(controller)
    set({
      running: true,
      error: null,
      statusMessage: `准备生成 ${targets.length} 张图片…`,
      partials: {},
    })

    const uploadedDesign = firstDesignDataUrl(currentDraft, sourceDataUrls)
    const needsConcept = currentDraft.mode === 'listing' && !uploadedDesign
    let conceptDataUrl = needsConcept ? get().results.hero : undefined
    const queue = [...targets]
    const heroIndex = queue.findIndex((plan) => plan.slot === 'hero')
    if (needsConcept && heroIndex >= 0 && queue.length > 1) {
      const [heroPlan] = queue.splice(heroIndex, 1)
      if (heroPlan) {
        await runPlan(heroPlan, epoch, currentDraft, controller, sourceDataUrls)
        conceptDataUrl = get().results.hero ?? conceptDataUrl
      }
    }
    const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
      while (queue.length > 0) {
        if (epoch !== runEpoch || get().draft.id !== currentDraft.id) return
        const plan = queue.shift()
        if (!plan) continue
        await runPlan(plan, epoch, currentDraft, controller, sourceDataUrls, conceptDataUrl)
      }
    })
    await Promise.all(workers)
    activeControllers = activeControllers.filter((item) => item !== controller)
    if (epoch === runEpoch && get().draft.id === currentDraft.id) {
      const failed = get().draft.plans.some(
        (plan) => targets.some((target) => target.slot === plan.slot) && plan.status === 'error',
      )
      set({
        running: false,
        statusMessage: failed ? '生成结束，有槽位失败，可重试' : '生成完成，可检查图片后导出',
        partials: {},
      })
      await persistDraft()
    }
  }

  return {
    draft: createNailDraft('listing'),
    projects: [],
    sourceDataUrls: {},
    results: {},
    partials: {},
    booted: false,
    running: false,
    analyzing: false,
    exporting: false,
    statusMessage: null,
    error: null,

    boot: async () => {
      if (get().booted) return
      set({ booted: true })
      try {
        const projects = await listNailProjects()
        set({ projects })
        const storedId = currentNailDraftId()
        const candidate = storedId ? projects.find((item) => item.id === storedId) : projects[0]
        if (candidate) {
          await get().loadProject(candidate.id)
          return
        }
        await get().newProject('listing')
      } catch (error) {
        set({ error: `读取美甲项目失败：${messageOf(error)}` })
      }
    },

    newProject: async (mode = 'listing') => {
      if (get().running) return
      runEpoch += 1
      abortRunning()
      const draft = createNailDraft(mode)
      set({
        draft,
        sourceDataUrls: {},
        results: {},
        partials: {},
        running: false,
        error: null,
        statusMessage: null,
      })
      await persistDraft()
    },

    loadProject: async (id) => {
      if (get().running) return
      runEpoch += 1
      abortRunning()
      const project = await getNailProject(id)
      if (!project) {
        set({ error: '项目不存在或已删除' })
        return
      }
      try {
        const { sourceDataUrls, results } = await readProjectImages(project)
        set({
          draft: project.draft,
          sourceDataUrls,
          results,
          error: null,
          statusMessage: null,
          partials: {},
        })
        rememberCurrent(project.id)
      } catch (error) {
        set({ error: `读取项目图片失败：${messageOf(error)}` })
      }
    },

    deleteProject: async (id) => {
      if (get().running) return
      try {
        await deleteNailProject(id)
        const projects = get().projects.filter((item) => item.id !== id)
        set({ projects })
        if (get().draft.id === id) {
          if (projects[0]) await get().loadProject(projects[0].id)
          else await get().newProject('listing')
        }
      } catch (error) {
        set({ error: `删除项目失败：${messageOf(error)}` })
      }
    },

    saveCurrent: async () => {
      await persistDraft()
    },

    setMode: (mode) => {
      if (get().running) return
      const current = get().draft
      if (current.mode === mode) return
      const next = syncNailPlans({
        ...current,
        mode,
        plans: [],
        updatedAt: new Date().toISOString(),
      })
      set({ draft: next, results: {}, partials: {}, error: null, statusMessage: null })
      schedulePersist()
    },

    updateDraft: (patch) => {
      const current = get().draft
      const next = syncNailPlans({
        ...current,
        ...patch,
        updatedAt: new Date().toISOString(),
      })
      set({ draft: next })
      schedulePersist()
    },

    updateSpec: (patch) => {
      const current = get().draft
      get().updateDraft({ spec: { ...current.spec, ...patch } })
    },

    updateCopy: (patch) => {
      const current = get().draft
      get().updateDraft({ copy: { ...current.copy, ...patch } })
    },

    addSourceImage: async (role, file) => {
      if (get().running) return
      const draft = get().draft
      if (role === 'design' && draft.designImageIds.length >= 3) {
        set({ error: '设计图最多上传 3 张' })
        return
      }
      if (role === 'hand' && draft.mode !== 'preview') {
        set({ error: '只有定制预览模式需要手部照片' })
        return
      }
      try {
        const prepared = await prepareImageFile(file, { maxEdge: 1536 })
        await saveNailSourceImage({
          id: prepared.id,
          projectId: draft.id,
          role,
          blob: prepared.blob,
          mime: prepared.mime,
          width: prepared.width,
          height: prepared.height,
        })
        const dataUrl = await blobToDataUrl(prepared.blob)
        const nextSourceDataUrls = { ...get().sourceDataUrls, [prepared.id]: dataUrl }
        let nextDraft = get().draft
        let removedHandId: string | null = null
        if (role === 'hand' && nextDraft.handImageId) {
          removedHandId = nextDraft.handImageId
          delete nextSourceDataUrls[removedHandId]
          await deleteNailImage(removedHandId)
        }
        const sourceSizes = {
          ...nextDraft.sourceSizes,
          [prepared.id]: { width: prepared.width, height: prepared.height },
        }
        if (removedHandId) delete sourceSizes[removedHandId]
        nextDraft = syncNailPlans({
          ...nextDraft,
          designImageIds: role === 'design' ? [...nextDraft.designImageIds, prepared.id] : nextDraft.designImageIds,
          handImageId: role === 'hand' ? prepared.id : nextDraft.handImageId,
          sourceSizes,
          updatedAt: new Date().toISOString(),
        })
        set({
          draft: nextDraft,
          sourceDataUrls: nextSourceDataUrls,
          error: null,
        })
        await persistDraft()
      } catch (error) {
        set({ error: `上传图片失败：${messageOf(error)}` })
      }
    },

    removeSourceImage: async (id) => {
      if (get().running) return
      const current = get().draft
      const isDesign = current.designImageIds.includes(id)
      const isHand = current.handImageId === id
      if (!isDesign && !isHand) return
      try {
        await deleteNailImage(id)
      } catch {
        // 即使删除存储失败，也从当前界面移除
      }
      const sourceDataUrls = { ...get().sourceDataUrls }
      delete sourceDataUrls[id]
      const sourceSizes = { ...current.sourceSizes }
      delete sourceSizes[id]
      const designImageIds = isDesign ? current.designImageIds.filter((item) => item !== id) : current.designImageIds
      const handImageId = isHand ? null : current.handImageId
      let next = syncNailPlans({
        ...current,
        designImageIds,
        handImageId,
        sourceSizes,
        updatedAt: new Date().toISOString(),
      })
      const resetSlots = new Set<NailSlot>()
      if (isDesign) {
        for (const plan of next.plans) resetSlots.add(plan.slot)
      } else if (isHand) {
        for (const plan of next.plans) {
          if (plan.slot === 'preview-full' || plan.slot === 'preview-close') resetSlots.add(plan.slot)
        }
      }
      next = {
        ...next,
        plans: next.plans.map((plan) =>
          resetSlots.has(plan.slot) ? { ...plan, status: 'pending', error: null } : plan,
        ),
      }
      const results = { ...get().results }
      for (const slot of resetSlots) delete results[slot]
      set({ draft: next, sourceDataUrls, results, error: null })
      await persistDraft()
    },

    analyzeDesign: async () => {
      if (get().analyzing || get().running) return
      const draft = get().draft
      const images = draft.designImageIds
        .map((id) => get().sourceDataUrls[id])
        .filter((item): item is string => Boolean(item))
      if (images.length === 0) {
        set({ error: '请先上传至少一张设计图' })
        return
      }
      set({ analyzing: true, error: null, statusMessage: '正在读取款式…' })
      try {
        const analysis = await analyzeNailDesign({ images, notes: draft.spec.notes })
        const current = get().draft
        if (current.id !== draft.id) return
        const spec = applyNailAnalysis(current.spec, analysis)
        const copy: NailCopy = {
          ...current.copy,
          title: current.copy.title.trim() || analysis.title,
          tags: current.copy.tags.length > 0 ? current.copy.tags : analysis.tags,
        }
        const next = syncNailPlans({
          ...current,
          spec,
          copy,
          designPrompt: current.designPrompt.trim() || analysis.notes,
          updatedAt: new Date().toISOString(),
        })
        set({ draft: next, statusMessage: '款式读取完成，可继续修改规格', error: null })
        useAppStore.getState().pushToast('success', '已读取款式信息')
        await persistDraft()
      } catch (error) {
        set({ error: `读取款式失败：${messageOf(error)}`, statusMessage: null })
      } finally {
        set({ analyzing: false })
      }
    },

    togglePlanSelected: (slot) => {
      const current = get().draft
      const next = {
        ...current,
        updatedAt: new Date().toISOString(),
        plans: current.plans.map((plan) => (plan.slot === slot ? { ...plan, selected: !plan.selected } : plan)),
      }
      set({ draft: next })
      schedulePersist()
    },

    selectAllPlans: (selected) => {
      const current = get().draft
      set({
        draft: {
          ...current,
          updatedAt: new Date().toISOString(),
          plans: current.plans.map((plan) => ({ ...plan, selected })),
        },
      })
      schedulePersist()
    },

    runBatch,

    generateSlot: async (slot) => {
      await get().runBatch({ slots: [slot] })
    },

    stop,

    exportPackage: async () => {
      if (get().exporting || get().running) return
      set({ exporting: true, error: null })
      try {
        const result = await exportNailPackage(get().draft)
        downloadBlob(result.blob, result.filename)
        set({ statusMessage: `已导出 ${result.exported} 张图片` })
        useAppStore.getState().pushToast('success', `已导出 ${result.exported} 张图片`)
      } catch (error) {
        set({ error: `导出失败：${messageOf(error)}` })
      } finally {
        set({ exporting: false })
      }
    },

    clearError: () => set({ error: null }),
  }
})
