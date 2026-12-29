/** 自动判断原笔记首图是否是独立封面：只在首图纯封面占位时替换首图，否则保留全部原图。 */
import { AppError, messageOf } from '../errors.ts'
import type { NoteImageContent } from '../noteContent.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import type { ChatJsonProgress } from '../openai/json.ts'
import type { LinkCoverMode, LinkSource } from './types'

export interface CoverModeResult {
  mode: LinkCoverMode
  confidence: number
  reason: string
  /** 模型不可用或解析失败时，调用方用于追加 warning */
  warning?: string
}

const COVER_MODE_SYSTEM_PROMPT = `你是图文笔记的封面判断器。根据原笔记标题、正文和每页 OCR/画面描述，判断原图列表的第 1 张是否是独立封面占位图。
判定 first-image-cover：
- 第 1 张主要是标题、栏目名、封面海报或装饰性封面插画，不承载正文信息；
- 文字较少且是概括性标题，和笔记标题或主题高度一致；
- 后续图片才承载具体的步骤、表格、日历或正文内容。
判定 extra-cover：
- 第 1 张包含大量正文、日历、表格、清单、数据或编号步骤，或与后续页使用同一套内容模板；
- 第 1 张是实物照片、截图、聊天记录、食谱步骤等信息内容；
- 无法确定时也输出 extra-cover。
只输出 JSON，不要 Markdown 代码块或解释：
{"mode":"first-image-cover"|"extra-cover","confidence":0-1,"reason":"简短中文理由"}`

function readText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

/** 平台单独提供的封面（不在 imageUrls 中，例如抖音），不能用首图替代。 */
export function hasExternalCover(source: Pick<LinkSource, 'coverUrl' | 'imageUrls'>): boolean {
  return Boolean(source.coverUrl && !source.imageUrls.includes(source.coverUrl))
}

export function parseCoverModeResult(raw: string): Omit<CoverModeResult, 'warning'> {
  const value = extractJson(raw)
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const mode = record.mode
  if (mode !== 'first-image-cover' && mode !== 'extra-cover') {
    throw new AppError({ kind: 'validation', message: '封面判断结果缺少有效的 mode' })
  }
  const confidence = Number(record.confidence)
  return {
    mode,
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.6,
    reason:
      readText(record.reason, 300) ||
      (mode === 'extra-cover' ? '未返回明确理由，按保护内容页处理' : '首图判定为独立封面'),
  }
}

function imageDigest(image: NoteImageContent): string {
  const lines = image.textBlocks.map((block) => `[${block.type}] ${block.text}`).join('\n')
  return [
    `第 ${image.index + 1} 张（${image.role}）`,
    `文字：\n${lines.slice(0, 1200) || '无'}`,
    `画面：${image.description || '无'}`,
  ].join('\n')
}

export function fallbackExtraCover(reason: string): CoverModeResult {
  return { mode: 'extra-cover', confidence: 0, reason }
}

function isAbortError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')
}

export async function classifyCoverMode(input: {
  source: LinkSource
  images: NoteImageContent[]
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<CoverModeResult> {
  if (hasExternalCover(input.source)) {
    return {
      mode: 'extra-cover',
      confidence: 1,
      reason: '平台提供独立封面，保留全部原图为内容页',
    }
  }
  if (input.images.length === 0) {
    return fallbackExtraCover('没有可判断的原图，按无独立封面处理')
  }
  const [{ ENDPOINTS }, { chatJson }] = await Promise.all([import('../endpoints.ts'), import('../openai/json.ts')])
  if (!ENDPOINTS.text.baseUrl || !ENDPOINTS.text.model) {
    return {
      ...fallbackExtraCover('未配置文本模型，按无独立封面保留全部原图'),
      warning: '封面自动判断不可用，已按保护内容页处理',
    }
  }
  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `标题：${input.source.title || '未提供'}`,
        `正文：${(input.source.caption || '').slice(0, 1500) || '无'}`,
        '逐页内容：',
        input.images.map(imageDigest).join('\n\n'),
      ].join('\n'),
    },
  ]
  const messages: ChatMessage[] = [
    { role: 'system', content: COVER_MODE_SYSTEM_PROMPT },
    { role: 'user', content },
  ]
  try {
    const result = await chatJson(
      { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
      {
        model: ENDPOINTS.text.model,
        messages,
        temperature: 0.1,
        maxTokens: 800,
        stream: true,
        extra: { thinking: { type: 'disabled' } },
      },
      {
        baseMaxTokens: 800,
        maxMaxTokens: 1_600,
        retryPrompt: '只输出完整 JSON：{"mode":"first-image-cover"|"extra-cover","confidence":0-1,"reason":"..."}',
        parse: parseCoverModeResult,
        signal: input.signal,
        onProgress: input.onProgress,
        connectTimeoutMs: 120_000,
        idleTimeoutMs: 180_000,
        logLabel: '链接拆解·封面判断',
      },
    )
    return result.data
  } catch (error) {
    if (isAbortError(error)) throw error
    return {
      ...fallbackExtraCover(`封面自动判断失败，已按无独立封面处理：${messageOf(error)}`),
      warning: `封面自动判断失败，已按保护内容页处理：${messageOf(error)}`,
    }
  }
}
