/**
 * 服装拆解的视觉分析：一次请求输出结构化 spec、部件表和不确定项。
 * 只使用服装拆解专用端点（gemini-4-argon），不回退到反推或正文配图模型。
 */
import { serializeBlob } from '../backup'
import { contentToText, requestChatJson, type ChatChoice } from '../chat-client'
import { makeVisionBlob } from '../image-utils'
import { extractJson } from '../llm'
import type { OperationTrace } from '../operation-log'
import { buildAnalysisResult, GARMENT_SOURCE_VIEW_LABELS } from './spec'
import { createTimeoutSignal } from '../request-timeout'
import { garmentErrorMessage } from './errors'
import type { GarmentAnalysisResult, GarmentSettings, GarmentSource } from './types'

/** 单次分析最多发 6 张图，避免请求过大和模型漏看 */
export const MAX_ANALYSIS_IMAGES = 6
/** 图片 data URL 总量上限，超过就丢后面的细节图 */
const MAX_ANALYSIS_BYTES = 12 * 1024 * 1024
const ANALYSIS_MAX_TOKENS = 8000
/** 多图视觉拆解很慢，给 6 分钟；超时后可重试 */
const ANALYSIS_TIMEOUT_MS = 6 * 60 * 1000

export const GARMENT_ANALYSIS_SYSTEM_PROMPT = [
  '你是服装结构与工艺拆解专家。用户会给出同一件上装/外套的多张商品图（正面、背面、细节），请拆解成可复用的设计信息。',
  '只描述图片中真实可见的内容。看不清、被遮挡或图片没拍到的部分不要猜，留空并写入 unknowns。',
  '品类只允许以下 6 个值之一：tshirt（T恤）、shirt（衬衫）、knit（针织衫）、hoodie（卫衣）、jacket（夹克）、coat（大衣）。无法确定时选最接近的，并在 categoryNote 说明依据。',
  '面料只给候选名称（如棉、羊毛、涤纶、锦纶、真丝、亚麻、牛仔、抓绒），不要给成分百分比、克重或纱支。',
  '工艺只写可见的：明线、双针压线、罗纹、拼接、绗缝、锁边等。',
  '颜色给中文色名、近似 hex 和覆盖面积；hex 不确定时给最接近的近似值。',
  '品牌标识只记录位置和类型（例如「左胸可见字母刺绣标识」），不要逐字转录 logo 文字。',
  '部件用中文命名，evidence 只能是 visible（多张图里清晰可见）、inferred（由结构或多图关系推定）、assumed（图片没拍到，按常规结构假设）。',
  '禁止输出尺寸、纸样、缝份、克重、成分比例或任何可投产的参数。',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"spec":{"category":"shirt","categoryNote":"品类判断依据","silhouette":"廓形","fit":"松量","length":"衣长","collar":"领型","sleeves":"袖型与袖长","cuffs":"袖口","placket":"门襟与开合","pockets":"口袋","hem":"下摆","seams":["分割线"],"lining":"里布（未拍到就留空）","fabrics":["面料候选"],"weight":"厚薄","stretch":"弹性","sheen":"光泽","crafts":["可见工艺"],"trims":["辅料"],"colors":[{"name":"颜色名","hex":"#rrggbb","area":"覆盖面积"}],"pattern":"图案或纯色","brandMarks":["标识位置与类型"],"unknowns":["无法确认的信息"],"summary":"一句话风格判断"},"parts":[{"name":"前片","role":"结构作用","evidence":"visible"}],"warnings":["需要人工注意的点"]}',
].join('\n')

export interface AnalyzeGarmentOptions {
  sources: GarmentSource[]
  settings: GarmentSettings
  signal?: AbortSignal
  trace?: OperationTrace
}

export interface PreparedAnalysisRequest {
  text: string
  images: string[]
  droppedCount: number
}

