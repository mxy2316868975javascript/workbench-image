/** 图片内容政策拦截的识别、提示词优化结果解析与有限重试。纯逻辑，不依赖网络模块。 */
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { stripHashtags } from './publish-spec.ts'
import type { LinkImagePlan } from './types.ts'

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

export interface PromptFieldLimits {
  topic: number
  illustration: number
  styleNote: number
}

const PROMPT_FIELD_LIMITS: PromptFieldLimits = {
  topic: 120,
  illustration: 300,
  styleNote: 200,
}

export const RETRY_PROMPT_LIMITS: PromptFieldLimits = {
  topic: 120,
  illustration: 600,
  styleNote: 300,
}

export interface ParseOptimizedLinkPromptOptions {
  limits?: PromptFieldLimits
  forbiddenTerms?: string[]
}

const OPTIMIZE_IMAGE_PROMPT_SYSTEM = `你是小红书图文生图提示词的安全改写助手。
输入是当前生图模板中可能触发上游图片内容审核的字段。请在不改变原意、主体、构图、画风和语言的前提下，把措辞改成中性、客观、非血腥、非暴露、非惊悚、非医疗暗示的表达。
硬性规则：
- 只改写提供的内容字段，字段名和 JSON 结构见用户消息；不要输出解释。
- 保持输入语言，不要翻译成别的语言。
- 不新增事实、人物、数字、品牌、平台名或作者名，不写 # 或 ＃ 话题标签。
- 不要重写或输出图上必须出现的文字行；这些文字只用于理解题材，生成时仍会由程序逐字保留。
- 按输入给出的分格数量和顺序分别改写每格画面描述，不要增删分格或改变顺序。
- 如果内容本身明确违规、无法在不改变事实的前提下安全改写，就把对应字段清空。
- 只输出 JSON，不要 Markdown 代码块或解释。`

const OPTIMIZE_IMAGE_PROMPT_RETRY_SYSTEM = `你是小红书图文生图提示词的重试改写助手。
输入包含当前提示词字段、上一次生成失败原因、缺失/错配/多余文字或署名清单、上一版提示词。请在不改变原题材、主体、构图、画风、文字内容和语言的前提下，重写并丰富主题、画面和画风描述：把缺失的角色/主体/动作/道具/场景细节写完整、写具体，明确位置关系和前后景层次，避免多余文字、标签、署名和作者名。
硬性规则：
- 只改写提供的内容字段，字段名和 JSON 结构见用户消息；不要输出解释或 Markdown。
- 保持输入语言，不要翻译成别的语言。
- 不新增事实、人物、数字、品牌、平台名、作者名或署名，不写 # 或 ＃ 话题标签，不输出禁用词。
- 不要重写或输出图上必须出现的文字行；这些文字只用于理解题材，生成时仍会由程序逐字保留，不能把文字写进插画描述。
- 按输入给出的分格数量和顺序分别改写每格画面描述，不要增删分格或改变顺序。
- 必须针对失败原因和缺失清单补全画面细节，但不得删减原有主体、道具和场景要求。
- 只输出 JSON，不要 Markdown 代码块或解释。`

export interface LinkPromptFailure {
  message?: string
  missing?: string[]
  mismatched?: string[]
  extra?: string[]
  signature?: string[]
}

export interface OptimizeLinkImagePromptInput {
  planRole: LinkImagePlan['role']
  sourceTitle?: string
  topic: string
  illustration: string
  styleNote: string
  /** 卡片每格当前画面描述；position 用于提示词标签，输出按同顺序数组 */
  panels?: Array<{ position?: string; illustration: string }>
  textLines: string[]
  /** policy：内容政策安全改写；retry：失败反馈驱动的重写与丰富 */
  purpose?: 'policy' | 'retry'
  failure?: LinkPromptFailure
  /** 不能出现在改写结果里的作者名、署名或封面禁用文案 */
  forbiddenTerms?: string[]
  previousPrompt?: string
  signal?: AbortSignal
}

export interface OptimizePromptMessages {
  system: string
  user: string
  maxTokens: number
  maxMaxTokens: number
}

function cleanPromptText(value: string, terms: string[], maxLength: number): string {
  let out = stripHashtags(value)
  for (const raw of terms) {
    const term = raw.trim()
    if (term.length >= 2) out = out.split(term).join('')
  }
  const chars = Array.from(out.replace(/\s+/g, ' ').trim())
  return (chars.length > maxLength ? chars.slice(0, maxLength).join('') : chars.join('')).trim()
}

