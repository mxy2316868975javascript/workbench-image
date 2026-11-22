/**
 * 图片反推提示词：把原图压缩成 data URL，调用多模态 chat/completions，
 * 要求模型输出「最终 Prompt + 结构化分析」JSON。
 */
import { serializeBlob } from './backup'
import { makeVisionBlob } from './image-utils'
import { extractJson, readApiError } from './llm'
import type { ReverseAnalysis, VisionSettings } from './types'

export interface ReversePromptResult {
  prompt: string
  analysis?: ReverseAnalysis
  /** 模型没有返回合法 JSON、回退成原文时的提示 */
  warning?: string
}

/** 加大上传图后 data URL 的体积上限，避免请求体过大被上游拒绝 */
const MAX_VISION_DATA_URL_BYTES = 8 * 1024 * 1024

export const REVERSE_SYSTEM_PROMPT = [
  '你是图像提示词反推专家。只描述图片中真实可见的内容，不要编造品牌、人物身份或不可见细节。',
  '最终 prompt 用英文书写，是可直接用于「以原图为参考的图生图」的完整提示词：',
  '包含主体、场景、风格、构图、光线、色彩、材质与画面文字；图内文字如有则原样保留。',
  '不要写“与参考图一致”“保持原图”这类空话，直接描述目标画面。',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"prompt":"final English prompt","analysis":{"subject":"中文主体描述","style":"中文风格","composition":"中文构图","lighting":"中文光线","color":"中文色彩","text":"图内文字或空字符串","negative":"建议避免的内容"}}',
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

/** 解析模型返回的文本；JSON 失败时把原文当 Prompt，保留可用的回退路径 */
export function parseReversePromptText(text: string): ReversePromptResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回内容')
  try {
    const json = extractJson<{ prompt?: unknown; analysis?: unknown }>(content)
    const prompt = pickString(json.prompt)
    if (!prompt) throw new Error('JSON 缺少 prompt 字段')
    return { prompt, analysis: normalizeAnalysis(json.analysis) }
  } catch {
    return {
      prompt: content,
      warning: '模型未返回可解析的 JSON，已把原始文本作为 Prompt；建议检查视觉模型是否支持 JSON 输出',
    }
  }
}

function contentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text
        }
        return ''
      })
      .join('\n')
  }
  return ''
}

/** 反推单张图片 */
export async function reversePromptFromImage(
  image: Blob,
  settings: VisionSettings,
  options: { signal?: AbortSignal } = {},
): Promise<ReversePromptResult> {
  const base = settings.visionBaseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置反推端点')
  if (!settings.visionModel.trim()) throw new Error('还没有配置反推模型')

  const visionBlob = await makeVisionBlob(image)
  const serialized = await serializeBlob(visionBlob)
  if (serialized.dataUrl.length > MAX_VISION_DATA_URL_BYTES) {
    throw new Error('压缩后的图片仍然过大，请换一张更小的图片')
  }

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.visionApiKey}`,
      'Content-Type': 'application/json',
    },
    signal: options.signal,
    body: JSON.stringify({
      model: settings.visionModel,
      messages: [
        { role: 'system', content: REVERSE_SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: '请反推这张图片的生成提示词。' },
            { type: 'image_url', image_url: { url: serialized.dataUrl } },
          ],
        },
      ],
      temperature: 0.2,
      max_tokens: 1600,
      stream: false,
    }),
  })

  if (!res.ok) throw new Error(await readApiError(res))
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>
  }
  const text = contentToText(json?.choices?.[0]?.message?.content)
  return parseReversePromptText(text)
}

export { EMPTY_ANALYSIS }
