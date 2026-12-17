/** 内容增长工作流 store：draft 为唯一业务数据源，run 只放内存运行态，图片以 Blob 落库。 */
import { create } from 'zustand'
import { deleteGrowthImagesByProjects, listGrowthImages, putGrowthImageDataUrl } from '@/lib/db/growthImages'
import {
  deleteGrowthProjects,
  getGrowthProject,
  listGrowthProjects,
  renameGrowthProject,
  saveGrowthProject,
} from '@/lib/db/growthRepo'
import type { GrowthProjectRecord } from '@/lib/db/types'
import { AppError, messageOf } from '@/lib/errors'
import {
  analyzeReferencePost,
  generateAccountPlan,
  generateGrowthImage,
  generateMaintenancePlan,
  generateMonetizationPlan,
  generateNicheBrief,
  generatePosts,
  summarizeReferences,
} from '@/lib/growth/generate'
import { evaluateGrowthImageCheck, postImageLines } from '@/lib/growth/image-lines'
import { buildDefaultSchedule, reconcileSchedule } from '@/lib/growth/schedule'
import {
  createGrowthDraft,
  type GrowthAccountPlan,
  type GrowthDraft,
  type GrowthLanguage,
  type GrowthMonetizationKind,
  type GrowthPost,
  type GrowthScheduleItem,
} from '@/lib/growth/types'
import {
  accountVersionOf,
  contentVersionOf,
  isAccountConfirmed,
  isAccountFresh,
  isContentConfirmed,
  isNicheConfirmed,
  isNicheFresh,
  isPostsFresh,
  isResearchConfirmed,
  isResearchFresh,
  nicheVersionOf,
  referencesVersionOf,
} from '@/lib/growth/version'
import { verifyImageText } from '@/lib/image-text-verify'
import type { TextVerifyResult } from '@/lib/link/text-compare'
import type { ChatJsonProgress } from '@/lib/openai/json'
import { createProgressThrottle } from '@/lib/progress-throttle'
import { useAppStore } from '@/store/appStore'
import type { GrowthNodeId, GrowthNodeRun, GrowthRunMap } from './workflow/model'
import { nextGrowthStep } from './workflow/model'

const CURRENT_KEY = 'workbench-growth-current'

export function currentGrowthDraftId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

function rememberCurrent(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id)
    else localStorage.removeItem(CURRENT_KEY)
  } catch {
    // 隐私模式下 localStorage 不可用时忽略，不影响主流程
  }
}

function hasDraftContent(draft: GrowthDraft): boolean {
  return Boolean(
    draft.nicheInput.trim() ||
      draft.nicheBrief ||
      draft.references.length > 0 ||
      draft.posts.length > 0 ||
      draft.account,
  )
}

function progressDetail(progress: ChatJsonProgress): string {
  const seconds = Math.max(1, Math.round(progress.elapsedMs / 1000))
  if (progress.phase === 'first_token') return `已连接 · ${seconds}s`
  return `已接收 ${progress.contentChars} 字 · ${seconds}s`
}

function revokeUrls(logoUrl: string | null, postImages: Record<string, string>): void {
  if (logoUrl?.startsWith('blob:')) URL.revokeObjectURL(logoUrl)
  for (const url of Object.values(postImages)) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url)
  }
}

let runEpoch = 0
let stepAbort: AbortController | null = null
const imageControllers = new Map<string, AbortController>()
let persistTimer: number | null = null

function abortAll(): void {
  stepAbort?.abort()
  stepAbort = null
  for (const controller of imageControllers.values()) controller.abort()
  imageControllers.clear()
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer)
    persistTimer = null
  }
}

function isWorkflowBusy(state: GrowthWorkflowState): boolean {
  if (state.restoring) return true
  if (Object.values(state.run).some((entry) => entry?.status === 'running')) return true
  if (state.draft.logoStatus === 'generating') return true
  return state.draft.posts.some((post) => post.imageStatus === 'generating')
}

export interface GrowthWorkflowState {
  draft: GrowthDraft
  run: GrowthRunMap
  selected: GrowthNodeId
  restoring: boolean
  statusMessage: string
  error: string | null
  history: GrowthProjectRecord[]
  logoUrl: string | null
  postImages: Record<string, string>
  imagePartials: Record<string, string>
  previewOpen: boolean

