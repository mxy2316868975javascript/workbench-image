/** 链接拆解的模型分析：XHS 配图分批拆笑点，文本层出摘要/洞察。 */
import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { chatJson } from '../openai/json.ts'
import type { LinkComment, LinkJokePair, LinkPlatform, LinkSource, LinkStats } from './types'

const JOKE_SYSTEM_PROMPT = `你在拆解一篇小红书谐音梗漫画。
用户会给你连续配图，通常两张一组：第一张是谜面，第二张是答案。也可能一页里同时有谜面和答案。
请提取每一组笑点，输出 JSON 对象：
{
  "jokePairs": [
    { "setup": "谜面，例如：什么动物不能洗澡？", "punchline": "答案，例如：鸡不可湿", "mechanism": "谐音或双关解释，例如：机不可失" }
  ]
}
规则：
- 只写图片里真实出现的文字，不要编造。
- 一组只输出一条；答案相同的重复组只保留一条。
- 没有谐音或双关的普通句子不要收进来。
- 不要输出 Markdown 代码块、解释或多余字段。`

const TEXT_SYSTEM_PROMPT = `你在做社交媒体评论洞察。用户给了笔记/视频的标题、正文、标签、互动数据和评论样本。
请输出 JSON 对象：
{
  "summary": "两三句话，说明内容是什么、评论区在聊什么、最突出的情绪或争议",
  "insights": ["三到六条具体观察，每条一句话，引用评论里的说法"],
  "jokePairs": [
    { "setup": "原词或谜面，例如「机不可失」或「什么动物不能洗澡？」", "punchline": "谐音后的说法，例如「鸡不可湿」", "mechanism": "谐音或双关解释" }
  ]
}
规则：
- 只基于给定材料，不编造数据、用户或立场。
- 评论区有求解释、二创、抬杠、吐槽、广告等分层时，在 insights 里点出来。
- jokePairs 只在材料里确实有谐音梗时输出；没有就返回空数组。
- setup 写原词或谜面，punchline 写谐音后的说法，不要把两者写反。
- 不要输出 Markdown 代码块、解释或多余字段。`

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function extractJson(raw: string): unknown {
  const text = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const candidate = (fenced?.[1] ?? text).trim()
  try {
    return JSON.parse(candidate)
  } catch {
    /* 继续截取首尾括号 */
  }
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(candidate.slice(start, end + 1))
    } catch {
      /* 落到统一错误 */
    }
  }
  throw new AppError({ kind: 'validation', message: '模型没有返回可解析的 JSON' })
}

function readJokePairs(value: unknown, source: LinkJokePair['source']): LinkJokePair[] {
  if (!Array.isArray(value)) return []
  const pairs: LinkJokePair[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const setup = readString(item.setup, 300)
    const punchline = readString(item.punchline, 200)
    if (!setup || !punchline) continue
    pairs.push({
      setup,
      punchline,
      mechanism: readString(item.mechanism, 300),
      source,
    })
  }
  return pairs
}

function parseJokePairs(raw: string): LinkJokePair[] {
  const value = extractJson(raw)
  if (!isRecord(value)) return []
  return readJokePairs(value.jokePairs ?? value.pairs, 'image')
}

interface ParsedTextAnalysis {
  summary: string
  insights: string[]
  jokePairs: LinkJokePair[]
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
    jokePairs: readJokePairs(record.jokePairs, 'caption'),
  }
}

export function isLinkLlmConfigured(): boolean {
  return isEndpointConfigured(ENDPOINTS.text)
}

function textEndpoint(): { baseUrl: string } {
  return { baseUrl: ENDPOINTS.text.baseUrl }
}

function textModel(): string {
  return ENDPOINTS.text.model
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}

function dedupePairs(pairs: LinkJokePair[]): LinkJokePair[] {
  const seen = new Set<string>()
  const result: LinkJokePair[] = []
  for (const pair of pairs) {
    const key = pair.punchline.replace(/\s+/g, '').toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(pair)
    if (result.length >= 30) break
  }
  return result
}

export interface JokePairsResult {
  pairs: LinkJokePair[]
  model: string
}

