/** 角色替换失败重试前的 LLM 提示词改写：保留硬规则，针对失败原因丰富描述。 */
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { stripHashtags } from './publish-spec.ts'
import type { LinkImagePlan } from './types.ts'

export interface RoleReplaceRewriteInput {
  prompt: string
  characterName?: string
  sourceTitle?: string
  failures: string[]
  attempt: number
  forbiddenTerms?: string[]
  signal?: AbortSignal
}

export interface RoleReplaceRewriteDeps {
  call?: (input: { system: string; user: string; signal?: AbortSignal }) => Promise<string>
}

/** 已有角色替换计划或完成记录时，再次执行视为重试，必须先经 LLM 改写提示词。 */
export function isRoleReplaceRetry(input: {
  plans: LinkImagePlan[]
  roleReplaceVersion?: string
  previewedAt?: string
}): boolean {
  return input.plans.length > 0 || Boolean(input.roleReplaceVersion) || Boolean(input.previewedAt)
}

export function roleReplaceFailureSummary(plans: LinkImagePlan[]): string[] {
  return plans
    .filter((plan) => plan.status === 'error')
    .map((plan) => `第 ${plan.index + 1} 张：${plan.error || '生成失败'}`)
}

const REWRITE_SYSTEM_PROMPT = `你是小红书角色替换生图的重试改写助手。上一次角色替换失败或效果不达标，请在不改变原任务的前提下，重写并丰富角色替换提示词，让图片模型更稳定地完成替换。
只输出一个 JSON 对象，不要 Markdown 代码块、解释或额外字段：
{"prompt":"改写后的完整角色替换提示词"}
硬性规则：
- 必须保留原任务的全部硬性规则：只替换人物、保持原图版式/分镜/构图/背景/家具道具/文字内容、角色造型与配色一致、禁止水印/署名/账号/平台标识/截图黑边/UI 元素。
- 根据失败原因补充可执行的画面要求：明确角色参考图的对应关系、替换范围、人物数量与位置、边缘融合、构图与文字保护等，避免空话和重复堆砌。
- 不新增事实、品牌、价格、作者名、账号名或水印；不写 # 或 ＃ 话题标签；不输出与角色替换无关的需求。
- 保持中文；不要输出 Markdown 或解释。`

function cleanText(value: string, terms: string[], maxLength: number): string {
  let out = stripHashtags(value)
  for (const raw of terms) {
    const term = raw.trim()
    if (term.length >= 2) out = out.split(term).join('')
  }
  const chars = Array.from(out.replace(/\s+/g, ' ').trim())
  return (chars.length > maxLength ? chars.slice(0, maxLength).join('') : chars.join('')).trim()
}

export function buildRoleReplaceRewriteMessages(input: RoleReplaceRewriteInput): { system: string; user: string } {
  const terms = input.forbiddenTerms ?? []
  const failures = input.failures
    .map((item) => cleanText(item, terms, 300))
    .filter(Boolean)
    .slice(0, 20)
  const prompt = cleanText(input.prompt, terms, 3_000)
  const user = [
    `重试轮次：第 ${input.attempt} 次角色替换`,
    `角色名：${cleanText(input.characterName || '未指定', terms, 80)}`,
    `原帖标题：${cleanText(input.sourceTitle || '未提供', terms, 200)}`,
    `原始角色替换提示词（必须保留其中硬规则并在此基础上扩写）：\n${prompt || '无'}`,
    `上一次失败原因（必须针对这些原因增强提示词，不要把失败原因原样写进画面）：\n${
      failures.length > 0
        ? failures.map((item) => `- ${item}`).join('\n')
        : '- 用户重新生成，要求提升角色一致性与保真度'
    }`,
    '请输出 JSON：{"prompt":"..."}',
  ].join('\n')
  return { system: REWRITE_SYSTEM_PROMPT, user }
}

export function parseRoleReplaceRewriteResult(raw: string, forbiddenTerms: string[] = []): string {
  const value = extractJson(raw, '角色替换提示词改写模型')
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError({ kind: 'validation', message: '角色替换提示词改写结果不是 JSON 对象' })
  }
  const prompt = cleanText(String((value as Record<string, unknown>).prompt ?? ''), forbiddenTerms, 2_500)
  if (!prompt) {
    throw new AppError({ kind: 'validation', message: '角色替换提示词改写结果为空' })
  }
  const residual = forbiddenTerms.map((item) => item.trim()).filter((item) => item.length >= 2 && prompt.includes(item))
  if (residual.length > 0) {
    throw new AppError({ kind: 'validation', message: '角色替换提示词改写结果包含禁用词' })
  }
  return prompt
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof AppError && error.kind === 'aborted') || (error instanceof Error && error.name === 'AbortError')
  )
}

async function requestRoleReplaceRewrite(system: string, user: string, signal?: AbortSignal): Promise<string> {
  const { ENDPOINTS, isEndpointConfigured } = await import('../endpoints.ts')
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法改写角色替换提示词' })
  }
  const { chatJson } = await import('../openai/json.ts')
  const result = await chatJson<string>(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.4,
      maxTokens: 2_500,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 2_500,
      maxMaxTokens: 4_000,
      parse: (raw) => raw,
      signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 120_000,
      logLabel: '链接拆解·角色替换重试改写提示词',
    },
  )
  return result.data
}

/** 调用 LLM 改写角色替换重试提示词；未配置或失败直接抛错，不退回原提示词重试。 */
export async function rewriteRoleReplacePrompt(
  input: RoleReplaceRewriteInput,
  deps: RoleReplaceRewriteDeps = {},
): Promise<string> {
  const { system, user } = buildRoleReplaceRewriteMessages(input)
  try {
    const raw = deps.call
      ? await deps.call({ system, user, signal: input.signal })
      : await requestRoleReplaceRewrite(system, user, input.signal)
    return parseRoleReplaceRewriteResult(raw, input.forbiddenTerms)
  } catch (error) {
    if (isAbortError(error) || input.signal?.aborted) throw error
    if (error instanceof AppError && error.message.includes('未配置文本模型')) throw error
    throw new AppError({
      kind: 'validation',
      message: `提示词改写失败：${messageOf(error)}`,
      detail: error instanceof AppError ? error.detail : '',
      cause: error,
    })
  }
}
