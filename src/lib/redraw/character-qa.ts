/** 双格画面质检：检查角色识别锚点、细节丰富度、表达度、人物变化、配角、场景层次和系列重复。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { ChatContentPart } from '../openai/index.ts'

export interface CharacterQaResult {
  passed: boolean
  missing: string[]
  detailIssues: string[]
  richnessIssues: string[]
  seriesIssues: string[]
  expressivenessIssues: string[]
  characterChangeIssues: string[]
  companionIssues: string[]
  sceneDepthIssues: string[]
  /** 可选整体质量评分 0–100；旧 QA JSON 可缺省 */
  score?: number
  suggestion: string
}

export interface AuditRedrawCharacterInput {
  image: string
  referenceImages?: string[]
  character: string
  /** 本张文案和分镜字段（scene/lighting/layers/shot/staging/emotionBeat/companion 等） */
  briefText?: string
  /** 系列视觉规划摘要与相邻卡片变化要求 */
  seriesText?: string
  /** 角色卡补充上下文（notes/expressions/poses/acting 等） */
  extraContext?: string
  /** 角色卡是否允许出现配角 */
  companionAllowed?: boolean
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
  const data = extractJson(raw, '画面质检')
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError({ kind: 'validation', message: '画面质检结果不是 JSON 对象' })
  }
  const record = data as Record<string, unknown>
  const missing = readStringList(record.missing)
  const detailIssues = readStringList(record.detailIssues)
  const richnessIssues = readStringList(record.richnessIssues)
  const seriesIssues = readStringList(record.seriesIssues)
  const expressivenessIssues = readStringList(record.expressivenessIssues)
  const characterChangeIssues = readStringList(record.characterChangeIssues)
  const companionIssues = readStringList(record.companionIssues)
  const sceneDepthIssues = readStringList(record.sceneDepthIssues)
  const suggestion = typeof record.suggestion === 'string' ? record.suggestion.trim() : ''
  const rawScore = typeof record.score === 'number' ? record.score : Number(record.score)
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : undefined
  const passed =
    record.passed === true &&
    missing.length === 0 &&
    detailIssues.length === 0 &&
    richnessIssues.length === 0 &&
    seriesIssues.length === 0 &&
    expressivenessIssues.length === 0 &&
    characterChangeIssues.length === 0 &&
    companionIssues.length === 0 &&
    sceneDepthIssues.length === 0
  const fallbackSuggestion = passed
    ? ''
    : [
        missing.length > 0 ? `补齐缺失锚点：${missing.join('、')}` : '',
        detailIssues.join('；'),
        richnessIssues.join('；'),
        seriesIssues.join('；'),
        expressivenessIssues.join('；'),
        characterChangeIssues.join('；'),
        companionIssues.join('；'),
        sceneDepthIssues.join('；'),
      ]
        .filter(Boolean)
        .join('；')
  return {
    passed,
    missing,
    detailIssues,
    richnessIssues,
    seriesIssues,
    expressivenessIssues,
    characterChangeIssues,
    companionIssues,
    sceneDepthIssues,
    ...(score !== undefined ? { score } : {}),
    suggestion: suggestion || fallbackSuggestion,
  }
}

/** 把结构化 QA 问题汇总成可读反馈，供工作台展示和下一版重做提示词使用。 */
export function formatCharacterQaFeedback(result: CharacterQaResult): string {
  const parts: string[] = []
  if (result.missing.length > 0) parts.push(`角色锚点缺失：${result.missing.join('、')}`)
  if (result.detailIssues.length > 0) parts.push(`角色细节：${result.detailIssues.join('；')}`)
  if (result.richnessIssues.length > 0) parts.push(`画面丰富度：${result.richnessIssues.join('；')}`)
  if (result.seriesIssues.length > 0) parts.push(`系列变化：${result.seriesIssues.join('；')}`)
  if (result.expressivenessIssues.length > 0) parts.push(`表达度：${result.expressivenessIssues.join('；')}`)
  if (result.characterChangeIssues.length > 0) parts.push(`人物变化：${result.characterChangeIssues.join('；')}`)
  if (result.companionIssues.length > 0) parts.push(`配角表现：${result.companionIssues.join('；')}`)
  if (result.sceneDepthIssues.length > 0) parts.push(`场景层次：${result.sceneDepthIssues.join('；')}`)
  if (result.suggestion) parts.push(`综合建议：${result.suggestion}`)
  if (parts.length === 0 && !result.passed) return '画面质检未通过，请按角色设定和分镜补齐细节'
  return parts.join('；')
}

