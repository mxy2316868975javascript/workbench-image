import { create } from 'zustand'
import { deleteLinkProject, getLinkProject, listLinkProjects, saveLinkProject } from '@/lib/db/linkRepo'
import type { LinkProjectRecord } from '@/lib/db/types'
import { AppError, messageOf } from '@/lib/errors'
import { analyzeLink, computeStats, type LinkLlmInsight, normalizeComments } from '@/lib/link/analyze'
import { cancelLinkJob, checkLinkHealth, createLinkJob, pollLinkJob } from '@/lib/link/api'
import { analyzeLinkText, analyzeXhsJokePairs, isLinkLlmConfigured } from '@/lib/link/llm'
import type { LinkDraft, LinkHealth, LinkJobResult, LinkJobSnapshot, LinkJokePair } from '@/lib/link/types'
import { parseLinkInput } from '@/lib/link/url'
import {
  deriveLinkNodes,
  hasStaleAnalysis,
  isConfirmed,
  type LinkNodeId,
  type LinkNodeRun,
  type LinkNodeRunStatus,
  type LinkRunMap,
} from './workflow/model'

function nowIso(): string {
  return new Date().toISOString()
}

export function createEmptyLinkDraft(): LinkDraft {
  const now = nowIso()
  return {
    id: crypto.randomUUID(),
    platform: null,
    url: '',
    source: null,
    comments: [],
    stats: null,
    analysis: null,
    warnings: [],
    contentVersion: '',
    analysisVersion: '',
    confirmedVersion: '',
    previewedAt: '',
    createdAt: now,
    updatedAt: now,
  }
}

function runEntry(status: LinkNodeRunStatus, substep: string | null, extra: Partial<LinkNodeRun> = {}): LinkNodeRun {
  return {
    status,
    substep,
    done: extra.done ?? null,
    total: extra.total ?? null,
    error: extra.error ?? null,
    startedAt: extra.startedAt ?? Date.now(),
  }
}

function doneRun(substep: string | null): LinkNodeRun {
  return runEntry('done', substep, { startedAt: null })
}

