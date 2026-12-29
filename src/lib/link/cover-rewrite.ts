/** 封面审核失败后的 LLM 提示词改写：只输出画面方案与修正重点，硬约束仍由代码固定拼接。 */
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import {
  boxPosition,
  type CoverAuditResult,
  type CoverCast,
  type CoverPromptRewrite,
  castLine,
  stripCoverCopy,
} from './cover-director.ts'
import type { CoverSpec } from './cover-spec.ts'
import { buildCoverStylePrompt } from './cover-style.ts'

export interface CoverRewriteInput {
  spec: CoverSpec
  cast: CoverCast
  styleNote?: string
  forbiddenCopy?: string[]
  audit: Pick<CoverAuditResult, 'missing' | 'issues'>
  previousPrompt: string
  attempt: number
  signal?: AbortSignal
}

export interface CoverRewriteDeps {
  call?: (input: { system: string; user: string; signal?: AbortSignal }) => Promise<string>
}

function copyLinesOf(spec: CoverSpec): string[] {
  return spec.texts.flatMap((text) =>
    text.text
      .split(/\r?\n+/)
      .map((line) => line.trim())
      .filter(Boolean),
  )
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof AppError && error.kind === 'aborted') || (error instanceof Error && error.name === 'AbortError')
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number, minLength = 1): string {
  if (typeof value !== 'string') return ''
  const chars = Array.from(value.replace(/\s+/g, ' ').trim())
  const text = (chars.length > maxLength ? chars.slice(0, maxLength).join('') : chars.join('')).trim()
  return text.length >= minLength ? text : ''
}

const REWRITE_SYSTEM_PROMPT = `你是小红书封面插画提示词的重试改写助手。上一次生成没有通过封面审核，请根据完整规格、人物清单、元素清单、审核缺失项和上一版提示词，重写并丰富画面描述，让图片模型能逐项画全。
只输出一个 JSON 对象，不要 Markdown 代码块、解释或额外字段：
{"scene":"重写并丰富后的画面方案","fixes":["本次必须补齐的具体修正点"]}
硬性规则：
- scene 必须覆盖原规格中的全部角色和全部元素，明确每个角色的数量、位置、外观、动作、道具与互动，明确每个元素的位置、形态、颜色和可见特征，补充前景/中景/背景关系，不得删减、合并或新增角色/元素，也不得改变版式分区和数量。
- fixes 针对审核未通过项逐条写出可执行的修正重点，每条指明角色/元素编号、位置和必须出现的可见特征，不要只重复“缺失”两个字。
- 画面必须保持纯插画：绝对不能出现任何中文、英文、数字、伪文字、书法字、标题、副标题、系列、期数、标签、招牌、印章、水印、签名或引号原文。
- 不输出任何被禁止的文案原文；不输出图上文字；不要画文字卡片、名牌、标签底框或边框分格。`