export function buildCharacterQaPrompt(
  character: string,
  briefText = '',
  seriesText = '',
  options: { extraContext?: string; companionAllowed?: boolean } = {},
): string {
  const spec = character.trim().slice(0, 1800) || '按参考图中的角色设定检查'
  const extra = options.extraContext?.trim() ? options.extraContext.trim().slice(0, 900) : ''
  const companionRule =
    options.companionAllowed === false
      ? '当前角色卡禁止配角：画面中不得出现任何额外角色、小动物或小精灵，出现即写入 companionIssues。'
      : '对照本卡 companion 字段：计划有配角时必须出现并完成职责互动；计划“无额外配角”时不得多出角色。'
  const sections = [
    `角色设定：\n${spec}`,
    extra ? `角色补充上下文：\n${extra}` : '',
    briefText.trim() ? `本张文案与分镜：\n${briefText.trim().slice(0, 2000)}` : '',
    seriesText.trim() ? `系列视觉规划与变化要求：\n${seriesText.trim().slice(0, 2000)}` : '',
  ].filter(Boolean)
  return `你是角色设定与插画丰富度审核员。请对照角色设定、参考图、本张分镜和系列规划，检查最后一张成图中的上下两格画面。注意：画面顶部叠字区的标题文字由程序后期叠加，不属于插画内容，不要把它当作文字污染；只检查插画区域。

${sections.join('\n\n')}

检查项：
- 识别锚点：按角色设定里的标志物、服装分件、印花、配色、头身比例、肢体/鳍尾结构逐项核对，缺失的具体项写入 missing。
- 角色细节：材质纹理、服装层次、配饰、表情和动作细节是否清楚可见；是否被简化成纯色块、无描边剪影、大头 Q 版或只有一个圆头和身体；写入 detailIssues。
- 画面丰富度：是否有具体环境或背景、前景/中景/背景层次、明确光源方向与投影、2–3 个语义道具与角色发生互动、材质和环境细节；是否画面过空只剩角色和空白纸面，或堆满遮挡主体；写入 richnessIssues。
- 系列变化：对照系列规划与相邻卡片的场景、景别、构图和色调，检查是否高度重复或所有卡都是同一种正面构图；写入 seriesIssues。
- 表达度：对照 emotionBeat、expression、action，检查情绪是否匹配、视线方向/身体朝向/重心变化是否清楚，是否仍沿用默认张嘴大笑或看镜头；写入 expressivenessIssues。
- 人物变化：对照 characterChange 检查是否真的出现至少 2 处可见变化（配饰、服装状态、材质细节、姿态或表情），且没有改变固定锚点；写入 characterChangeIssues。
- 配角表现：${companionRule} 配角必须与主角或道具发生明确互动，体型不抢主体、不遮挡固定标志物；写入 companionIssues。
- 场景层次：检查 landmark 场景地标是否可辨认、foreground 前景遮挡是否出现且不遮脸/不占顶部叠字区、前中后景和光影方向是否成立；写入 sceneDepthIssues。
- 物种一致性：不能变成人类或其他物种，不能画出人类头发、皮肤、手指等不属于角色的结构。
- 插画区域不能出现文字、字母、数字、水印或印章；顶部后期叠加的标题文字不算违规。
- 只有所有问题数组都为空且 passed 才能为 true；suggestion 用中文写出下一版重生成需要补的具体细节，尽量具体到部位、道具、光影、背景层次、情绪、人物变化、配角或镜头。score 用 0–100 表示整体画面质量，可直接给分。

只输出 JSON，不要 Markdown：
{"passed":true,"missing":[],"detailIssues":[],"richnessIssues":[],"seriesIssues":[],"expressivenessIssues":[],"characterChangeIssues":[],"companionIssues":[],"sceneDepthIssues":[],"score":90,"suggestion":""}`
}

export async function auditRedrawCharacter(input: AuditRedrawCharacterInput): Promise<CharacterQaResult> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法运行画面质检' })
  }
  const { chatJson } = await import('../openai/json.ts')
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: buildCharacterQaPrompt(input.character, input.briefText, input.seriesText, {
        extraContext: input.extraContext,
        companionAllowed: input.companionAllowed,
      }),
    },
  ]
  for (const reference of (input.referenceImages ?? []).slice(0, 2)) {
    if (!reference) continue
    content.push({ type: 'image_url', image_url: { url: reference, detail: 'high' } })
  }
  content.push({ type: 'image_url', image_url: { url: input.image, detail: 'high' } })

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。只检查画面和角色细节，不改写图片，不编造设定。' },
        { role: 'user', content },
      ],
      temperature: 0.1,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 3000,
      maxMaxTokens: 6000,
      retryPrompt:
        '只输出 JSON：{"passed":true,"missing":[],"detailIssues":[],"richnessIssues":[],"seriesIssues":[],"expressivenessIssues":[],"characterChangeIssues":[],"companionIssues":[],"sceneDepthIssues":[],"score":90,"suggestion":""}，不要代码块。',
      signal: input.signal,
      logLabel: '画面丰富度质检',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw): CharacterQaResult => parseCharacterQaJson(raw),
    },
  )
  return result.data
}
