/** 图片内容政策拦截的识别、提示词优化结果解析与有限重试。纯逻辑，不依赖网络模块。 */
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { stripHashtags } from './publish-spec.ts'

export interface LinkPromptOverrides {
  topic?: string
  illustration?: string
  styleNote?: string
  /** 卡片每格画面描述的临时改写（按分格顺序） */
  panelIllustrations?: string[]
}

export interface OptimizedLinkPrompt {
  topic: string
  illustration: string
  styleNote: string
  panelIllustrations?: string[]
}

const CONTENT_POLICY_MESSAGE_PATTERN =
  /内容政策|内容管理政策|内容安全|安全审核|安全策略|安全政策|content[\s_-]*(?:management[\s_-]*)?policy|safety[\s_-]*(?:system|policy|filter)|moderation|violat(?:e|es|ed|ing)[\s\S]{0,40}(?:policy|guidelines)/i

const PROMPT_FIELD_LIMITS = {
  topic: 120,
  illustration: 300,
  styleNote: 200,
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof AppError && error.kind === 'aborted') || (error instanceof Error && error.name === 'AbortError')
  )
}

/** 判断上游图片接口的错误是否是 400 内容政策拦截。 */
export function isContentPolicyError(error: unknown): error is AppError {
  if (!(error instanceof AppError) || error.kind !== 'http' || error.status !== 400) return false
  return CONTENT_POLICY_MESSAGE_PATTERN.test(error.message)
}

function readPromptField(value: unknown, maxLength: number, field: string): string {
  if (typeof value !== 'string') {
    throw new AppError({ kind: 'validation', message: `提示词优化结果缺少字符串字段 ${field}` })
  }
  const cleaned = stripHashtags(value).replace(/\s+/g, ' ').trim()
  const chars = Array.from(cleaned)
  return (chars.length > maxLength ? chars.slice(0, maxLength).join('') : cleaned).trim()
}

/** 解析文本模型返回的优化字段；去话题、限长，空字段允许在其余字段有效时保留为空。 */
export function parseOptimizedLinkPrompt(raw: string): OptimizedLinkPrompt {
  const value = extractJson(raw, '提示词优化模型')
  if (!isRecord(value)) {
    throw new AppError({ kind: 'validation', message: '提示词优化结果不是 JSON 对象' })
  }
  const topic = readPromptField(value.topic, PROMPT_FIELD_LIMITS.topic, 'topic')
  const illustration = readPromptField(value.illustration, PROMPT_FIELD_LIMITS.illustration, 'illustration')
  const styleNote = readPromptField(value.styleNote, PROMPT_FIELD_LIMITS.styleNote, 'styleNote')
  let panelIllustrations: string[] | undefined
  if (value.panelIllustrations !== undefined) {
    if (!Array.isArray(value.panelIllustrations) || value.panelIllustrations.length === 0) {
      throw new AppError({ kind: 'validation', message: '提示词优化结果的 panelIllustrations 必须是非空数组' })
    }
    panelIllustrations = value.panelIllustrations.map((item, index) =>
      readPromptField(item, PROMPT_FIELD_LIMITS.illustration, `panelIllustrations[${index}]`),
    )
    if (panelIllustrations.some((item) => !item)) {
      throw new AppError({ kind: 'validation', message: '提示词优化结果存在空的分格画面描述' })
    }
  }
  if (!topic && !illustration && !styleNote && !panelIllustrations) {
    throw new AppError({ kind: 'validation', message: '提示词优化结果为空' })
  }
  return { topic, illustration, styleNote, ...(panelIllustrations ? { panelIllustrations } : {}) }
}

export interface PolicyRetryInput<T> {
  /** 使用当前覆盖和参考图开关执行一次图片生成 */
  generate: (overrides: LinkPromptOverrides | undefined, useReference: boolean) => Promise<T>
  /** 初始请求是否实际带参考图 */
  hasReference: boolean
  /** 调文本模型优化主题/画面/画风；抛错则走有限回退 */
  optimize: () => Promise<LinkPromptOverrides>
  onStatus?: (message: string) => void
  onOptimized?: (overrides: LinkPromptOverrides) => void
  /** 同一张图外层校验重试时复用已得到的优化结果，避免重复调用文本模型 */
  initialOverrides?: LinkPromptOverrides
  signal?: AbortSignal
}

function createFinalPolicyError(
  original: AppError,
  context: { optimized: boolean; droppedReference: boolean; optimizationError: string | null },
): AppError {
  const actions: string[] = []
  if (context.optimized) actions.push('AI 优化提示词')
  else if (context.optimizationError) actions.push(`AI 优化提示词失败（${context.optimizationError}）`)
  if (context.droppedReference) actions.push('去掉参考图')
  const actionText = actions.length > 0 ? `已自动${actions.join('并')}后重试，` : ''
  return new AppError({
    kind: 'http',
    status: original.status,
    message: `图片被内容政策拦截；${actionText}仍失败。${original.message}`,
    detail: original.detail,
    cause: original,
  })
}

/**
 * 内容政策 400 的有限重试：
 * 原请求 → AI 优化提示词后重试（保留原参考图配置）→ 仍失败且带参考图时去掉参考图再重试。
 * 其他错误和用户中止立即传播。
 */
export async function generateWithPolicyRetry<T>(input: PolicyRetryInput<T>): Promise<T> {
  let overrides = input.initialOverrides
  let optimizeAttempted = Boolean(input.initialOverrides)
  let optimized = Boolean(input.initialOverrides)
  let optimizationError: string | null = null
  let useReference = input.hasReference
  let droppedReference = false

  for (;;) {
    try {
      return await input.generate(overrides, useReference)
    } catch (error) {
      if (!isContentPolicyError(error)) throw error
      if (!optimizeAttempted) {
        optimizeAttempted = true
        try {
          const next = await input.optimize()
          overrides = next
          optimized = true
          input.onOptimized?.(next)
          input.onStatus?.('触发图片内容政策限制，AI 优化提示词后重试')
          continue
        } catch (optimizeError) {
          if (isAbortError(optimizeError) || input.signal?.aborted) throw optimizeError
          optimizationError = messageOf(optimizeError)
          if (useReference) {
            useReference = false
            droppedReference = true
            input.onStatus?.('AI 优化提示词失败，去掉参考图重试')
            continue
          }
          throw createFinalPolicyError(error, { optimized, droppedReference, optimizationError })
        }
      }
      if (useReference) {
        useReference = false
        droppedReference = true
        input.onStatus?.(optimized ? '提示词优化后仍被拦截，去掉参考图重试' : 'AI 优化提示词失败，去掉参考图重试')
        continue
      }
      throw createFinalPolicyError(error, { optimized, droppedReference, optimizationError })
    }
  }
}