/** XHS 配图按 4 张一组送视觉模型；每组返回的 pair 合并去重。 */
export async function analyzeXhsJokePairs(input: {
  images: string[]
  source: LinkSource
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}): Promise<JokePairsResult> {
  if (!isLinkLlmConfigured()) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，跳过配图拆解' })
  }
  const images = input.images.filter((item) => item.startsWith('data:image/')).slice(0, 18)
  if (images.length === 0) return { pairs: [], model: textModel() }

  const batches = chunk(images, 4)
  const pairs: LinkJokePair[] = []
  for (let index = 0; index < batches.length; index += 1) {
    const content: ChatContentPart[] = [
      {
        type: 'text',
        text: [
          `笔记标题：${input.source.title || '未提供'}`,
          `作者：${input.source.author || '未提供'}`,
          `正文：${input.source.caption.slice(0, 1_500) || '未提供'}`,
          `这是第 ${index + 1}/${batches.length} 组连续配图，请提取其中的谐音梗问答。`,
        ].join('\n'),
      },
    ]
    const batch = batches[index] ?? []
    for (const image of batch) {
      content.push({ type: 'image_url', image_url: { url: image } })
    }
    const messages: ChatMessage[] = [
      { role: 'system', content: JOKE_SYSTEM_PROMPT },
      { role: 'user', content },
    ]
    const result = await chatJson(
      textEndpoint(),
      {
        model: textModel(),
        messages,
        temperature: 0.2,
        maxTokens: 4_000,
        stream: false,
      },
      {
        baseMaxTokens: 4_000,
        maxMaxTokens: 8_000,
        parse: parseJokePairs,
        signal: input.signal,
        connectTimeoutMs: 60_000,
        idleTimeoutMs: 180_000,
        logLabel: '链接拆解·配图',
      },
    )
    pairs.push(...result.data)
    input.onProgress?.(index + 1, batches.length)
  }

  return { pairs: dedupePairs(pairs), model: textModel() }
}

export interface TextAnalysisResult {
  summary: string
  insights: string[]
  jokePairs: LinkJokePair[]
  model: string
}

/** 文本层分析：标题/正文/标签 + 赞最高的评论样本。 */
export async function analyzeLinkText(input: {
  source: LinkSource
  comments: LinkComment[]
  stats: LinkStats
  platform: LinkPlatform
  signal?: AbortSignal
}): Promise<TextAnalysisResult> {
  if (!isLinkLlmConfigured()) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，使用规则分析' })
  }

  const sample = [...input.comments]
    .sort((a, b) => b.likeCount - a.likeCount)
    .slice(0, 60)
    .map((comment, index) => {
      const kind = comment.isSub ? '回复' : '主评论'
      return `${index + 1}. [${kind} · 赞 ${comment.likeCount} · ${comment.ipLocation || '未知'}] ${comment.content}`
    })
    .join('\n')

  const content: ChatContentPart[] = [
    {
      type: 'text',
      text: [
        `平台：${input.platform === 'douyin' ? '抖音' : '小红书'}`,
        `标题：${input.source.title || '未提供'}`,
        `作者：${input.source.author || '未提供'}`,
        `正文：${input.source.caption.slice(0, 2_000) || '未提供'}`,
        `标签：${input.source.tags.length > 0 ? input.source.tags.join('、') : '无'}`,
        `互动：赞 ${input.source.stats.likes ?? '未知'} / 收藏 ${input.source.stats.collects ?? '未知'} / 评论 ${input.stats.platformTotal ?? input.stats.visibleTotal} / 分享 ${input.source.stats.shares ?? '未知'}`,
        `可见评论：${input.stats.visibleTotal} 条（主评论 ${input.stats.topLevel}、回复 ${input.stats.replies}）`,
        `评论样本（按赞排序）：\n${sample || '无评论'}`,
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
      stream: false,
    },
    {
      baseMaxTokens: 4_000,
      maxMaxTokens: 8_000,
      parse: parseTextAnalysis,
      signal: input.signal,
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      logLabel: '链接拆解·洞察',
    },
  )

  return {
    summary: result.data.summary,
    insights: result.data.insights,
    jokePairs: result.data.jokePairs,
    model: textModel(),
  }
}
