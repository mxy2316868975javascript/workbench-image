/** 封面审核：对照 CoverSpec 检查背景层、单角色槽位或整张插画的元素、清晰度、文字污染与对应关系。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { chatJson } from '../openai/json.ts'
import { buildCoverAuditChecklist, type CoverAuditResult, type CoverCast, parseCoverAudit } from './cover-director.ts'
import type { CoverSpec } from './cover-spec.ts'

const AUDIT_PROMPT = `你在审核一张新生成的封面插画底图（尚未叠加任何程序文字）。这张底图必须是完全无文字的纯插画。
只输出 JSON：
{"passed": true, "missing": ["硬性不合格项：缺失人物/元素、任何文字污染、人物遮挡标题区或明显畸形"], "issues": ["建议优化的软性问题，如画风不统一、细节不足"]}
规则：
- 最高优先级硬规则：插画底图里绝对不能出现任何可辨认文字，包括中文/英文/数字/伪文字/书法字/标题/副标题/标签/招牌/包装字/屏幕字/印章/水印/签名；无论位置、大小、清晰度，只要像文字就写进 missing，不要因为书法字、装饰字或看不懂而放过。程序会在底图之上单独叠加主标题，底图本身不能有任何文字。
- 重点检查顶部标题区、副标题/系列/期数原本的预留区、四角、人物名牌、包装、招牌、屏幕、对话框和印章位置；这些区域出现任何文字痕迹都写进 missing。
- 人物数量、每个角色的职能/道具/吉祥物、元素清单里的每项都必须存在；少一个就写进 missing。
- 人物必须清楚可辨：轮廓完整、面部五官清晰、不粘连、不重复；在保持既有分区和标题区的前提下允许自然前后景遮挡与人物错落，但每个角色的脸、关键动作和标志道具必须清晰可辨，不能互相遮脸、挤成一团、融合、多手多脚、重复或缺项；出现这些情况写进 missing。
- 封面默认风格为暖米白纸底、粗黑闭合轮廓线的扁平手绘插画，平涂暖色块配少量简洁阴影，多人物/场景/道具拼贴且细节丰富；不要因为线条干净、平涂或扁平而误判为细节不足。画风明显偏离为水彩晕染、彩铅颗粒、厚涂油画、写实照片、3D、霓虹高饱和或极简纯色背景时写进 issues。
- 文字预留区必须保持干净、没有人物或关键元素遮挡、裁切；被遮挡或被文字占用写进 missing。
- 画面明显缺少必要人物/元素、细节缺失或清晰度低写进 missing；画风不统一、构图观感欠佳等建议写进 issues。
- 没有问题时 missing 和 issues 都输出空数组。`

async function requestCoverAudit(input: {
  systemPrompt: string
  checklist: string
  dataUrl: string
  signal?: AbortSignal
  logLabel: string
}): Promise<CoverAuditResult> {
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法审核封面' })
  }
  const content: ChatContentPart[] = [
    { type: 'text', text: input.checklist },
    { type: 'image_url', image_url: { url: input.dataUrl, detail: 'high' } },
  ]
  const messages: ChatMessage[] = [
    { role: 'system', content: input.systemPrompt },
    { role: 'user', content },
  ]
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages,
      temperature: 0.1,
      stream: false,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 2_000,
      maxMaxTokens: 4_000,
      retryPrompt: '上次输出无法解析。请只输出 JSON：{"passed":true,"missing":[],"issues":[]}。',
      parse: (raw) => parseCoverAudit(extractJson(raw)),
      signal: input.signal,
      connectTimeoutMs: 90_000,
      idleTimeoutMs: 180_000,
      logLabel: input.logLabel,
    },
  )
  return result.data
}

/** 视觉审核整张插画：元素/人物/版式/细节/文字污染。 */
export async function auditCoverImage(input: {
  dataUrl: string
  spec: CoverSpec
  cast: CoverCast
  styleNote?: string
  forbiddenCopy?: string[]
  signal?: AbortSignal
}): Promise<CoverAuditResult> {
  const checklist = buildCoverAuditChecklist(input)
  return requestCoverAudit({
    systemPrompt: AUDIT_PROMPT,
    checklist,
    dataUrl: input.dataUrl,
    signal: input.signal,
    logLabel: '链接拆解·封面元素审核',
  })
}
