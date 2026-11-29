/**
 * 「做一篇图文」一键链路：解析笔记 → 下载图片 → 写入反推项目 →
 * 反推风格 → 生成文章 → 创建配图项目 → 生成配图策略。
 *
 * 纯编排，不直接 import Store。所有副作用通过 ports 注入，
 * 便于用假 ports 做单测，也避免 lib 层依赖 UI 状态。
 */
import type { XhsDownloadFailure } from '../xhs-import'
import type { XhsNote } from '../xhs'

export const XHS_POST_PHASES = [
  'parse',
  'download',
  'import',
  'style',
  'article',
  'handoff',
  'plan',
] as const

export type XhsPostPhase = (typeof XHS_POST_PHASES)[number]

export const XHS_POST_PHASE_LABELS: Record<XhsPostPhase, string> = {
  parse: '解析笔记',
  download: '下载原图',
  import: '写入反推项目',
  style: '反推文案风格',
  article: '生成新文章',
  handoff: '创建配图项目',
  plan: '生成配图策略',
}

export type XhsPostPhaseStatus = 'pending' | 'running' | 'done' | 'error'

export interface XhsPostProgress {
  phase: XhsPostPhase
  status: XhsPostPhaseStatus
  /** 进度或结果说明，例如 3/8 张 */
  detail?: string
}

export interface XhsPostStepResult {
  ok: boolean
  error?: string
}

export interface XhsPostFlowInput {
  link: string
  /** 主题词；空时用笔记标题兜底 */
  keywords?: string
  /** 从失败阶段重试时，复用已解析的笔记 */
  note?: XhsNote
  /** 从失败阶段重试时，复用已下载的图片 */
  files?: File[]
  /** 从哪个阶段开始；缺省从头开始 */
  startAt?: XhsPostPhase
}

export interface XhsPostPorts {
  parse(link: string, signal: AbortSignal): Promise<{ note: XhsNote; warning?: string }>
  download(
    note: XhsNote,
    signal: AbortSignal,
    onProgress: (done: number, total: number) => void,
  ): Promise<{ files: File[]; failures: XhsDownloadFailure[] }>
  /** 开始新链路前清空当前反推项目 */
  resetProject(): void | Promise<void>
  importNote(note: XhsNote, files: File[]): Promise<XhsPostStepResult>
  reverseStyle(): Promise<XhsPostStepResult>
  generateArticle(keywords: string): Promise<XhsPostStepResult>
  handoff(): Promise<XhsPostStepResult & { projectId?: string }>
  generatePlan(): Promise<XhsPostStepResult>
}

export interface XhsPostFlowResult {
  status: 'done' | 'failed' | 'cancelled'
  phase: XhsPostPhase
  error?: string
  keywords?: string
  note?: XhsNote
  illustrationProjectId?: string
}

/** 主题词兜底顺序：用户输入 → 笔记标题 → 正文首行 → 固定词 */
export function suggestKeywords(note: XhsNote, input?: string): string {
  const explicit = input?.trim()
  if (explicit) return explicit
  const title = note.title?.trim()
  if (title) return title
  const firstLine = note.desc
    ?.split('\n')
    .map((line) => line.trim())
    .find(Boolean)
    ?.slice(0, 40)
  return firstLine || '小红书图文'
}

export async function runXhsPostFlow(
  input: XhsPostFlowInput,
  ports: XhsPostPorts,
  onProgress: (progress: XhsPostProgress) => void,
  signal: AbortSignal,
): Promise<XhsPostFlowResult> {
  const startIndex = input.startAt ? XHS_POST_PHASES.indexOf(input.startAt) : 0
  let note = input.note
  let files: File[] | null = input.files?.length ? input.files : null
  let keywords = input.keywords?.trim() ?? ''
  let illustrationProjectId: string | undefined

  const emit = (phase: XhsPostPhase, status: XhsPostPhaseStatus, detail?: string) => {
    onProgress({ phase, status, detail })
  }

  const fail = (phase: XhsPostPhase, error: unknown): XhsPostFlowResult => {
    const message = error instanceof Error ? error.message : String(error)
    emit(phase, 'error', message)
    return { status: 'failed', phase, error: message, note, keywords }
  }

  if (signal.aborted) return { status: 'cancelled', phase: 'parse', note, keywords }

  // 从头开始时先清空反推项目；从失败阶段续跑不清，避免丢掉已导入的图
  if (!input.startAt) {
    try {
      await ports.resetProject()
    } catch (err) {
      return fail('import', err)
    }
  }

  for (let index = startIndex; index < XHS_POST_PHASES.length; index++) {
    const phase = XHS_POST_PHASES[index]
    if (signal.aborted) return { status: 'cancelled', phase, note, keywords }
    emit(phase, 'running')

    try {
      switch (phase) {
        case 'parse': {
          const parsed = await ports.parse(input.link, signal)
          note = parsed.note
          keywords = suggestKeywords(note, input.keywords)
          emit('parse', 'done', `${note.images.length} 张图片`)
          break
        }
        case 'download': {
          if (!note) throw new Error('还没有解析到笔记')
          if (note.images.length === 0) throw new Error('笔记里没有可导入的图片')
          const result = await ports.download(note, signal, (done, total) => {
            emit('download', 'running', `${done}/${total}`)
          })
          if (signal.aborted) return { status: 'cancelled', phase: 'download', note, keywords }
          if (result.files.length === 0) {
            throw new Error(result.failures[0]?.message ?? '图片下载失败')
          }
          files = result.files
          emit(
            'download',
            'done',
            result.failures.length > 0
              ? `${result.files.length} 张成功，${result.failures.length} 张失败`
              : `${result.files.length} 张`,
          )
          break
        }
        case 'import': {
          if (!note) throw new Error('还没有解析到笔记')
          if (!files?.length) throw new Error('没有可导入的图片')
          const result = await ports.importNote(note, files)
          if (!result.ok) throw new Error(result.error ?? '写入反推项目失败')
          emit('import', 'done', `${files.length} 张`)
          files = null
          break
        }
        case 'style': {
          const result = await ports.reverseStyle()
          if (!result.ok) throw new Error(result.error ?? '反推风格失败')
          emit('style', 'done')
          break
        }
        case 'article': {
          const result = await ports.generateArticle(keywords)
          if (!result.ok) throw new Error(result.error ?? '生成文章失败')
          emit('article', 'done', keywords)
          break
        }
        case 'handoff': {
          const result = await ports.handoff()
          if (!result.ok) throw new Error(result.error ?? '创建配图项目失败')
          illustrationProjectId = result.projectId
          emit('handoff', 'done')
          break
        }
        case 'plan': {
          const result = await ports.generatePlan()
          if (!result.ok) throw new Error(result.error ?? '生成配图策略失败')
          emit('plan', 'done')
          break
        }
      }
    } catch (err) {
      if (signal.aborted) return { status: 'cancelled', phase, note, keywords }
      return fail(phase, err)
    }
  }

  return { status: 'done', phase: 'plan', note, keywords, illustrationProjectId }
}
