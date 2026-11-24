/**
 * 图片反推提示词：支持单图逐张反推，也支持整组图片一次请求生成共同风格总结。
 */
import { serializeBlob } from './backup'
import { makeVisionBlob } from './image-utils'
import { extractJson } from './llm'
import { contentToText, requestChatJson } from './chat-client'
import type { ReverseAnalysis, VisionSettings } from './types'

export interface ReversePromptResult {
  prompt: string
  analysis?: ReverseAnalysis
  articleStyle?: string
  sourceText?: string
  suggestedSections?: number
  /** 2 表示整组反推返回的是纯视觉风格 Prompt，不含原角色/场景 */
  stylePromptVersion?: number
  /** 模型没有返回合法 JSON、回退成原文时的提示 */
  warning?: string
}

const MAX_VISION_DATA_URL_BYTES = 8 * 1024 * 1024
const MAX_GROUP_VISION_DATA_URL_BYTES = 12 * 1024 * 1024
// 推理模型会先消耗 reasoning token；额度给小会把 JSON 截断或只返回空 content
const SINGLE_VISION_MAX_TOKENS = 6000
const GROUP_VISION_MAX_TOKENS = 12000

export const REVERSE_SYSTEM_PROMPT = [
  '你是图像提示词反推专家。只描述图片中真实可见的内容，不要编造品牌、人物身份或不可见细节。',
  '最终 prompt 用英文书写，是可直接用于「以原图为参考的图生图」的完整提示词：',
  '包含主体、场景、风格、构图、光线、色彩、材质与画面文字；图内文字如有则原样保留。',
  '不要写“与参考图一致”“保持原图”这类空话，直接描述目标画面。',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"prompt":"final English prompt","analysis":{"subject":"中文主体描述","style":"中文风格","composition":"中文构图","lighting":"中文光线","color":"中文色彩","text":"图内文字或空字符串","negative":"建议避免的内容"}}',
].join('\n')

export const REVERSE_GROUP_SYSTEM_PROMPT = [
  '你是图文内容与组图提示词反推专家。现在会收到同一篇文章的一组图片，请把它们作为一个整体分析。',
  '只描述图片中真实可见的内容，不要编造品牌、人物身份或不可见细节。',
  'prompt 必须用英文，是一条纯视觉风格 Prompt：只描述统一媒介、线条、材质、配色、光线、单幅构图语法、文字处理、情绪和跨图一致性。',
  'prompt 里禁止出现具体角色、人物身份、动物角色、场景、道具、剧情或原文事实；这些内容会被新的原创 IP 和新文章替换。',
  '每张新图都是单幅插画：prompt 不要写上下/左右分格、两格/多格、拼图、漫画页版式或“每格标题”；文字排版只写字体/描边/配色倾向，不要求每张图都加标题。',
  'prompt 也不要写“与参考图一致”“保持原图角色”这类空话。',
  'analysis.subject 只用于记录原图主体，供用户参考，不会进入新图；analysis 的其他字段描述视觉风格。',
  'articleStyle 用中文总结原文标题风格、语气、叙事结构、段落节奏、字数、标点/emoji/话题标签和结尾互动方式。',
  'sourceText 用中文按图片顺序转录清晰可读的标题和正文，看不清的内容标记为[不清]。',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"prompt":"English style-only group prompt","analysis":{"subject":"中文主体描述","style":"中文风格","composition":"中文构图","lighting":"中文光线","color":"中文色彩","text":"图内文字或空字符串","negative":"建议避免的内容"},"articleStyle":"中文原文风格总结","sourceText":"中文原文转录","suggestedSections":7}',
].join('\n')

const EMPTY_ANALYSIS: ReverseAnalysis = {
  subject: '',
  style: '',
  composition: '',
  lighting: '',
  color: '',
  text: '',
  negative: '',
}

function pickString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeAnalysis(raw: unknown): ReverseAnalysis | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const analysis: ReverseAnalysis = {
    subject: pickString(obj.subject),
    style: pickString(obj.style),
    composition: pickString(obj.composition),
    lighting: pickString(obj.lighting),
    color: pickString(obj.color),
    text: pickString(obj.text),
    negative: pickString(obj.negative),
  }
  return Object.values(analysis).some(Boolean) ? analysis : undefined
}

