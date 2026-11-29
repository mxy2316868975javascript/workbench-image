/**
 * 仿制/改款方案：由服装拆解端点生成明确改动清单和英文生图 Prompt。
 * 强制至少一项改动，并在渲染 Prompt 固定加入不复刻、不出现品牌标识的约束。
 */
import { contentToText, requestChatJson, type ChatChoice } from '../chat-client'
import { extractJson } from '../llm'
import type { OperationTrace } from '../operation-log'
import { GARMENT_CATEGORY_LABELS, GARMENT_VARIANT_PRESET_LABELS, pickVariantChanges } from './spec'
import { createTimeoutSignal } from '../request-timeout'
import { garmentErrorMessage } from './errors'
import type { GarmentSettings, GarmentSpec, GarmentVariantChange, GarmentVariantPreset } from './types'

export const VARIANT_PRESET_HINTS: Record<GarmentVariantPreset, string> = {
  color: '例如：主色换成雾霾蓝，保留白色细节和原辅料配色关系',
  fabric: '例如：改成更挺括的斜纹棉，保持廓形与结构不变',
  detail: '例如：领型改成小方领，口袋改成贴袋，门襟改成暗门襟',
  silhouette: '例如：松量加大成微 oversize，衣长缩短到腰下 5cm',
}

const VARIANT_MAX_TOKENS = 2500
/** 改款方案也是推理模型，给 6 分钟；超时后可重试 */
const VARIANT_TIMEOUT_MS = 6 * 60 * 1000

export const GARMENT_VARIANT_SYSTEM_PROMPT = [
  '你是服装改款策划。用户会给出一份服装拆解 spec 和一个改动方向，请提出可执行的改款方案。',
  '必须给出 1 到 4 项明确改动，每项写清改的是哪个部位/属性、原状态 from 和新状态 to。',
  '改动只能来自颜色、面料、局部细节、廓形或松量，不要改品类。',
  '不要复制原图构图、背景、姿势，不要出现品牌 logo、文字或独占印花。',
  'prompt 用英文写，是一条可直接生图的成衣商品图描述：品类、版型、结构细节、面料、颜色、拍摄方式；不要写图上文字或排版。',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"name":"中文短名，6-12 字","changes":[{"field":"部位或属性","from":"原状态","to":"新状态"}],"prompt":"English render prompt"}',
].join('\n')

export interface GarmentVariantPlan {
  name: string
  changes: GarmentVariantChange[]
  prompt: string
}

function specBlock(spec: GarmentSpec): string {
  return [
    `品类：${GARMENT_CATEGORY_LABELS[spec.category]}`,
    spec.silhouette && `廓形：${spec.silhouette}`,
    spec.fit && `松量：${spec.fit}`,
    spec.length && `衣长：${spec.length}`,
    spec.collar && `领型：${spec.collar}`,
    spec.sleeves && `袖型：${spec.sleeves}`,
    spec.placket && `门襟：${spec.placket}`,
    spec.pockets && `口袋：${spec.pockets}`,
    spec.hem && `下摆：${spec.hem}`,
    spec.fabrics.length > 0 && `面料候选：${spec.fabrics.join('、')}`,
    spec.crafts.length > 0 && `工艺：${spec.crafts.join('、')}`,
    spec.colors.length > 0 &&
      `配色：${spec.colors.map((color) => `${color.name}${color.hex ? ` ${color.hex}` : ''}`).join('、')}`,
    spec.pattern && `图案：${spec.pattern}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function buildVariantUserPrompt(
  spec: GarmentSpec,
  preset: GarmentVariantPreset,
  requirement: string,
): string {
  return [
    `服装拆解：\n${specBlock(spec)}`,
    `改动方向：${GARMENT_VARIANT_PRESET_LABELS[preset]}`,
    `参考写法：${VARIANT_PRESET_HINTS[preset]}`,
    `补充要求：${requirement.trim() || '未填写，请按改动方向提出一个具体方案'}`,
    '请输出改款方案 JSON。',
  ].join('\n\n')
}

export function parseGarmentVariantPlan(text: string, preset: GarmentVariantPreset): GarmentVariantPlan {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回改款方案')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的改款方案不是合法 JSON，请重试')
  }
  const changes = pickVariantChanges(json.changes)
  if (changes.length === 0) {
    throw new Error('改款方案没有任何明确改动，请补充要求后重试')
  }
  const prompt = typeof json.prompt === 'string' ? json.prompt.trim() : ''
  if (!prompt) throw new Error('改款方案缺少英文生图 Prompt，请重试')
  const name = typeof json.name === 'string' && json.name.trim() ? json.name.trim().slice(0, 60) : `${preset}方案`
  return { name, changes, prompt }
}

/** 渲染前统一加约束，用户手改的 Prompt 也不会绕过；重复调用不会叠加 */
export function buildVariantRenderPrompt(plan: Pick<GarmentVariantPlan, 'prompt'>): string {
  const prompt = plan.prompt.trim()
  const guard = 'No logo, no brand marks, no text, no watermark'
  if (prompt.includes(guard)) return prompt
  return [
    prompt,
    'Product photo of the redesigned garment as the single subject, clean neutral studio background.',
    "Do not reproduce the source photo's composition, background, props or model pose.",
    'No logo, no brand marks, no text, no watermark, no replica of any distinctive copyrighted print or graphic.',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface GenerateVariantPlanOptions {
  settings: GarmentSettings
  spec: GarmentSpec
  preset: GarmentVariantPreset
  requirement: string
  signal?: AbortSignal
  trace?: OperationTrace
}

export async function generateGarmentVariantPlan(options: GenerateVariantPlanOptions): Promise<GarmentVariantPlan> {
  const base = options.settings.baseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置服装拆解端点')
  if (!options.settings.model.trim()) throw new Error('还没有配置服装拆解模型')

  const timeout = createTimeoutSignal(options.signal, VARIANT_TIMEOUT_MS)
  let choice: ChatChoice
  try {
    choice = await requestChatJson({
      baseUrl: base,
      apiKey: options.settings.apiKey,
      model: options.settings.model,
      messages: [
        { role: 'system', content: GARMENT_VARIANT_SYSTEM_PROMPT },
        { role: 'user', content: buildVariantUserPrompt(options.spec, options.preset, options.requirement) },
      ],
      temperature: 0.6,
      maxTokens: VARIANT_MAX_TOKENS,
      signal: timeout.signal,
      trace: options.trace,
    })
  } catch (err) {
    if (timeout.timedOut()) {
      options.trace?.event('error', 'timeout', '改款方案请求超时')
      throw new Error('改款方案请求超时（6 分钟），模型没有返回；请重试或换更快的文本模型')
    }
    throw new Error(garmentErrorMessage(err))
  } finally {
    timeout.dispose()
  }
  if (choice.finishReason === 'length') {
    options.trace?.event('error', 'parse', '改款方案输出被 max_tokens 截断')
    throw new Error('改款方案被截断，没有生成完整；请重试')
  }
  return parseGarmentVariantPlan(contentToText(choice.content), options.preset)
}