  select: (id: GrowthNodeId) => void
  setLanguage: (language: GrowthLanguage) => void
  setNicheInput: (value: string) => void
  generateNiche: () => Promise<void>
  confirmNiche: () => Promise<void>
  updateAccountField: (field: keyof GrowthAccountPlan, value: string) => void
  generateAccount: () => Promise<void>
  generateLogo: () => Promise<void>
  confirmAccount: () => Promise<void>
  addReference: (input: { text: string; url?: string; note?: string }) => Promise<void>
  removeReference: (id: string) => Promise<void>
  runResearch: () => Promise<void>
  confirmResearch: () => Promise<void>
  setPostCount: (count: number) => void
  generatePosts: () => Promise<void>
  updatePost: (
    id: string,
    patch: Partial<
      Pick<
        GrowthPost,
        'hook' | 'caption' | 'tags' | 'cta' | 'imagePrompt' | 'imageTitle' | 'imageSubtitle' | 'imagePoints'
      >
    >,
  ) => void
  removePost: (id: string) => Promise<void>
  confirmContent: () => Promise<void>
  generatePostImage: (postId: string) => Promise<void>
  generateAllImages: () => Promise<void>
  setStartDate: (date: string) => void
  buildSchedule: (perDay: number) => Promise<void>
  updateScheduleItem: (postId: string, patch: Partial<Pick<GrowthScheduleItem, 'day' | 'time'>>) => void
  generateMaintenance: () => Promise<void>
  generateMonetization: () => Promise<void>
  selectMonetizationKind: (kind: GrowthMonetizationKind) => void
  continueRun: () => Promise<void>
  stop: () => void
  openPreview: () => void
  closePreview: () => void
  loadHistory: () => Promise<void>
  loadProject: (id: string) => Promise<void>
  newDraft: () => Promise<void>
  deleteProject: (id: string) => Promise<void>
  deleteProjects: (ids: string[]) => Promise<void>
  renameProject: (id: string, name: string) => Promise<void>
  saveCurrent: () => Promise<void>
}

