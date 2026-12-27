/** 美甲工作台状态：项目读写、上传素材、批量出图、Canvas 合成与导出。 */

import { create } from 'zustand'
import { deleteNailImage, listNailImages, putNailImageDataUrl, saveNailSourceImage } from '@/lib/db/nailImages'
import { listUsedRecipeCodes } from '@/lib/db/nailRecipeHistory'
import {
  deleteNailProject,
  getNailProject,
  listNailProjects,
  saveNailBatchProjects,
  saveNailProject,
} from '@/lib/db/nailRepo'
import type { NailImageRecord, NailProjectRecord } from '@/lib/db/types'
import { AppError, messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { prepareImageFile } from '@/lib/image-file'
import { analysisSnapshot, analyzeNailDesign, applyNailAnalysisIfCurrent } from '@/lib/nail/analyze'
import { batchProjects, buildNailBatchDrafts, type NailBatchCreateOptions } from '@/lib/nail/batch'
import { composeNailCard, isNailCompositeSlot } from '@/lib/nail/compose'
import { applyConceptToSpec, generateNailConcept, generateNailConcepts } from '@/lib/nail/concept'
import { generateNailImage } from '@/lib/nail/generate'
import { createNailDraft, resetNailSlots, sourceDependentSlots, syncNailPlans } from '@/lib/nail/plan'
import { DEFAULT_NAIL_SPEC } from '@/lib/nail/presets'
import { prepareAndSaveSourceImage } from '@/lib/nail/sourceImage'
import type { NailCopy, NailDraft, NailMode, NailPlan, NailSlot, NailSpec } from '@/lib/nail/types'
import { downloadBlob } from '@/lib/zip'
import { useAppStore } from '@/store/appStore'
import { exportNailBatchPackage, exportNailPackage } from './exportPackage'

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

export interface NailBatchProgress {
  batchId: string
  batchName: string
  /** 当前正在生成第几款，从 1 开始；0 表示准备中 */
  current: number
  total: number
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
  creating: boolean
  exporting: boolean
  batchProgress: NailBatchProgress | null
  statusMessage: string | null
  error: string | null
  /** 最近一次失败操作的重试入口；错误关闭或新操作开始时清空 */
  retryAction: (() => Promise<void>) | null
  boot: () => Promise<void>
  newProject: (mode?: NailMode) => Promise<void>
  newProjectWithDefaults: (mode?: NailMode) => Promise<boolean>
  createBatch: (options: NailBatchCreateOptions) => Promise<boolean>
  runBatchGroup: (
    batchId: string,
    options?: { force?: boolean; slots?: NailSlot[]; onlyFailed?: boolean },
  ) => Promise<void>
  exportBatchPackage: (batchId?: string) => Promise<void>
  clearConcept: () => void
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
  runBatch: (options?: { slots?: NailSlot[]; force?: boolean; onlyFailed?: boolean }) => Promise<void>
  generateSlot: (slot: NailSlot) => Promise<void>
  stop: () => void
  exportPackage: () => Promise<void>
  retryLast: () => Promise<void>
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
      set({
        error: `保存失败：${messageOf(error)}`,
        retryAction: async () => {
          await persistDraft()
        },
      })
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

  const cancelScheduledPersist = (): void => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer)
      saveTimer = null
    }
  }

  /** 切换项目或建批次前，先把防抖中的当前草稿落盘，避免定时器把新草稿当成旧草稿保存。 */
  const flushScheduledPersist = async (): Promise<void> => {
    if (saveTimer === null) return
    cancelScheduledPersist()
    await persistDraft()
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
      batchProgress: null,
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

  const runDraftSlots = async (options?: {
    slots?: NailSlot[]
    force?: boolean
    onlyFailed?: boolean
  }): Promise<{ targetCount: number; failed: boolean }> => {
    const currentDraft = syncNailPlans(get().draft)
    set({ draft: currentDraft })
    const sourceDataUrls = get().sourceDataUrls
    const requested = new Set(options?.slots ?? [])
    const targets = currentDraft.plans.filter((plan) => {
      if (requested.size > 0) {
        if (options?.onlyFailed === true && plan.status !== 'error') return false
        return requested.has(plan.slot)
      }
      if (options?.onlyFailed === true) return plan.status === 'error'
      return options?.force === true || plan.status !== 'done'
    })
    if (targets.length === 0) return { targetCount: 0, failed: false }

    const epoch = runEpoch
    const controller = new AbortController()
    activeControllers.push(controller)
    set({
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
    if (epoch === runEpoch && get().draft.id === currentDraft.id) {
      const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
        while (queue.length > 0) {
          if (epoch !== runEpoch || get().draft.id !== currentDraft.id) return
          const plan = queue.shift()
          if (!plan) continue
          await runPlan(plan, epoch, currentDraft, controller, sourceDataUrls, conceptDataUrl)
        }
      })
      await Promise.all(workers)
    }
    activeControllers = activeControllers.filter((item) => item !== controller)
    if (epoch !== runEpoch || get().draft.id !== currentDraft.id) {
      return { targetCount: targets.length, failed: false }
    }
    const failed = get().draft.plans.some(
      (plan) => targets.some((target) => target.slot === plan.slot) && plan.status === 'error',
    )
    return { targetCount: targets.length, failed }
  }

  const runBatch: NailWorkflowState['runBatch'] = async (options) => {
    if (get().running) return
    abortRunning()
    runEpoch += 1
    const epoch = runEpoch
    set({ running: true, error: null, retryAction: null, partials: {}, batchProgress: null })
    const result = await runDraftSlots(options)
    if (epoch !== runEpoch) return
    const failedSlots = get()
      .draft.plans.filter((plan) => plan.status === 'error')
      .map((plan) => plan.slot)
    set({
      running: false,
      statusMessage:
        result.targetCount === 0
          ? '全部槽位已生成，可单张重新生成或直接导出'
          : result.failed
            ? `生成结束，${failedSlots.length} 张失败，可一键重试`
            : '生成完成，可检查图片后导出',
      partials: {},
      retryAction:
        failedSlots.length > 0
          ? async () => {
              await get().runBatch({ slots: failedSlots })
            }
          : null,
    })
    await persistDraft()
  }

  const runBatchGroupInternal = async (
    batchId: string,
    options?: { force?: boolean; slots?: NailSlot[]; onlyFailed?: boolean },
  ): Promise<void> => {
    const children = batchProjects(get().projects, batchId)
    if (children.length === 0) {
      set({ error: '批次不存在或已删除' })
      return
    }
    const batchName = children[0]?.draft.batch?.name ?? 'Nail Collection'
    cancelScheduledPersist()
    set({
      running: true,
      error: null,
      retryAction: null,
      partials: {},
      batchProgress: { batchId, batchName, current: 0, total: children.length },
    })
    await persistDraft()
    let failedAny = false
    let loadError: string | null = null
    for (let index = 0; index < children.length; index += 1) {
      if (!get().running) break
      const child = children[index] as NailProjectRecord
      let project: NailProjectRecord | null
      try {
        project = await getNailProject(child.id)
      } catch (error) {
        loadError = `读取第 ${index + 1} 款失败：${messageOf(error)}`
        set({ error: loadError })
        continue
      }
      if (!project) continue
      let images: { sourceDataUrls: Record<string, string>; results: Record<string, string> }
      try {
        images = await readProjectImages(project)
      } catch (error) {
        loadError = `读取第 ${index + 1} 款图片失败：${messageOf(error)}`
        set({ error: loadError })
        continue
      }
      cancelScheduledPersist()
      runEpoch += 1
      const childEpoch = runEpoch
      set({
        draft: project.draft,
        sourceDataUrls: images.sourceDataUrls,
        results: images.results,
        partials: {},
        batchProgress: { batchId, batchName, current: index + 1, total: children.length },
        error: null,
      })
      rememberCurrent(project.id)
      const result = await runDraftSlots({
        force: options?.force,
        slots: options?.slots,
        onlyFailed: options?.onlyFailed,
      })
      if (result.failed) failedAny = true
      if (runEpoch !== childEpoch) break
      cancelScheduledPersist()
      await persistDraft()
    }
    if (!get().running) return
    const failedSlots = Array.from(
      new Set(
        batchProjects(get().projects, batchId).flatMap((project) =>
          project.draft.plans.filter((plan) => plan.status === 'error').map((plan) => plan.slot),
        ),
      ),
    )
    const first = children[0] as NailProjectRecord
    try {
      const project = await getNailProject(first.id)
      if (project) {
        const images = await readProjectImages(project)
        runEpoch += 1
        set({
          draft: project.draft,
          sourceDataUrls: images.sourceDataUrls,
          results: images.results,
          partials: {},
          batchProgress: null,
          error: loadError,
          statusMessage:
            failedAny || loadError
              ? `整批生成结束：共 ${children.length} 款，有槽位失败，可一键重试`
              : `整批生成完成：共 ${children.length} 款`,
          retryAction: loadError
            ? async () => {
                await get().runBatchGroup(batchId, options)
              }
            : failedSlots.length > 0
              ? async () => {
                  await get().runBatchGroup(batchId, { slots: failedSlots })
                }
              : null,
        })
        rememberCurrent(project.id)
      }
    } catch (error) {
      set({
        error: `整批生成后读取第 1 款失败：${messageOf(error)}`,
        retryAction: async () => {
          await get().runBatchGroup(batchId, options)
        },
      })
    }
    set({ running: false })
  }

  const runBatchGroup: NailWorkflowState['runBatchGroup'] = async (batchId, options) => {
    if (get().running) return
    abortRunning()
    await runBatchGroupInternal(batchId, options)
  }

  const createBatch: NailWorkflowState['createBatch'] = async (options) => {
    if (get().running || get().creating) return false
    await flushScheduledPersist()
    abortRunning()
    runEpoch += 1
    const epoch = runEpoch
    const controller = new AbortController()
    activeControllers.push(controller)
    const count = Math.max(1, Math.min(10, Math.floor(options.count) || 5))
    set({
      creating: true,
      error: null,
      retryAction: null,
      statusMessage: `AI 正在构思 ${count} 款设计…`,
      batchProgress: null,
    })
    try {
      const usedCodes = new Set(await listUsedRecipeCodes())
      for (const project of get().projects) {
        if (project.draft.concept) usedCodes.add(project.draft.concept.code)
      }
      const locked =
        options.spec?.shape && options.spec?.length && options.spec?.sizeSystem
          ? {
              shape: options.spec.shape,
              length: options.spec.length,
              sizeSystem: options.spec.sizeSystem,
            }
          : undefined
      const concepts = await generateNailConcepts({
        count,
        mode: 'listing',
        platform: options.platform,
        locked,
        usedCodes,
        signal: controller.signal,
      })
      if (epoch !== runEpoch) return false
      const { batch, drafts } = buildNailBatchDrafts({
        name: options.name,
        concepts,
        platform: options.platform,
        spec: options.spec,
        brand: options.brand,
        skuPrefix: options.skuPrefix,
      })
      const saved = await saveNailBatchProjects(
        drafts,
        concepts.map((concept, index) => ({
          code: concept.code,
          batchId: batch.id,
          projectId: (drafts[index] as NailDraft).id,
        })),
      )
      set((state) => {
        let projects = state.projects
        for (const record of saved) projects = upsertProject(projects, record)
        return { projects, statusMessage: `已创建 ${count} 款不同设计` }
      })
      const first = saved[0]
      if (first) {
        set({
          draft: first.draft,
          sourceDataUrls: {},
          results: {},
          partials: {},
          error: null,
          statusMessage: `已创建 ${count} 款不同设计`,
        })
        rememberCurrent(first.id)
      }
      set({ creating: false })
      if (options.autoGenerate) {
        void runBatchGroupInternal(batch.id).catch((error: unknown) => {
          set({
            error: `整批生成失败：${messageOf(error)}`,
            running: false,
            batchProgress: null,
            retryAction: async () => {
              await get().runBatchGroup(batch.id)
            },
          })
        })
      }
      return true
    } catch (error) {
      if (epoch !== runEpoch) return false
      set({
        creating: false,
        error: `创建批次失败：${messageOf(error)}`,
        statusMessage: null,
        retryAction: async () => {
          await get().createBatch(options)
        },
      })
      return false
    } finally {
      activeControllers = activeControllers.filter((item) => item !== controller)
      if (epoch === runEpoch) set({ creating: false })
    }
  }

  const newProjectWithDefaults: NailWorkflowState['newProjectWithDefaults'] = async (mode = 'listing') => {
    if (get().running || get().creating) return false
    await flushScheduledPersist()
    abortRunning()
    runEpoch += 1
    const epoch = runEpoch
    const controller = new AbortController()
    activeControllers.push(controller)
    set({ creating: true, error: null, retryAction: null, statusMessage: 'AI 正在构思新款…', batchProgress: null })
    try {
      const usedCodes = new Set(await listUsedRecipeCodes())
      for (const project of get().projects) {
        if (project.draft.concept) usedCodes.add(project.draft.concept.code)
      }
      const concept = await generateNailConcept({
        mode,
        platform: 'tiktok',
        usedCodes,
        signal: controller.signal,
      })
      if (epoch !== runEpoch) return false
      const draft = createNailDraft(mode, {
        name: concept.name,
        platform: 'tiktok',
        spec: applyConceptToSpec({ ...DEFAULT_NAIL_SPEC }, concept),
        designPrompt: concept.designPrompt,
        copy: concept.copy,
        concept,
      })
      const [saved] = await saveNailBatchProjects(
        [draft],
        [{ code: concept.code, batchId: 'single', projectId: draft.id }],
      )
      if (!saved) return false
      if (epoch !== runEpoch) return false
      set((state) => ({
        projects: upsertProject(state.projects, saved),
        draft: saved.draft,
        sourceDataUrls: {},
        results: {},
        partials: {},
        error: null,
        statusMessage: `AI 已构思新款：${concept.name}`,
        creating: false,
      }))
      rememberCurrent(saved.id)
      useAppStore.getState().pushToast('success', `AI 已构思新款：${concept.name}`)
      return true
    } catch (error) {
      if (epoch !== runEpoch) return false
      if (error instanceof AppError && error.kind === 'aborted') return false
      set({
        creating: false,
        error: `AI 构思款式失败：${messageOf(error)}`,
        statusMessage: null,
        retryAction: async () => {
          await get().newProjectWithDefaults(mode)
        },
      })
      return false
    } finally {
      activeControllers = activeControllers.filter((item) => item !== controller)
      if (epoch === runEpoch) set({ creating: false })
    }
  }

  const clearConcept: NailWorkflowState['clearConcept'] = () => {
    const current = get().draft
    if (!current.concept) return
    const next = syncNailPlans({ ...current, concept: null, updatedAt: new Date().toISOString() })
    set({ draft: next, error: null, retryAction: null })
    schedulePersist()
  }

  const exportBatchPackage: NailWorkflowState['exportBatchPackage'] = async (batchId) => {
    if (get().exporting || get().running) return
    const id = batchId ?? get().draft.batch?.id
    if (!id) {
      set({ error: '当前项目不属于任何批次' })
      return
    }
    set({ exporting: true, error: null, retryAction: null })
    try {
      if (get().draft.batch?.id === id) {
        cancelScheduledPersist()
        await persistDraft()
      }
      const records = batchProjects(get().projects, id)
      const drafts = records.map((record) => record.draft)
      const result = await exportNailBatchPackage(drafts)
      downloadBlob(result.blob, result.filename)
      set({ statusMessage: `已导出批次 ${result.designs} 款、共 ${result.exported} 张图片` })
      useAppStore.getState().pushToast('success', `已导出批次 ${result.designs} 款`)
    } catch (error) {
      set({
        error: `导出批次失败：${messageOf(error)}`,
        retryAction: async () => {
          await get().exportBatchPackage(id)
        },
      })
    } finally {
      set({ exporting: false })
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
    creating: false,
    exporting: false,
    batchProgress: null,
    statusMessage: null,
    error: null,
    retryAction: null,

    boot: async () => {
      if (get().booted) return
      set({ booted: true })
      try {
        const projects = await listNailProjects()
        set({ projects })
        const storedId = currentNailDraftId()
        const candidate = storedId ? (projects.find((item) => item.id === storedId) ?? projects[0]) : projects[0]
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
      if (get().running || get().creating) return
      await flushScheduledPersist()
      runEpoch += 1
      abortRunning()
      const draft = createNailDraft(mode)
      set({
        draft,
        sourceDataUrls: {},
        results: {},
        partials: {},
        running: false,
        batchProgress: null,
        error: null,
        retryAction: null,
        statusMessage: null,
      })
      await persistDraft()
    },

    newProjectWithDefaults,
    createBatch,

    runBatchGroup,

    loadProject: async (id) => {
      if (get().running || get().creating) return
      await flushScheduledPersist()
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
          retryAction: null,
          statusMessage: null,
          batchProgress: null,
          partials: {},
        })
        rememberCurrent(project.id)
      } catch (error) {
        set({ error: `读取项目图片失败：${messageOf(error)}` })
      }
    },

    deleteProject: async (id) => {
      if (get().running || get().creating) return
      if (get().draft.id !== id) await flushScheduledPersist()
      else cancelScheduledPersist()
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
      const designKeys: Array<keyof NailSpec> = [
        'shape',
        'length',
        'sizeSystem',
        'palette',
        'style',
        'decorations',
        'notes',
      ]
      const touchesConcept =
        current.concept !== null && designKeys.some((key) => key in patch && patch[key] !== current.spec[key])
      get().updateDraft({
        spec: { ...current.spec, ...patch },
        ...(touchesConcept ? { concept: null } : {}),
      })
    },

    clearConcept,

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
      const projectId = draft.id
      const epoch = runEpoch
      const mode = draft.mode
      try {
        const saved = await prepareAndSaveSourceImage({
          file,
          role,
          projectId,
          epoch,
          mode,
          isCurrent: (id, currentEpoch, currentMode) =>
            get().draft.id === id && runEpoch === currentEpoch && get().draft.mode === currentMode,
          prepare: prepareImageFile,
          toDataUrl: blobToDataUrl,
          save: async (input) => {
            await saveNailSourceImage(input)
          },
          deleteImage: async (id) => {
            await deleteNailImage(id)
          },
        })
        if (!saved) return
        const current = get().draft
        if (role === 'design' && current.designImageIds.length >= 3) {
          await deleteNailImage(saved.id).catch(() => {})
          set({ error: '设计图最多上传 3 张' })
          return
        }
        const removedHandId = role === 'hand' ? current.handImageId : null
        const nextSourceDataUrls = { ...get().sourceDataUrls, [saved.id]: saved.dataUrl }
        if (removedHandId) delete nextSourceDataUrls[removedHandId]
        const sourceSizes = {
          ...current.sourceSizes,
          [saved.id]: { width: saved.width, height: saved.height },
        }
        if (removedHandId) delete sourceSizes[removedHandId]
        let nextDraft = syncNailPlans({
          ...current,
          designImageIds: role === 'design' ? [...current.designImageIds, saved.id] : current.designImageIds,
          handImageId: role === 'hand' ? saved.id : current.handImageId,
          concept: role === 'design' ? null : current.concept,
          sourceSizes,
          updatedAt: new Date().toISOString(),
        })
        const resetSlots = sourceDependentSlots(nextDraft, role)
        nextDraft = resetNailSlots(nextDraft, resetSlots)
        const results = { ...get().results }
        for (const slot of resetSlots) delete results[slot]
        set({
          draft: nextDraft,
          sourceDataUrls: nextSourceDataUrls,
          results,
          error: null,
        })
        if (removedHandId) await deleteNailImage(removedHandId).catch(() => {})
        await persistDraft()
      } catch (error) {
        if (get().draft.id !== projectId || runEpoch !== epoch) return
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
      const resetSlots = sourceDependentSlots(next, isDesign ? 'design' : 'hand')
      next = resetNailSlots(next, resetSlots)
      const results = { ...get().results }
      for (const slot of resetSlots) delete results[slot]
      set({ draft: next, sourceDataUrls, results, error: null })
      await persistDraft()
    },

    analyzeDesign: async () => {
      if (get().analyzing || get().running) return
      const draft = get().draft
      const snapshot = analysisSnapshot(draft)
      const images = draft.designImageIds
        .map((id) => get().sourceDataUrls[id])
        .filter((item): item is string => Boolean(item))
      if (images.length === 0) {
        set({ error: '请先上传至少一张设计图' })
        return
      }
      set({ analyzing: true, error: null, retryAction: null, statusMessage: '正在读取款式…' })
      try {
        const analysis = await analyzeNailDesign({ images, notes: draft.spec.notes })
        const current = get().draft
        if (current.id !== draft.id) return
        const next = applyNailAnalysisIfCurrent(current, snapshot, analysis)
        if (!next) {
          set({ statusMessage: '设计已变化，已忽略旧分析结果' })
          return
        }
        set({ draft: next, statusMessage: '款式读取完成，可继续修改规格', error: null })
        useAppStore.getState().pushToast('success', '已读取款式信息')
        await persistDraft()
      } catch (error) {
        set({
          error: `读取款式失败：${messageOf(error)}`,
          statusMessage: null,
          retryAction: async () => {
            await get().analyzeDesign()
          },
        })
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

    exportBatchPackage,

    exportPackage: async () => {
      if (get().exporting || get().running) return
      set({ exporting: true, error: null, retryAction: null })
      try {
        const result = await exportNailPackage(get().draft)
        downloadBlob(result.blob, result.filename)
        set({ statusMessage: `已导出 ${result.exported} 张图片` })
        useAppStore.getState().pushToast('success', `已导出 ${result.exported} 张图片`)
      } catch (error) {
        set({
          error: `导出失败：${messageOf(error)}`,
          retryAction: async () => {
            await get().exportPackage()
          },
        })
      } finally {
        set({ exporting: false })
      }
    },

    retryLast: async () => {
      const action = get().retryAction
      if (!action) return
      set({ error: null, retryAction: null })
      await action()
    },

    clearError: () => set({ error: null, retryAction: null }),
  }
})