export async function prepareAnalysisRequest(sources: GarmentSource[]): Promise<PreparedAnalysisRequest> {
  if (sources.length === 0) throw new Error('请先上传至少一张服装图片')
  const accepted: Array<{ url: string; view: GarmentSource['view'] }> = []
  let totalBytes = 0

  for (const source of sources.slice(0, MAX_ANALYSIS_IMAGES)) {
    const visionBlob = await makeVisionBlob(source.blob)
    const serialized = await serializeBlob(visionBlob)
    if (totalBytes + serialized.dataUrl.length > MAX_ANALYSIS_BYTES) continue
    totalBytes += serialized.dataUrl.length
    accepted.push({ url: serialized.dataUrl, view: source.view })
  }

  if (accepted.length === 0) throw new Error('图片压缩后仍然过大，请换更小的图片')

  const droppedCount = sources.length - accepted.length
  const labels = accepted
    .map((item, index) => `图${index + 1}（${GARMENT_SOURCE_VIEW_LABELS[item.view]}）`)
    .join('、')
  const text = [
    `共 ${accepted.length} 张图，按顺序为：${labels}。`,
    droppedCount > 0 ? `还有 ${droppedCount} 张图因体积或数量限制未提交，请在 unknowns 里注明这些视角缺失。` : '',
    '请拆解这件服装，输出 spec、parts 和 warnings。',
  ]
    .filter(Boolean)
    .join('\n')

  return { text, images: accepted.map((item) => item.url), droppedCount }
}

/** 解析模型输出；非法 JSON 或缺少 spec 时给出可重试错误 */
export function parseGarmentAnalysis(text: string): GarmentAnalysisResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回拆解结果')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的拆解结果不是合法 JSON，请重试')
  }
  if (!json.spec || typeof json.spec !== 'object') {
    throw new Error('模型返回缺少 spec，请重试')
  }
  const result = buildAnalysisResult(json.spec, json.parts, json.warnings)
  if (!result.spec.summary && result.spec.colors.length === 0) {
    throw new Error('模型返回的拆解信息过少，请换更清晰的图片或重试')
  }
  return result
}

export async function analyzeGarment(options: AnalyzeGarmentOptions): Promise<GarmentAnalysisResult> {
  const base = options.settings.baseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置服装拆解端点')
  if (!options.settings.model.trim()) throw new Error('还没有配置服装拆解模型')

  const request = await prepareAnalysisRequest(options.sources)
  const content: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> = [
    { type: 'text', text: request.text },
    ...request.images.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
  ]

  const timeout = createTimeoutSignal(options.signal, ANALYSIS_TIMEOUT_MS)
  let choice: ChatChoice
  try {
    choice = await requestChatJson({
      baseUrl: base,
      apiKey: options.settings.apiKey,
      model: options.settings.model,
      messages: [
        { role: 'system', content: GARMENT_ANALYSIS_SYSTEM_PROMPT },
        { role: 'user', content },
      ],
      temperature: 0.2,
      maxTokens: ANALYSIS_MAX_TOKENS,
      signal: timeout.signal,
      trace: options.trace,
    })
  } catch (err) {
    if (timeout.timedOut()) {
      options.trace?.event('error', 'timeout', '服装拆解请求超时')
      throw new Error('拆解请求超时（6 分钟），模型没有返回；请重试或换更快的多模态模型')
    }
    throw new Error(garmentErrorMessage(err))
  } finally {
    timeout.dispose()
  }
  if (choice.finishReason === 'length') {
    options.trace?.event('error', 'parse', '服装拆解输出被 max_tokens 截断')
    throw new Error('拆解结果被截断，没有生成完整；请减少图片数量后重试')
  }
  const result = parseGarmentAnalysis(contentToText(choice.content))
  if (request.droppedCount > 0) {
    result.warnings = [...result.warnings, `有 ${request.droppedCount} 张图未提交分析，相关视角标为未知`]
  }
  return result
}