export function buildOptimizePromptMessages(input: OptimizeLinkImagePromptInput): OptimizePromptMessages {
  const retry = input.purpose === 'retry'
  const terms = input.forbiddenTerms ?? []
  const panelSpecs = input.panels ?? []
  const panels = panelSpecs.map((panel) => panel.illustration.trim()).filter(Boolean)
  const hasPanels = panels.length > 0
  const outputShape = hasPanels
    ? `{"topic":"...","illustration":"...","styleNote":"...","panelIllustrations":[${panelSpecs
        .map((_, index) => `"第 ${index + 1} 格画面描述"`)
        .join(',')}]}`
    : '{"topic":"...","illustration":"...","styleNote":"..."}'
  const failureLines: string[] = []
  if (input.failure) {
    if (input.failure.message?.trim()) {
      failureLines.push(`失败原因：${cleanPromptText(input.failure.message, terms, 500)}`)
    }
    const addList = (label: string, values?: string[]) => {
      const items = (values ?? [])
        .map((value) => cleanPromptText(value, terms, 200))
        .filter(Boolean)
        .slice(0, 20)
      if (items.length > 0) failureLines.push(`${label}：${items.join('；')}`)
    }
    addList('缺失或未显示的文字', input.failure.missing)
    addList('错字或错配文字', input.failure.mismatched)
    addList('多余文字', input.failure.extra)
    addList('检测到的署名', input.failure.signature)
  }
  const previousPrompt = input.previousPrompt ? cleanPromptText(input.previousPrompt, terms, 1_500) : ''
  const user = [
    `图片类型：${input.planRole === 'cover' ? '封面' : '内容卡片'}`,
    '语言：简体中文',
    `原标题：${cleanPromptText(input.sourceTitle?.trim() || '无', terms, 200)}`,
    `当前主题：${cleanPromptText(input.topic.trim() || '无', terms, 300)}`,
    `当前画面描述：${cleanPromptText(input.illustration.trim() || '无', terms, 1_000)}`,
    `当前画风说明：${cleanPromptText(input.styleNote.trim() || '无', terms, 600)}`,
    ...(hasPanels
      ? [
          '当前分格画面（请按相同顺序输出 panelIllustrations）：',
          ...panelSpecs.map(
            (panel, index) =>
              `- ${panel.position?.trim() || `第 ${index + 1} 格`}：${cleanPromptText(panel.illustration.trim(), terms, 600)}`,
          ),
        ]
      : []),
    ...(failureLines.length > 0
      ? ['上一次生成失败反馈（用于改写提示词，不要把失败信息当作画面文字）：', ...failureLines]
      : []),
    ...(previousPrompt ? [`上一版提示词（已清洗禁用词，可参考但必须重写增强）：${previousPrompt}`] : []),
    `请输出 JSON 结构：${outputShape}`,
    '图上必须出现的文字（只用于理解题材，不要改写也不要回显）：',
    input.textLines.length > 0
      ? input.textLines
          .filter((line) => line.trim())
          .slice(0, 20)
          .map((line) => `- ${line}`)
          .join('\n')
      : '无',
  ].join('\n')
  return {
    system: retry ? OPTIMIZE_IMAGE_PROMPT_RETRY_SYSTEM : OPTIMIZE_IMAGE_PROMPT_SYSTEM,
    user,
    maxTokens: retry ? (hasPanels ? 3_000 : 2_000) : hasPanels ? 2_000 : 1_200,
    maxMaxTokens: retry ? (hasPanels ? 5_000 : 4_000) : hasPanels ? 4_000 : 2_400,
  }
}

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

function cleanForbiddenTerms(text: string, terms: string[]): string {
  let out = text
  for (const raw of terms) {
    const term = raw.trim()
    if (term.length >= 2) out = out.split(term).join('')
  }
  return out.replace(/\s+/g, ' ').trim()
}

function readPromptField(value: unknown, maxLength: number, field: string, terms: string[] = []): string {
  if (typeof value !== 'string') {
    throw new AppError({ kind: 'validation', message: `提示词优化结果缺少字符串字段 ${field}` })
  }
  const cleaned = cleanForbiddenTerms(stripHashtags(value), terms)
  const chars = Array.from(cleaned)
  return (chars.length > maxLength ? chars.slice(0, maxLength).join('') : cleaned).trim()
}

