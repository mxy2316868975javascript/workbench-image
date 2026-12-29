/** 链接拆解的模型分析：文本层出摘要和洞察。 */
import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { extractJson } from '../openai/extract-json.ts'
import { type ChatJsonProgress, chatJson } from '../openai/json.ts'
import type { LinkPlatform, LinkSource } from './types'

const TEXT_SYSTEM_PROMPT = `你在做社交媒体内容拆解。用户给了笔记/视频的标题、正文、标签和互动数据。
请输出 JSON 对象：
{
  "summary": "两三句话，说明内容是什么、核心信息点是什么、可能吸引哪类读者",
  "insights": ["三到六条具体观察，每条一句话，基于正文、标签和互动数据"]
}
规则：
- 只基于给定材料，不编造数据或立场。
- 不要提及作者名、账号名或平台账号，也不要复述署名。
- insights 要落到具体内容上，避免「内容优质」「值得一看」这类空话。
- 不要输出 Markdown 代码块、解释或多余字段。`

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

interface ParsedTextAnalysis {
  summary: string
  insights: string[]
}

function parseTextAnalysis(raw: string): ParsedTextAnalysis {
  const value = extractJson(raw)
  const record = isRecord(value) ? value : {}
  const insights = Array.isArray(record.insights)
    ? record.insights
        .map((item) => readString(item, 400))
        .filter(Boolean)
        .slice(0, 8)
    : []
  return {
    summary: readString(record.summary, 1_200),
    insights,
  }
}

export function isLinkLlmConfigured(): boolean {
  return isEndpointConfigured(ENDPOINTS.text)
}

function textEndpoint(): { baseUrl: string; apiKey?: string } {
  return { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey }
}

function textModel(): string {
  return ENDPOINTS.text.model
}

export interface TextAnalysisResult {
  summary: string
  insights: string[]
  model: string
}

/** 文本层分析：标题/正文/标签 + 互动数据。 */
export async function analyzeLinkText(input: {
  source: LinkSource
  platform: LinkPlatform
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<TextAnalysisResult> {
  if (!isLinkLlmConfigured()) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，使用规则分析' })
  }

  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `平台：${input.platform === 'douyin' ? '抖音' : '小红书'}`,
        `标题：${input.source.title || '未提供'}`,
        `正文：${input.source.caption.slice(0, 2_000) || '未提供'}`,
        `标签：${input.source.tags.length > 0 ? input.source.tags.join('、') : '无'}`,
        `互动：赞 ${input.source.stats.likes ?? '未知'} / 收藏 ${input.source.stats.collects ?? '未知'} / 评论 ${input.source.stats.comments ?? '未知'} / 分享 ${input.source.stats.shares ?? '未知'}`,
      ].join('\n'),
    },
  ]

  const messages: ChatMessage[] = [
    { role: 'system', content: TEXT_SYSTEM_PROMPT },
    { role: 'user', content },
  ]

  const result = await chatJson(
    textEndpoint(),
    {
      model: textModel(),
      messages,
      temperature: 0.3,
      maxTokens: 4_000,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 4_000,
      maxMaxTokens: 8_000,
      parse: parseTextAnalysis,
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·洞察',
    },
  )

  return {
    summary: result.data.summary,
    insights: result.data.insights,
    model: textModel(),
  }
}