/** 构造封面重试改写消息；输入字段先清除标题/禁用文案，避免提示文案回流。 */
export function buildCoverRewriteMessages(input: CoverRewriteInput): { system: string; user: string } {
  const forbidden = [...new Set([...(input.forbiddenCopy ?? []), ...copyLinesOf(input.spec)].filter(Boolean))]
  const clean = (value: string) => stripCoverCopy(value, forbidden)
  const castById = new Map(input.cast.characters.map((item) => [item.id, item]))

  const characterLines = input.spec.characters.map((character, index) => {
    const castItem = castById.get(character.id)
    const role = clean(character.role)
    const description = clean(castLine(castItem, character))
    return `- 角色 ${index + 1} ${character.id}${role ? `（原职能：${role}）` : ''}位于${boxPosition(character.box)}：${description}`
  })
  const elementLines = input.spec.elements.map((element, index) => {
    const position = element.box ? `，位于${boxPosition(element.box)}` : ''
    return `- 元素 ${index + 1} ${element.id}「${clean(element.label)}」(${element.kind})${position}：${clean(element.description)}`
  })
  const zoneLines = input.spec.zones.map(
    (zone, index) => `- 区域 ${index + 1}「${clean(zone.label)}」${boxPosition(zone.box)}：${clean(zone.description)}`,
  )
  const missing = input.audit.missing.map(clean).filter(Boolean)
  const issues = input.audit.issues.map(clean).filter(Boolean)

  const user = [
    `重试轮次：第 ${input.attempt} 次重绘`,
    `封面画风要求：${clean(buildCoverStylePrompt(input.styleNote))}`,
    `背景与底纹：${clean(input.spec.background) || '按原规格'}`,
    `视觉锚点：${input.spec.visualAnchors.map(clean).filter(Boolean).join('；') || '无'}`,
    `场景关系：${input.spec.sceneRelations.map(clean).filter(Boolean).join('；') || '无'}`,
    zoneLines.length > 0 ? `版式分区：\n${zoneLines.join('\n')}` : '版式分区：无',
    characterLines.length > 0
      ? `人物清单（共 ${input.spec.characters.length} 个角色，必须全部出现且保持数量）：\n${characterLines.join('\n')}`
      : '人物清单：本封面没有角色，不要新增人物。',
    elementLines.length > 0
      ? `元素清单（共 ${input.spec.elements.length} 项，必须全部出现且保持数量）：\n${elementLines.join('\n')}`
      : '元素清单：无',
    `画面升级目标：${input.spec.richnessTargets.map(clean).filter(Boolean).join('；') || '无'}`,
    `需要避免的问题：${input.spec.qualityGaps.map(clean).filter(Boolean).join('；') || '无'}`,
    `本次审核硬性未通过项（missing，必须全部解决）：\n${missing.length > 0 ? missing.map((item) => `- ${item}`).join('\n') : '- 无'}`,
    `本次审核建议项（issues，尽量改善）：\n${issues.length > 0 ? issues.map((item) => `- ${item}`).join('\n') : '- 无'}`,
    `上一版提示词（已清洗文案，供参考但必须重写增强）：\n${clean(input.previousPrompt).slice(0, 2500)}`,
    '请输出 JSON：{"scene":"...","fixes":["..."]}',
  ].join('\n')

  return { system: REWRITE_SYSTEM_PROMPT, user }
}

/** 解析并清洗 LLM 改写结果；空内容或残留禁用文案直接报错。 */
export function parseCoverRewriteResult(raw: string, forbiddenCopy: string[] = []): CoverPromptRewrite {
  const value = extractJson(raw, '封面提示词改写模型')
  if (!isRecord(value)) {
    throw new AppError({ kind: 'validation', message: '封面提示词改写结果不是 JSON 对象' })
  }
  const forbidden = [...new Set(forbiddenCopy.map((item) => item.trim()).filter(Boolean))]
  const clean = (text: string) => stripCoverCopy(text, forbidden)
  const scene = clean(readString(value.scene, 800))
  const fixes = (Array.isArray(value.fixes) ? value.fixes : [])
    .map((item) => clean(typeof item === 'string' ? item : ''))
    .filter(Boolean)
    .slice(0, 6)
    .map((item) => readString(item, 80))
    .filter(Boolean)
  if (!scene && fixes.length === 0) {
    throw new AppError({ kind: 'validation', message: '封面提示词改写结果为空' })
  }
  const residualTokens = forbidden.filter((token) => token.length >= 2 && !/^[标题主副系列期数文字正文]+$/.test(token))
  const combined = [scene, ...fixes].join('\n')
  if (residualTokens.some((token) => combined.includes(token))) {
    throw new AppError({ kind: 'validation', message: '封面提示词改写结果包含禁用文案' })
  }
  return { scene, fixes }
}

async function requestCoverRewrite(system: string, user: string, signal?: AbortSignal): Promise<string> {
  const { ENDPOINTS, isEndpointConfigured } = await import('../endpoints.ts')
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法改写重试提示词' })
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
      maxTokens: 3_000,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 3_000,
      maxMaxTokens: 5_000,
      parse: (raw) => raw,
      signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 120_000,
      logLabel: '链接拆解·封面重试改写提示词',
    },
  )
  return result.data
}

/** 调用 LLM 重写封面重试提示词；未配置或改写失败直接抛错，不退回纯拼接。 */
export async function rewriteCoverIllustrationPrompt(
  input: CoverRewriteInput,
  deps: CoverRewriteDeps = {},
): Promise<CoverPromptRewrite> {
  const { system, user } = buildCoverRewriteMessages(input)
  const forbidden = [...new Set([...(input.forbiddenCopy ?? []), ...copyLinesOf(input.spec)].filter(Boolean))]
  try {
    const raw = deps.call
      ? await deps.call({ system, user, signal: input.signal })
      : await requestCoverRewrite(system, user, input.signal)
    return parseCoverRewriteResult(raw, forbidden)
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