function isAbort(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

function dedupePairs(pairs: LinkJokePair[]): LinkJokePair[] {
  const seen = new Set<string>()
  const result: LinkJokePair[] = []
  for (const pair of pairs) {
    const key = pair.punchline.replace(/\s+/g, '').toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(pair)
    if (result.length >= 30) break
  }
  return result
}

function phaseNode(phase: string): LinkNodeId {
  if (phase === 'login') return 'login'
  if (phase === 'content') return 'content'
  if (phase === 'comments') return 'comments'
  if (phase === 'clean') return 'clean'
  return 'link'
}

let activePoll: AbortController | null = null
let analyzeAbort: AbortController | null = null

export interface LinkWorkflowState {
  draft: LinkDraft
  run: LinkRunMap
  selected: LinkNodeId
  running: boolean
  statusMessage: string
  error: string | null
  jobId: string | null
  images: string[]
  history: LinkProjectRecord[]
  health: LinkHealth | null
  setUrl: (value: string) => void
  select: (id: LinkNodeId) => void
  start: (inputUrl?: string) => Promise<void>
  stop: () => void
  retry: (id: LinkNodeId) => void
  runClean: () => Promise<void>
  runAnalyze: () => Promise<void>
  confirmAnalysis: () => Promise<void>
  previewOpen: boolean
  openPreview: () => Promise<void>
  closePreview: () => void
  loadHistory: () => Promise<void>
  loadProject: (id: string) => Promise<void>
  deleteProject: (id: string) => Promise<void>
  newDraft: () => void
  checkHealth: () => Promise<void>
  saveCurrent: () => Promise<void>
}

export const useLinkWorkflow = create<LinkWorkflowState>((set, get) => {
  const persistDraft = async (draft: LinkDraft): Promise<void> => {
    try {
      await saveLinkProject(draft)
      const history = await listLinkProjects()
      set({ history })
    } catch (error) {
      set({ error: `保存失败：${messageOf(error)}` })
    }
  }

  const applySnapshot = (snapshot: LinkJobSnapshot): void => {
    if (snapshot.status === 'queued') {
      set({ statusMessage: snapshot.message || '排队中', running: true })
      return
    }

    if (snapshot.status === 'need_login') {
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run.link = doneRun('platform')
        run.login = runEntry('waiting', 'scan')
        return {
          run,
          error: null,
          statusMessage: snapshot.message || '等待登录',
          selected: state.selected === 'link' ? 'login' : state.selected,
        }
      })
      return
    }

    if (snapshot.status === 'running') {
      const run: LinkRunMap = { ...get().run }
      if (snapshot.phase === 'link') {
        run.link = runEntry('running', 'parse')
      } else if (snapshot.phase === 'login') {
        run.link = doneRun('platform')
        run.login = runEntry('running', 'scan')
      } else if (snapshot.phase === 'content') {
        run.link = doneRun('platform')
        run.login = doneRun('scan')
        run.content = runEntry('running', 'metadata')
      } else if (snapshot.phase === 'comments') {
        run.link = doneRun('platform')
        run.login = doneRun('scan')
        run.content = doneRun('media')
        run.comments = runEntry('running', 'load', {
          done: snapshot.progress?.done ?? null,
          total: snapshot.progress?.total ?? null,
        })
      } else if (snapshot.phase === 'clean') {
        run.link = doneRun('platform')
        run.login = doneRun('scan')
        run.content = doneRun('media')
        run.comments = doneRun('collect')
        run.clean = runEntry('running', 'stats')
      }
      set({ run, error: null, statusMessage: snapshot.message || '抓取中' })
      return
    }

    if (snapshot.status === 'done' && snapshot.result) {
      void finishJob(snapshot.result)
      return
    }

    if (snapshot.status === 'error') {
      const node = phaseNode(snapshot.phase)
      const message = snapshot.error ?? snapshot.message ?? '抓取失败'
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run[node] = runEntry('error', null, { error: message })
        return { running: false, error: message, statusMessage: message, run }
      })
      return
    }

    if (snapshot.status === 'canceled') {
      const node = phaseNode(snapshot.phase)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run[node] = runEntry('aborted', null)
        return { running: false, run, statusMessage: '已取消' }
      })
    }
  }

  const finishJob = async (result: LinkJobResult): Promise<void> => {
    const comments = normalizeComments(result.comments)
    const source = result.source
    const stats = computeStats(source, comments, result.platformTotal ?? null)
    const contentVersion = result.fetchedAt || nowIso()
    set((state) => ({
      draft: {
        ...state.draft,
        source,
        comments,
        stats,
        warnings: result.warnings.slice(),
        contentVersion,
        analysis: null,
        analysisVersion: '',
        confirmedVersion: '',
        previewedAt: '',
        updatedAt: nowIso(),
      },
      images: result.imageData ?? [],
      run: {
        link: doneRun('platform'),
        login: doneRun('scan'),
        content: doneRun('media'),
        comments: doneRun('collect'),
      },
      selected: 'clean',
      previewOpen: false,
      statusMessage: '抓取完成，开始分析',
      error: null,
    }))
    await persistDraft(get().draft)
    await get().runClean()
    await get().runAnalyze()
  }

  const beginJob = async (target: LinkDraft, force = false): Promise<void> => {
    set({
      running: true,
      statusMessage: '准备打开页面',
      error: null,
      jobId: null,
      run: { link: runEntry('running', 'parse') },
      selected: 'login',
    })
    try {
      const { jobId } = await createLinkJob(target.url, { maxComments: 2_000, force })
      set({ jobId })
      activePoll = new AbortController()
      await pollLinkJob(jobId, { onSnapshot: applySnapshot, signal: activePoll.signal })
    } catch (error) {
      if (isAbort(error)) {
        set({ running: false, statusMessage: '已停止' })
        return
      }
      const message = messageOf(error)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run.link = runEntry('error', 'parse', { error: message })
        return { running: false, error: message, statusMessage: message, run }
      })
    }
  }

  return {
    draft: createEmptyLinkDraft(),
    run: {},
    selected: 'link',
    running: false,
    statusMessage: '',
    error: null,
    jobId: null,
    images: [],
    history: [],
    health: null,
    previewOpen: false,

    setUrl: (value) => {
      const parsed = parseLinkInput(value)
      set((state) => ({
        draft: {
          ...state.draft,
          url: parsed.url || value,
          platform: parsed.url ? (parsed.platform ?? state.draft.platform) : null,
          updatedAt: nowIso(),
        },
        error: parsed.error,
        statusMessage: '',
      }))
    },

    select: (id) => set({ selected: id }),

    start: async (inputUrl) => {
      if (get().running) {
        set({ error: '当前任务还在运行，先点「停止」再开始', statusMessage: '任务运行中' })
        return
      }
      const parsed = parseLinkInput(inputUrl ?? get().draft.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      const empty = createEmptyLinkDraft()
      const draft: LinkDraft = {
        ...empty,
        url: parsed.url,
        platform: parsed.platform,
        updatedAt: empty.createdAt,
      }
      set({
        draft,
        run: {},
        selected: 'link',
        error: null,
        statusMessage: '',
        jobId: null,
        images: [],
        previewOpen: false,
      })
      await beginJob(draft, true)
    },

    stop: () => {
      activePoll?.abort()
      activePoll = null
      analyzeAbort?.abort()
      analyzeAbort = null
      const jobId = get().jobId
      if (jobId) void cancelLinkJob(jobId)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        for (const key of Object.keys(run) as LinkNodeId[]) {
          const entry = run[key]
          if (entry && (entry.status === 'running' || entry.status === 'waiting')) {
            run[key] = { ...entry, status: 'aborted' }
          }
        }
        return { running: false, jobId: null, run, error: null, statusMessage: '已停止' }
      })
    },

    retry: (id) => {
      if (get().running) return
      if (id === 'clean') {
        void get().runClean()
        return
      }
      if (id === 'analyze') {
        void get().runAnalyze()
        return
      }
      if (id === 'review') {
        void get().confirmAnalysis()
        return
      }
      if (id === 'preview') {
        void get().openPreview()
        return
      }
      if (!get().draft.url) return
      void beginJob(get().draft, true)
    },

    runClean: async () => {
      const current = get().draft
      if (!current.source) return
      set((state) => ({
        running: true,
        statusMessage: '清洗评论',
        error: null,
        selected: 'clean',
        run: { ...state.run, clean: runEntry('running', 'dedupe'), analyze: undefined },
      }))
      const comments = normalizeComments(current.comments)
      const stats = computeStats(current.source, comments, current.stats?.platformTotal ?? null)
      set((state) => ({
        draft: { ...state.draft, comments, stats, updatedAt: nowIso() },
        run: { ...state.run, clean: doneRun('stats'), analyze: undefined },
      }))
      await persistDraft(get().draft)
      set({ running: false, statusMessage: '清洗完成' })
    },

    runAnalyze: async () => {
      const current = get().draft
      if (!current.source || !current.stats) return
      const contentVersion = current.contentVersion || nowIso()
      analyzeAbort?.abort()
      analyzeAbort = new AbortController()
      const signal = analyzeAbort.signal
      set((state) => ({
        running: true,
        statusMessage: '分析中',
        error: null,
        selected: 'analyze',
        run: { ...state.run, analyze: runEntry('running', 'rules') },
      }))

      const base = analyzeLink(current.source, current.comments, current.stats.platformTotal)
      const warnings = [...current.warnings]
      let llm: LinkLlmInsight | undefined

      if (isLinkLlmConfigured()) {
        let visionPairs: LinkJokePair[] = []
        if (current.platform === 'xhs' && get().images.length > 0) {
          try {
            const result = await analyzeXhsJokePairs({
              images: get().images,
              source: current.source,
              signal,
              onProgress: (done, total) => {
                set((state) => ({
                  run: {
                    ...state.run,
                    analyze: runEntry('running', 'llm', {
                      done,
                      total,
                      startedAt: state.run.analyze?.startedAt ?? Date.now(),
                    }),
                  },
                }))
              },
            })
            visionPairs = result.pairs
          } catch (error) {
            if (isAbort(error)) {
              set((state) => ({ running: false, run: { ...state.run, analyze: runEntry('aborted', 'llm') } }))
              return
            }
            warnings.push(`配图笑点拆解失败：${messageOf(error)}`)
          }
        }

        try {
          const text = await analyzeLinkText({
            source: current.source,
            comments: base.comments,
            stats: base.stats,
            platform: current.source.platform,
            signal,
          })
          llm = {
            summary: text.summary,
            insights: text.insights,
            jokePairs: dedupePairs([...visionPairs, ...text.jokePairs]),
            model: text.model,
          }
        } catch (error) {
          if (isAbort(error)) {
            set((state) => ({ running: false, run: { ...state.run, analyze: runEntry('aborted', 'llm') } }))
            return
          }
          warnings.push(`模型洞察失败，已用规则分析：${messageOf(error)}`)
          if (visionPairs.length > 0) llm = { jokePairs: dedupePairs(visionPairs) }
        }
      } else {
        warnings.push('未配置文本模型，使用规则分析')
      }

      const result = analyzeLink(current.source, base.comments, base.stats.platformTotal, llm)
      set((state) => ({
        draft: {
          ...state.draft,
          comments: result.comments,
          stats: result.stats,
          analysis: result.analysis,
          contentVersion,
          analysisVersion: contentVersion,
          confirmedVersion: '',
          previewedAt: '',
          warnings: [...new Set(warnings)].slice(0, 20),
          updatedAt: nowIso(),
        },
        run: { ...state.run, analyze: doneRun(llm ? 'llm' : 'rules'), preview: undefined },
        selected: 'review',
        running: false,
        previewOpen: false,
        statusMessage: '分析完成',
        error: null,
      }))
      await persistDraft(get().draft)
    },

    confirmAnalysis: async () => {
      const current = get().draft
      if (!current.analysis) {
        set({ error: '还没有分析结果' })
        return
      }
      if (current.analysisVersion !== current.contentVersion) {
        set({ error: '内容已更新，请重新分析后再确认' })
        return
      }
      set((state) => ({
        draft: { ...state.draft, confirmedVersion: state.draft.analysisVersion, updatedAt: nowIso() },
        run: { ...state.run, review: doneRun('confirm') },
        error: null,
        statusMessage: '已确认，正在打开预览',
      }))
      await persistDraft(get().draft)
      await get().openPreview()
    },

    openPreview: async () => {
      const current = get().draft
      if (!current.analysis) {
        set({ error: '还没有分析结果' })
        return
      }
      if (!isConfirmed(current)) {
        set({ error: '先确认分析结果，再打开预览' })
        return
      }
      if (hasStaleAnalysis(current)) {
        set({ error: '内容已更新，请重新分析并确认' })
        return
      }
      set((state) => ({
        previewOpen: true,
        selected: 'preview',
        draft: { ...state.draft, previewedAt: nowIso(), updatedAt: nowIso() },
        run: { ...state.run, preview: doneRun('open') },
        error: null,
        statusMessage: '已打开预览',
      }))
      await persistDraft(get().draft)
    },

    closePreview: () => set({ previewOpen: false }),

    loadHistory: async () => {
      try {
        set({ history: await listLinkProjects() })
      } catch (error) {
        set({ error: `读取历史失败：${messageOf(error)}` })
      }
    },

    loadProject: async (id) => {
      try {
        const record = await getLinkProject(id)
        if (!record) {
          set({ error: '记录不存在或已删除' })
          return
        }
        const nodes = deriveLinkNodes({ draft: record.draft, run: {} })
        const target =
          nodes.find((node) => node.status === 'error') ??
          nodes.find((node) => node.status === 'waiting_human') ??
          nodes.find((node) => node.status === 'ready') ??
          nodes[nodes.length - 1]
        set({
          draft: record.draft,
          run: {},
          selected: target?.id ?? 'link',
          images: [],
          jobId: null,
          running: false,
          previewOpen: false,
          statusMessage: '',
          error: null,
        })
      } catch (error) {
        set({ error: `打开记录失败：${messageOf(error)}` })
      }
    },

    deleteProject: async (id) => {
      try {
        await deleteLinkProject(id)
        await get().loadHistory()
        if (get().draft.id === id) get().newDraft()
      } catch (error) {
        set({ error: `删除失败：${messageOf(error)}` })
      }
    },

    newDraft: () => {
      get().stop()
      set({
        draft: createEmptyLinkDraft(),
        run: {},
        selected: 'link',
        images: [],
        jobId: null,
        running: false,
        previewOpen: false,
        statusMessage: '',
        error: null,
      })
    },

    checkHealth: async () => {
      try {
        set({ health: await checkLinkHealth() })
      } catch {
        set({ health: { ego: false, platforms: [] } })
      }
    },

    saveCurrent: async () => {
      const current = get().draft
      if (!current.url && !current.source) return
      await persistDraft(current)
    },
  }
})