/** 解析文本模型返回的优化字段；去话题、去禁用词、限长，空字段允许在其余字段有效时保留为空。 */
export function parseOptimizedLinkPrompt(
  raw: string,
  options: ParseOptimizedLinkPromptOptions = {},
): OptimizedLinkPrompt {
  const value = extractJson(raw, '提示词优化模型')
  if (!isRecord(value)) {
    throw new AppError({ kind: 'validation', message: '提示词优化结果不是 JSON 对象' })
  }
  const limits = options.limits ?? PROMPT_FIELD_LIMITS
  const terms = options.forbiddenTerms ?? []
  const topic = readPromptField(value.topic, limits.topic, 'topic', terms)
  const illustration = readPromptField(value.illustration, limits.illustration, 'illustration', terms)
  const styleNote = readPromptField(value.styleNote, limits.styleNote, 'styleNote', terms)
  let panelIllustrations: string[] | undefined
  if (value.panelIllustrations !== undefined) {
    if (!Array.isArray(value.panelIllustrations) || value.panelIllustrations.length === 0) {
      throw new AppError({ kind: 'validation', message: '提示词优化结果的 panelIllustrations 必须是非空数组' })
    }
    panelIllustrations = value.panelIllustrations.map((item, index) =>
      readPromptField(item, limits.illustration, `panelIllustrations[${index}]`, terms),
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

export interface PolicyRetryFailure {
  message: string
  attempt: number
  /** 本次重试将去掉参考图 */
  droppedReference: boolean
}

export interface PolicyRetryInput<T> {
  /** 使用当前覆盖和参考图开关执行一次图片生成 */
  generate: (overrides: LinkPromptOverrides | undefined, useReference: boolean) => Promise<T>
  /** 初始请求是否实际带参考图 */
  hasReference: boolean
  /** 每次真正重试前调用 LLM 优化主题/画面/画风；抛错直接停止重试 */
  optimize: (failure: PolicyRetryFailure) => Promise<LinkPromptOverrides>
  onStatus?: (message: string) => void
  onOptimized?: (overrides: LinkPromptOverrides) => void
  /** 外层校验重试已经得到的改写结果，作为下一次请求的基线 */
  initialOverrides?: LinkPromptOverrides
  signal?: AbortSignal
}

function createFinalPolicyError(
  original: AppError,
  context: { optimized: boolean; droppedReference: boolean; optimizationError: string | null },
): AppError {
  if (context.optimizationError) {
    return new AppError({
      kind: 'http',
      status: original.status,
      message: `图片被内容政策拦截；AI 优化提示词失败（${context.optimizationError}），已停止重试。${original.message}`,
      detail: original.detail,
      cause: original,
    })
  }
  const actions: string[] = []
  if (context.optimized) actions.push('AI 优化提示词')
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
 * 原请求 → 每次重试前都必须调用 LLM 改写提示词（第一次保留参考图；仍失败且带参考图时再次改写并去掉参考图）。
 * LLM 未配置或改写失败直接停止重试；其他错误和用户中止立即传播。
 */
export async function generateWithPolicyRetry<T>(input: PolicyRetryInput<T>): Promise<T> {
  let overrides = input.initialOverrides
  let optimized = false
  let optimizationError: string | null = null
  let useReference = input.hasReference
  let droppedReference = false
  let retries = 0

  for (;;) {
    try {
      return await input.generate(overrides, useReference)
    } catch (error) {
      if (!isContentPolicyError(error)) throw error
      if (retries >= 2 || (retries >= 1 && !useReference)) {
        throw createFinalPolicyError(error, { optimized, droppedReference, optimizationError })
      }
      const dropReference = retries >= 1 && useReference
      retries += 1
      try {
        const next = await input.optimize({
          message: error.message,
          attempt: retries,
          droppedReference: dropReference,
        })
        overrides = next
        optimized = true
        input.onOptimized?.(next)
        if (dropReference) {
          useReference = false
          droppedReference = true
        }
        input.onStatus?.(
          dropReference
            ? '提示词优化后被拦截，AI 再次改写并去掉参考图重试'
            : '触发图片内容政策限制，AI 优化提示词后重试',
        )
      } catch (optimizeError) {
        if (isAbortError(optimizeError) || input.signal?.aborted) throw optimizeError
        optimizationError = messageOf(optimizeError)
        throw createFinalPolicyError(error, { optimized, droppedReference, optimizationError })
      }
    }
  }
}
