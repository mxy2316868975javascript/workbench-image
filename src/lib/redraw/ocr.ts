/** 把来源图的上下两格文字逐字读出来；只认文案，不读署名和水印。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { chatJson } from '../openai/json.ts'

export interface TwoPanelCopy {
  top: string
  bottom: string
  confidence: number
}

export interface TwoPanelCopyBatchInput {
  images: string[]
  signal?: AbortSignal
  onProgress?: (done: number, total: number, index: number) => void
}

export interface TwoPanelCopyBatchResult {
  items: TwoPanelCopy[]
  warnings: string[]
}

const EMPTY_COPY: TwoPanelCopy = { top: '', bottom: '', confidence: 0 }

export function parseTwoPanelCopyJson(raw: string): TwoPanelCopy {
  const data = extractJson(raw, '双格文案识别')
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError({ kind: 'validation', message: '文案识别结果不是 JSON 对象' })
  }
  const record = data as Record<string, unknown>
  const top = typeof record.top === 'string' ? record.top.trim() : ''
  const bottom = typeof record.bottom === 'string' ? record.bottom.trim() : ''
  const rawConfidence = typeof record.confidence === 'number' ? record.confidence : 0.8
  if (!top && !bottom) {
    throw new AppError({ kind: 'validation', message: '图片里没有识别到两格文案' })
  }
  return { top, bottom, confidence: Math.max(0, Math.min(1, rawConfidence)) }
}

/** 单张来源图：要求模型返回 { top, bottom, confidence }。 */
export async function parseTwoPanelCopy(input: { image: string; signal?: AbortSignal }): Promise<TwoPanelCopy> {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法识别两格文案' })
  }

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。逐字提取图片文字，不要改写。' },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `这张图是上下双格图文。逐字提取上格标题和下格标题，保持原文、原标点，不要改写、不要总结、不要翻译。
上格通常是上半部分的标题，下格是下半部分的标题；如果某一格没有文字就留空。
不要输出作者署名、账号、水印、正文里的其他小字。
只输出 JSON：
{"top":"上格文字","bottom":"下格文字","confidence":0.9}`,
            },
            { type: 'image_url', image_url: { url: input.image, detail: 'high' } },
          ],
        },
      ],
      temperature: 0.1,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 1200,
      maxMaxTokens: 2400,
      retryPrompt: '只输出 JSON：{"top":"...","bottom":"...","confidence":0.9}，不要 Markdown 代码块，不要解释。',
      signal: input.signal,
      logLabel: '双格文案识别',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: parseTwoPanelCopyJson,
    },
  )

  return result.data
}

/** 逐张识别；单张失败只记 warning，不打断整批。 */
export async function parseTwoPanelCopyBatch(input: TwoPanelCopyBatchInput): Promise<TwoPanelCopyBatchResult> {
  const items: TwoPanelCopy[] = input.images.map(() => ({ ...EMPTY_COPY }))
  const warnings: string[] = []
  const total = input.images.length

  for (let index = 0; index < total; index += 1) {
    if (input.signal?.aborted) {
      throw new AppError({ kind: 'aborted', message: '已停止识别文案' })
    }
    const image = input.images[index]
    if (!image) {
      input.onProgress?.(index + 1, total, index)
      continue
    }
    try {
      items[index] = await parseTwoPanelCopy({ image, signal: input.signal })
    } catch (error) {
      if (input.signal?.aborted) throw error
      warnings.push(`第 ${index + 1} 张文案识别失败：${messageOf(error)}`)
    }
    input.onProgress?.(index + 1, total, index)
  }

  return { items, warnings }
}