export const useGrowthWorkflow = create<GrowthWorkflowState>((set, get) => {
  const persistDraft = async (): Promise<void> => {
    const latest = get().draft
    if (!hasDraftContent(latest)) return
    const record = await saveGrowthProject(latest)
    const history = [record, ...get().history.filter((row) => row.id !== record.id)].sort(
      (left, right) => right.updatedAt - left.updatedAt,
    )
    if (get().draft.id === record.id) {
      set((state) => ({ draft: { ...state.draft, updatedAt: record.updatedAt }, history }))
    } else {
      set({ history })
    }
    rememberCurrent(record.id)
  }

  const schedulePersist = (): void => {
    if (persistTimer !== null) window.clearTimeout(persistTimer)
    persistTimer = window.setTimeout(() => {
      persistTimer = null
      void persistDraft()
    }, 400)
  }

  const clearRun = (id: GrowthNodeId): void => {
    set((state) => {
      const run = { ...state.run }
      delete run[id]
      return { run }
    })
  }

  const runNode = async <T>(
    id: GrowthNodeId,
    substep: string,
    task: (signal: AbortSignal, report: (detail: string) => void) => Promise<T>,
    apply: (result: T, draft: GrowthDraft) => GrowthDraft,
  ): Promise<boolean> => {
    const controller = new AbortController()
    stepAbort = controller
    const epoch = runEpoch
    const startedAt = Date.now()
    const baseRun: GrowthNodeRun = {
      status: 'running',
      substep,
      done: null,
      total: null,
      detail: null,
      error: null,
      startedAt,
    }
    set((state) => ({ run: { ...state.run, [id]: baseRun }, error: null, statusMessage: '' }))
    // 流式 token 很密，节流成每 100ms 一次，避免高频 store 更新把 React 顶到更新深度上限
    const detailThrottle = createProgressThrottle<string>((detail) => {
      if (epoch !== runEpoch) return
      set((state) => {
        const current = state.run[id]
        if (!current) return {}
        return { run: { ...state.run, [id]: { ...current, detail } } }
      })
    })
    const report = (detail: string) => detailThrottle.push(detail)
    try {
      const result = await task(controller.signal, report)
      if (epoch !== runEpoch) return false
      const nextDraft = apply(result, get().draft)
      set({ draft: nextDraft })
      await persistDraft()
      clearRun(id)
      return true
    } catch (error) {
      if (epoch !== runEpoch) return false
      if (error instanceof AppError && error.kind === 'aborted') {
        clearRun(id)
        return false
      }
      const message = messageOf(error)
      set((state) => ({
        run: { ...state.run, [id]: { ...baseRun, status: 'error', error: message } },
        error: message,
      }))
      return false
    } finally {
      detailThrottle.dispose()
      if (stepAbort === controller) stepAbort = null
    }
  }

  const generatePostImageInternal = async (postId: string): Promise<void> => {
    const draftAtStart = get().draft
    const postAtStart = draftAtStart.posts.find((post) => post.id === postId)
    if (
      !postAtStart ||
      postAtStart.imageStatus === 'generating' ||
      !postAtStart.imagePrompt.trim() ||
      !postAtStart.imageTitle.trim()
    ) {
      return
    }
    const controller = new AbortController()
    imageControllers.set(postId, controller)
    const epoch = runEpoch
    const previousImageId = postAtStart.imageId
    const postIndex = draftAtStart.posts.findIndex((post) => post.id === postId)
    const expectedLines = postImageLines(postAtStart)
    const clearPartial = () => {
      set((state) => {
        if (!(postId in state.imagePartials)) return {}
        const imagePartials = { ...state.imagePartials }
        delete imagePartials[postId]
        return { imagePartials }
      })
    }
    const generateOnce = (suffix: string) =>
      generateGrowthImage({
        prompt: postAtStart.imagePrompt,
        language: draftAtStart.language,
        text: {
          title: postAtStart.imageTitle,
          subtitle: postAtStart.imageSubtitle,
          points: postAtStart.imagePoints,
        },
        signal: controller.signal,
        logLabel: `内容增长·配图 ${postIndex + 1}${suffix}`,
        onPartial: (dataUrl) => {
          if (epoch !== runEpoch) return
          set((state) => ({ imagePartials: { ...state.imagePartials, [postId]: dataUrl } }))
        },
      })
    const verifyOnce = async (dataUrl: string): Promise<TextVerifyResult | null> => {
      try {
        return await verifyImageText({
          dataUrl,
          expectedLines,
          signal: controller.signal,
          logLabel: '内容增长·配图文字校对',
        })
      } catch (verifyError) {
        if (verifyError instanceof AppError && verifyError.kind === 'aborted') throw verifyError
        // 校对本身失败不阻断出图，只标记未校对
        return null
      }
    }
    set((state) => ({
      draft: {
        ...state.draft,
        posts: state.draft.posts.map((post) =>
          post.id === postId ? { ...post, imageStatus: 'generating', imageError: null } : post,
        ),
      },
      error: null,
    }))
    void persistDraft()
    try {
      let result = await generateOnce('')
      if (epoch !== runEpoch) return
      let check = await verifyOnce(result.dataUrl)
      if (epoch !== runEpoch) return
      if (check && evaluateGrowthImageCheck(check).needsRedraw) {
        try {
          const retryResult = await generateOnce(' 重绘')
          if (epoch !== runEpoch) return
          const secondCheck = await verifyOnce(retryResult.dataUrl)
          if (epoch !== runEpoch) return
          result = retryResult
          check = secondCheck
        } catch (retryError) {
          if (epoch !== runEpoch) return
          if (retryError instanceof AppError && retryError.kind === 'aborted') throw retryError
          // 重绘失败时保留第一张图，按原校对结果提示需检查
        }
      }
      const record = await putGrowthImageDataUrl({
        projectId: draftAtStart.id,
        kind: 'post',
        postId,
        dataUrl: result.dataUrl,
      })
      if (epoch !== runEpoch) return
      const nextUrl = URL.createObjectURL(record.blob)
      set((state) => {
        const oldUrl = state.postImages[postId]
        if (oldUrl?.startsWith('blob:')) URL.revokeObjectURL(oldUrl)
        const imagePartials = { ...state.imagePartials }
        delete imagePartials[postId]
        return {
          draft: {
            ...state.draft,
            posts: state.draft.posts.map((post) =>
              post.id === postId
                ? { ...post, imageId: record.id, imageStatus: 'done', imageError: null, imageCheck: check }
                : post,
            ),
          },
          postImages: { ...state.postImages, [postId]: nextUrl },
          imagePartials,
        }
      })
      await persistDraft()
    } catch (error) {
      if (epoch !== runEpoch) return
      if (error instanceof AppError && error.kind === 'aborted') {
        clearPartial()
        set((state) => ({
          draft: {
            ...state.draft,
            posts: state.draft.posts.map((post) =>
              post.id === postId
                ? {
                    ...post,
                    imageStatus: previousImageId ? 'done' : 'idle',
                    imageId: previousImageId,
                    imageError: null,
                  }
                : post,
            ),
          },
        }))
        return
      }
      const message = messageOf(error)
      clearPartial()
      set((state) => ({
        draft: {
          ...state.draft,
          posts: state.draft.posts.map((post) =>
            post.id === postId
              ? { ...post, imageStatus: 'error', imageError: message, imageId: null, imageCheck: null }
              : post,
          ),
        },
        error: message,
      }))
      await persistDraft()
    } finally {
      if (imageControllers.get(postId) === controller) imageControllers.delete(postId)
    }
  }

  const resetToNewDraft = (history?: GrowthProjectRecord[]): void => {
    abortAll()
    runEpoch += 1
    const current = get()
    revokeUrls(current.logoUrl, current.postImages)
    rememberCurrent(null)
    set({
      draft: createGrowthDraft(),
      run: {},
      selected: 'niche',
      restoring: false,
      statusMessage: '',
      error: null,
      logoUrl: null,
      postImages: {},
      imagePartials: {},
      previewOpen: false,
      ...(history ? { history } : {}),
    })
  }

  return {
    draft: createGrowthDraft(),
    run: {},
    selected: 'niche',
    restoring: false,
    statusMessage: '',
    error: null,
    history: [],
    logoUrl: null,
    postImages: {},
    imagePartials: {},
    previewOpen: false,

    select: (id) => set({ selected: id }),

    setLanguage: (language) => {
      if (get().draft.language === language) return
      set((state) => ({ draft: { ...state.draft, language } }))
      schedulePersist()
    },

    setNicheInput: (value) => {
      set((state) => ({ draft: { ...state.draft, nicheInput: value } }))
      schedulePersist()
    },

    generateNiche: async () => {
      if (isWorkflowBusy(get())) return
      const draft = get().draft
      if (!draft.nicheInput.trim()) return
      const version = nicheVersionOf(draft)
      const nicheInput = draft.nicheInput
      const language = draft.language
      await runNode(
        'niche',
        'generate',
        (signal, report) =>
          generateNicheBrief({
            nicheInput,
            language,
            signal,
            onProgress: (progress) => report(progressDetail(progress)),
          }),
        (brief, current) => ({
          ...current,
          nicheBrief: brief,
          nicheVersion: version,
          nicheConfirmedVersion: '',
        }),
      )
    },

    confirmNiche: async () => {
      const draft = get().draft
      if (!isNicheFresh(draft)) return
      set({ draft: { ...draft, nicheConfirmedVersion: nicheVersionOf(draft) } })
      await persistDraft()
    },

    updateAccountField: (field, value) => {
      const draft = get().draft
      if (!draft.account) return
      set({ draft: { ...draft, account: { ...draft.account, [field]: value } } })
      schedulePersist()
    },

    generateAccount: async () => {
      if (isWorkflowBusy(get())) return
      const draft = get().draft
      if (!draft.nicheBrief || !isNicheConfirmed(draft)) return
      const version = accountVersionOf(draft)
      const niche = draft.nicheBrief
      const language = draft.language
      await runNode(
        'account',
        'generate',
        (signal, report) =>
          generateAccountPlan({
            niche,
            language,
            signal,
            onProgress: (progress) => report(progressDetail(progress)),
          }),
        (account, current) => ({
          ...current,
          account,
          accountVersion: version,
          accountConfirmedVersion: '',
        }),
      )
    },

    generateLogo: async () => {
      if (isWorkflowBusy(get())) return
      const draftAtStart = get().draft
      const account = draftAtStart.account
      if (!account?.logoPrompt.trim()) return
      const controller = new AbortController()
      imageControllers.set('logo', controller)
      const epoch = runEpoch
      const previousLogoImageId = draftAtStart.logoImageId
      const clearPartial = () => {
        set((state) => {
          if (!('logo' in state.imagePartials)) return {}
          const imagePartials = { ...state.imagePartials }
          delete imagePartials.logo
          return { imagePartials }
        })
      }
      set((state) => ({
        draft: { ...state.draft, logoStatus: 'generating', logoError: null },
        run: {
          ...state.run,
          account: {
            status: 'running',
            substep: 'logo',
            done: null,
            total: null,
            detail: '生成 Logo…',
            error: null,
            startedAt: Date.now(),
          },
        },
        error: null,
      }))
      void persistDraft()
      try {
        const result = await generateGrowthImage({
          prompt: account.logoPrompt,
          language: draftAtStart.language,
          signal: controller.signal,
          logLabel: '内容增长·Logo',
          onPartial: (dataUrl) => {
            if (epoch !== runEpoch) return
            set((state) => ({ imagePartials: { ...state.imagePartials, logo: dataUrl } }))
          },
        })
        if (epoch !== runEpoch) return
        const record = await putGrowthImageDataUrl({
          projectId: draftAtStart.id,
          kind: 'logo',
          postId: null,
          dataUrl: result.dataUrl,
        })
        if (epoch !== runEpoch) return
        const nextUrl = URL.createObjectURL(record.blob)
        set((state) => {
          const oldUrl = state.logoUrl
          if (oldUrl?.startsWith('blob:')) URL.revokeObjectURL(oldUrl)
          const imagePartials = { ...state.imagePartials }
          delete imagePartials.logo
          return {
            draft: {
              ...state.draft,
              logoImageId: record.id,
              logoStatus: 'done',
              logoError: null,
            },
            logoUrl: nextUrl,
            imagePartials,
          }
        })
        await persistDraft()
      } catch (error) {
        if (epoch !== runEpoch) return
        clearPartial()
        if (error instanceof AppError && error.kind === 'aborted') {
          set((state) => ({
            draft: {
              ...state.draft,
              logoStatus: previousLogoImageId ? 'done' : 'idle',
              logoImageId: previousLogoImageId,
              logoError: null,
            },
          }))
        } else {
          const message = messageOf(error)
          set((state) => ({
            draft: { ...state.draft, logoStatus: 'error', logoError: message, logoImageId: null },
            error: message,
          }))
          await persistDraft()
        }
      } finally {
        if (imageControllers.get('logo') === controller) imageControllers.delete('logo')
        clearRun('account')
      }
    },

    confirmAccount: async () => {
      const draft = get().draft
      if (!isAccountFresh(draft)) return
      set({ draft: { ...draft, accountConfirmedVersion: accountVersionOf(draft) } })
      await persistDraft()
    },

    addReference: async (input) => {
      const draft = get().draft
      if (!isAccountConfirmed(draft)) return
      const text = input.text.trim()
      if (!text) return
      set({
        draft: {
          ...draft,
          references: [
            ...draft.references,
            {
              id: crypto.randomUUID(),
              text: text.slice(0, 8_000),
              url: (input.url ?? '').trim().slice(0, 1_000),
              note: (input.note ?? '').trim().slice(0, 1_000),
              analysis: null,
            },
          ],
          researchSummary: [],
          researchVersion: '',
          researchConfirmedVersion: '',
        },
      })
      await persistDraft()
    },

    removeReference: async (id) => {
      const draft = get().draft
      set({
        draft: {
          ...draft,
          references: draft.references.filter((reference) => reference.id !== id),
          researchSummary: [],
          researchVersion: '',
          researchConfirmedVersion: '',
        },
      })
      await persistDraft()
    },

    runResearch: async () => {
      if (isWorkflowBusy(get())) return
      const draft = get().draft
      if (!isAccountConfirmed(draft) || draft.references.length === 0) return
      await runNode(
        'research',
        'analyze',
        async (signal, report) => {
          const pending = get().draft.references.filter((reference) => !reference.analysis)
          for (let index = 0; index < pending.length; index += 1) {
            const reference = pending[index]
            if (!reference) continue
            if (signal.aborted) throw new AppError({ kind: 'aborted', message: '已取消' })
            report(`正在拆解第 ${index + 1}/${pending.length} 条对标`)
            const analysis = await analyzeReferencePost({
              reference,
              language: get().draft.language,
              signal,
              onProgress: (progress) => report(`第 ${index + 1} 条 · ${progressDetail(progress)}`),
            })
            if (signal.aborted) throw new AppError({ kind: 'aborted', message: '已取消' })
            set((state) => ({
              draft: {
                ...state.draft,
                references: state.draft.references.map((item) =>
                  item.id === reference.id ? { ...item, analysis } : item,
                ),
              },
            }))
            await persistDraft()
          }
          set((state) => {
            const current = state.run.research
            if (!current) return {}
            return { run: { ...state.run, research: { ...current, substep: 'summary' } } }
          })
          report('汇总对标共性')
          return summarizeReferences({
            references: get().draft.references,
            language: get().draft.language,
            signal,
            onProgress: (progress) => report(progressDetail(progress)),
          })
        },
        (summary, current) => ({
          ...current,
          researchSummary: summary,
          researchVersion: referencesVersionOf(current),
          researchConfirmedVersion: '',
        }),
      )
    },

    confirmResearch: async () => {
      const draft = get().draft
      if (!isResearchFresh(draft)) return
      set({ draft: { ...draft, researchConfirmedVersion: referencesVersionOf(draft) } })
      await persistDraft()
    },

    setPostCount: (count) => {
      const next = Math.min(30, Math.max(1, Math.trunc(count) || 1))
      set((state) => ({ draft: { ...state.draft, postCount: next } }))
      schedulePersist()
    },

    generatePosts: async () => {
      if (isWorkflowBusy(get())) return
      const draft = get().draft
      if (!isResearchConfirmed(draft) || !draft.nicheBrief || !draft.account) return
      const version = contentVersionOf(draft)
      const count = draft.postCount
      const niche = draft.nicheBrief
      const account = draft.account
      const references = draft.references
      const researchSummary = draft.researchSummary
      const language = draft.language
      const oldPostUrls = Object.values(get().postImages)
      const ok = await runNode(
        'remix',
        'generate',
        (signal, report) =>
          generatePosts({
            niche,
            account,
            references,
            researchSummary,
            count,
            language,
            signal,
            onProgress: (progress) => report(progressDetail(progress)),
          }),
        (drafts, current) => ({
          ...current,
          posts: drafts.map((post) => ({
            id: crypto.randomUUID(),
            referenceId: post.referenceId,
            hook: post.hook,
            caption: post.caption,
            tags: post.tags,
            cta: post.cta,
            imagePrompt: post.imagePrompt,
            imageTitle: post.imageTitle,
            imageSubtitle: post.imageSubtitle,
            imagePoints: post.imagePoints,
            imageId: null,
            imageStatus: 'idle',
            imageError: null,
            imageCheck: null,
            contentVersion: version,
          })),
          confirmedContentVersion: '',
          schedule: [],
        }),
      )
      if (ok) {
        for (const url of oldPostUrls) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        }
        set({ postImages: {}, imagePartials: {} })
      }
    },

    updatePost: (id, patch) => {
      const draft = get().draft
      const imageChanged =
        'imageTitle' in patch || 'imageSubtitle' in patch || 'imagePoints' in patch || 'imagePrompt' in patch
      let postImages = get().postImages
      if (imageChanged) {
        const oldUrl = postImages[id]
        if (oldUrl?.startsWith('blob:')) URL.revokeObjectURL(oldUrl)
        postImages = { ...postImages }
        delete postImages[id]
      }
      set({
        draft: {
          ...draft,
          posts: draft.posts.map((post) =>
            post.id === id
              ? {
                  ...post,
                  ...patch,
                  ...(imageChanged
                    ? { imageId: null, imageStatus: 'idle' as const, imageError: null, imageCheck: null }
                    : {}),
                }
              : post,
          ),
          confirmedContentVersion: '',
        },
        ...(imageChanged ? { postImages } : {}),
      })
      schedulePersist()
    },

    removePost: async (id) => {
      const draft = get().draft
      const posts = draft.posts.filter((post) => post.id !== id)
      const oldUrl = get().postImages[id]
      if (oldUrl?.startsWith('blob:')) URL.revokeObjectURL(oldUrl)
      const postImages = { ...get().postImages }
      delete postImages[id]
      set({
        draft: {
          ...draft,
          posts,
          schedule: reconcileSchedule(draft.schedule, posts),
          confirmedContentVersion: '',
        },
        postImages,
      })
      await persistDraft()
    },

    confirmContent: async () => {
      const draft = get().draft
      if (!isPostsFresh(draft)) return
      set({ draft: { ...draft, confirmedContentVersion: contentVersionOf(draft) } })
      await persistDraft()
    },

    generatePostImage: async (postId) => {
      const state = get()
      if (state.restoring) return
      if (imageControllers.has(postId)) return
      await generatePostImageInternal(postId)
    },

    generateAllImages: async () => {
      const draft = get().draft
      if (draft.posts.length === 0) return
      if (draft.posts.some((post) => post.imageStatus === 'generating')) return
      const queue = draft.posts.filter((post) => post.imageStatus !== 'done').map((post) => post.id)
      if (queue.length === 0) return
      let cursor = 0
      const worker = async (): Promise<void> => {
        while (cursor < queue.length) {
          const postId = queue[cursor]
          cursor += 1
          if (!postId) continue
          await generatePostImageInternal(postId)
        }
      }
      await Promise.all([worker(), worker()])
    },

    setStartDate: (date) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
      set((state) => ({ draft: { ...state.draft, startDate: date } }))
      schedulePersist()
    },

    buildSchedule: async (perDay) => {
      const draft = get().draft
      if (draft.posts.length === 0) return
      set({
        draft: {
          ...draft,
          schedule: buildDefaultSchedule(draft.posts, perDay),
        },
      })
      await persistDraft()
    },

    updateScheduleItem: (postId, patch) => {
      const draft = get().draft
      set({
        draft: {
          ...draft,
          schedule: draft.schedule.map((item) => {
            if (item.postId !== postId) return item
            const next = { ...item, ...patch }
            const day = Number(next.day)
            if (!Number.isFinite(day) || day < 1) return item
            next.day = Math.min(30, Math.trunc(day))
            if (!/^\d{2}:\d{2}$/.test(next.time)) next.time = item.time
            return next
          }),
        },
      })
      schedulePersist()
    },

    generateMaintenance: async () => {
      if (isWorkflowBusy(get())) return
      const draft = get().draft
      if (!draft.nicheBrief || !isContentConfirmed(draft)) return
      const version = contentVersionOf(draft)
      const niche = draft.nicheBrief
      const language = draft.language
      await runNode(
        'engage',
        'generate',
        (signal, report) =>
          generateMaintenancePlan({
            niche,
            language,
            signal,
            onProgress: (progress) => report(progressDetail(progress)),
          }),
        (maintenance, current) => ({
          ...current,
          maintenance,
          maintenanceVersion: version,
        }),
      )
    },

    generateMonetization: async () => {
      if (isWorkflowBusy(get())) return
      const draft = get().draft
      if (!draft.nicheBrief || !isNicheConfirmed(draft)) return
      const version = nicheVersionOf(draft)
      const niche = draft.nicheBrief
      const language = draft.language
      await runNode(
        'monetize',
        'generate',
        (signal, report) =>
          generateMonetizationPlan({
            niche,
            language,
            signal,
            onProgress: (progress) => report(progressDetail(progress)),
          }),
        (monetization, current) => ({
          ...current,
          monetization,
          monetizationVersion: version,
        }),
      )
    },

    selectMonetizationKind: (kind) => {
      const draft = get().draft
      if (!draft.monetization) return
      set({
        draft: {
          ...draft,
          monetization: { ...draft.monetization, selectedKind: kind },
        },
      })
      schedulePersist()
    },

    continueRun: async () => {
      if (isWorkflowBusy(get())) return
      for (let guard = 0; guard < 12; guard += 1) {
        const step = nextGrowthStep(get().draft)
        if (step.kind === 'wait') {
          set({ selected: step.node, statusMessage: step.message })
          return
        }
        if (step.kind === 'done') {
          set({ statusMessage: '所有步骤已完成' })
          return
        }
        set({ selected: step.node, statusMessage: '' })
        if (step.action === 'niche') await get().generateNiche()
        else if (step.action === 'account') await get().generateAccount()
        else if (step.action === 'research') await get().runResearch()
        else if (step.action === 'remix') await get().generatePosts()
        else if (step.action === 'engage') await get().generateMaintenance()
        else if (step.action === 'monetize') await get().generateMonetization()
        if (get().error) return
        if (get().run[step.node]?.status === 'error') return
      }
    },

    stop: () => {
      abortAll()
      set({ imagePartials: {}, statusMessage: '已停止当前任务' })
    },

    openPreview: () => set({ previewOpen: true }),
    closePreview: () => set({ previewOpen: false }),

    loadHistory: async () => {
      try {
        set({ history: await listGrowthProjects() })
      } catch (error) {
        useAppStore.getState().pushToast('error', `读取历史失败：${messageOf(error)}`)
      }
    },

    loadProject: async (id) => {
      abortAll()
      runEpoch += 1
      const current = get()
      revokeUrls(current.logoUrl, current.postImages)
      set({
        restoring: true,
        error: null,
        statusMessage: '',
        run: {},
        logoUrl: null,
        postImages: {},
        imagePartials: {},
        previewOpen: false,
      })
      try {
        const record = await getGrowthProject(id)
        if (!record) {
          set({ restoring: false })
          return
        }
        const rows = await listGrowthImages(id)
        let logoImageUrl: string | null = null
        const postImages: Record<string, string> = {}
        const postImageIds = new Map(record.draft.posts.map((post) => [post.id, post.imageId] as const))
        for (const row of rows) {
          if (row.kind === 'logo') {
            if (record.draft.logoImageId === row.id && !logoImageUrl) {
              logoImageUrl = URL.createObjectURL(row.blob)
            }
          } else if (row.postId && postImageIds.get(row.postId) === row.id) {
            const existing = postImages[row.postId]
            if (existing) URL.revokeObjectURL(existing)
            postImages[row.postId] = URL.createObjectURL(row.blob)
          }
        }
        const step = nextGrowthStep(record.draft)
        const selected: GrowthNodeId = step.kind === 'done' ? 'monetize' : step.node
        rememberCurrent(record.id)
        set({
          draft: record.draft,
          selected,
          restoring: false,
          history: [record, ...get().history.filter((row) => row.id !== record.id)].sort(
            (left, right) => right.updatedAt - left.updatedAt,
          ),
          logoUrl: logoImageUrl,
          postImages,
        })
      } catch (error) {
        set({ restoring: false, error: `读取项目失败：${messageOf(error)}` })
      }
    },

    newDraft: async () => {
      resetToNewDraft()
    },

    deleteProject: async (id) => {
      await get().deleteProjects([id])
    },

    deleteProjects: async (ids) => {
      await deleteGrowthProjects(ids)
      await deleteGrowthImagesByProjects(ids)
      const deleted = new Set(ids)
      const remaining = get().history.filter((record) => !deleted.has(record.id))
      if (deleted.has(get().draft.id)) {
        resetToNewDraft(remaining)
        return
      }
      set({ history: remaining })
    },

    renameProject: async (id, name) => {
      const title = name.slice(0, 120).trim()
      await renameGrowthProject(id, title)
      const current = get().draft
      set({
        history: get().history.map((record) => {
          if (record.id !== id) return record
          return { ...record, title: title || record.title, draft: { ...record.draft, title } }
        }),
        ...(current.id === id ? { draft: { ...current, title } } : {}),
      })
    },

    saveCurrent: async () => {
      await persistDraft()
    },
  }
})