function normalizeSuggestedSections(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(10, Math.max(1, Math.round(value)))
}

/** 解析模型返回的文本；JSON 失败时把原文当 Prompt，保留可用的回退路径 */
export function parseReversePromptText(text: string): ReversePromptResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回内容')
  try {
    const json = extractJson<{
      prompt?: unknown
      analysis?: unknown
      articleStyle?: unknown
      sourceText?: unknown
      suggestedSections?: unknown
    }>(content)
    const prompt = pickString(json.prompt)
    if (!prompt) throw new Error('JSON 缺少 prompt 字段')
    return {
      prompt,
      analysis: normalizeAnalysis(json.analysis),
      articleStyle: pickString(json.articleStyle) || undefined,
      sourceText: pickString(json.sourceText) || undefined,
      suggestedSections: normalizeSuggestedSections(json.suggestedSections),
      // JSON 路径才视为新链路；回退成原文时不能保证纯风格
      stylePromptVersion: 2,
    }
  } catch {
    return {
      prompt: content,
      warning: '模型未返回可解析的 JSON，已把原始文本作为 Prompt；建议检查视觉模型是否支持 JSON 输出',
    }
  }
}

async function requestVision(
  content: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>,
  settings: VisionSettings,
  options: { signal?: AbortSignal; maxTokens: number; group: boolean },
): Promise<ReversePromptResult> {
  if (!settings.visionBaseUrl.trim()) throw new Error('还没有配置反推端点')
  const choice = await requestChatJson({
    baseUrl: settings.visionBaseUrl,
    apiKey: settings.visionApiKey,
    model: settings.visionModel,
    messages: [
      { role: 'system', content: options.group ? REVERSE_GROUP_SYSTEM_PROMPT : REVERSE_SYSTEM_PROMPT },
      { role: 'user', content },
    ],
    temperature: 0.2,
    maxTokens: options.maxTokens,
    signal: options.signal,
  })
  if (choice.finishReason === 'length') {
    throw new Error(
      options.group
        ? '视觉模型输出被 max_tokens 截断，整组风格没有生成完整；请重试，或减少图片数量'
        : '视觉模型输出被 max_tokens 截断，Prompt 没有生成完整；请重试',
    )
  }
  const text = contentToText(choice.content)
  return parseReversePromptText(text)
}

/** 反推单张图片 */
export async function reversePromptFromImage(
  image: Blob,
  settings: VisionSettings,
  options: { signal?: AbortSignal } = {},
): Promise<ReversePromptResult> {
  const visionBlob = await makeVisionBlob(image)
  const serialized = await serializeBlob(visionBlob)
  if (serialized.dataUrl.length > MAX_VISION_DATA_URL_BYTES) {
    throw new Error('压缩后的图片仍然过大，请换一张更小的图片')
  }
  return requestVision(
    [
      { type: 'text', text: '请反推这张图片的生成提示词。' },
      { type: 'image_url', image_url: { url: serialized.dataUrl } },
    ],
    settings,
    { ...options, maxTokens: SINGLE_VISION_MAX_TOKENS, group: false },
  )
}

/** 整组图片一次请求，只生成项目级共同 Prompt，不修改任何单张 item */
export async function reversePromptFromImages(
  images: Blob[],
  settings: VisionSettings,
  options: { signal?: AbortSignal } = {},
): Promise<ReversePromptResult> {
  if (images.length === 0) throw new Error('没有可用于整组反推的图片')
  const content: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> = [
    { type: 'text', text: `请综合分析这组 ${images.length} 张图片，反推共同的视觉风格、原文内容和文案风格。` },
  ]
  let total = 0
  for (const image of images) {
    const serialized = await serializeBlob(await makeVisionBlob(image))
    total += serialized.dataUrl.length
    if (total > MAX_GROUP_VISION_DATA_URL_BYTES) {
      throw new Error('这组图片压缩后仍然过大，请减少图片数量')
    }
    content.push({ type: 'image_url', image_url: { url: serialized.dataUrl } })
  }
  return requestVision(content, settings, { ...options, maxTokens: GROUP_VISION_MAX_TOKENS, group: true })
}

export { EMPTY_ANALYSIS }
