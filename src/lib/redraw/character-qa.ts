/** 双格角色质检：对照角色设定与参考图检查成图里的识别锚点、细节丰富度和物种一致性。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { ChatContentPart } from '../openai/index.ts'

export interface CharacterQaResult {
  passed: boolean
  missing: string[]
  detailIssues: string[]
  suggestion: string
}

export interface AuditRedrawCharacterInput {
  image: string
  referenceImages?: string[]
  character: string
  signal?: AbortSignal
}

function readStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, 12)
}

export function parseCharacterQaJson(raw: string): CharacterQaResult {
  const data = extractJson(raw, '角色丰富度质检')
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError({ kind: 'validation', message: '角色质检结果不是 JSON 对象' })
  }
  const record = data as Record<string, unknown>
  const missing = readStringList(record.missing)
  const detailIssues = readStringList(record.detailIssues)
  const suggestion = typeof record.suggestion === 'string' ? record.suggestion.trim() : ''
  const passed = record.passed === true && missing.length === 0 && detailIssues.length === 0
  const fallbackSuggestion = passed
    ? ''
    : [missing.length > 0 ? `补齐缺失锚点：${missing.join('、')}` : '', detailIssues.join('；')]
        .filter(Boolean)
        .join('；')
  return {
    passed,
    missing,
    detailIssues,
    suggestion: suggestion || fallbackSuggestion,
  }
}

export function buildCharacterQaPrompt(character: string): string {
  const spec = character.trim().slice(0, 1400) || '按参考图中的角色设定检查'
  return `你是角色设定审核员。请对照角色设定与参考图，检查最后一张成图中的角色。成图包含上下两格，两格都要检查。

角色设定：
${spec}

检查项：
- 识别锚点：按角色设定里的标志物、服装分件、印花、配色、头身比例、肢体/鳍尾结构逐项核对，缺失的具体项写入 missing。
- 细节丰富度：材质纹理、服装层次、配饰、表情和动作细节是否清楚可见；是否被简化成纯色块、无描边剪影、大头 Q 版或只有一个圆头和身体；具体问题写入 detailIssues。
- 物种一致性：不能变成人类或其他物种，不能画出人类头发、皮肤、手指等不属于角色的结构。
- 画面不能出现文字、字母、数字、水印或印章。
- passed 只有在没有缺失、没有细节问题时才为 true；suggestion 用中文写出下一版重生成需要补的细节，尽量具体到部位。

只输出 JSON，不要 Markdown：
{"passed":true,"missing":[],"detailIssues":[],"suggestion":""}`
}

export async function auditRedrawCharacter(input: AuditRedrawCharacterInput): Promise<CharacterQaResult> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法运行角色质检' })
  }
  const { chatJson } = await import('../openai/json.ts')
  const content: ChatContentPart[] = [{ type: 'text', text: buildCharacterQaPrompt(input.character) }]
  for (const reference of (input.referenceImages ?? []).slice(0, 2)) {
    if (!reference) continue
    content.push({ type: 'image_url', image_url: { url: reference, detail: 'high' } })
  }
  content.push({ type: 'image_url', image_url: { url: input.image, detail: 'high' } })

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。只检查角色细节，不改写图片，不编造设定。' },
        { role: 'user', content },
      ],
      temperature: 0.1,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 1600,
      maxMaxTokens: 3200,
      retryPrompt: '只输出 JSON：{"passed":true,"missing":[],"detailIssues":[],"suggestion":""}，不要代码块。',
      signal: input.signal,
      logLabel: '角色丰富度质检',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw): CharacterQaResult => parseCharacterQaJson(raw),
    },
  )
  return result.data
}
