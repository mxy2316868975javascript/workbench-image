/**
 * ADHD 行动卡脚本：把长文或模糊目标拆成 3-10 张可执行卡片。
 *
 * 文案规则来自 i-have-adhd（MIT）：先给下一步、一步一个动作、具体时间估计、
 * 最多 5 条要点、完成标志可见、禁止开场白和鼓励语。
 */
import { contentToText, requestChatJson } from '../chat-client'
import { extractJson } from '../llm'
import type { AdhdDeck, IllustrationSettings } from '../types'
import type { OperationTrace } from '../operation-log'
import { sanitizeAdhdDeck } from './project'

export const MIN_ADHD_CARDS = 3
export const MAX_ADHD_CARDS = 10
export const DEFAULT_ADHD_CARDS = 5

export function clampCardCount(value: number | undefined): number {
  if (!Number.isFinite(value)) return DEFAULT_ADHD_CARDS
  return Math.min(MAX_ADHD_CARDS, Math.max(MIN_ADHD_CARDS, Math.round(value as number)))
}

export const ADHD_SCRIPT_SYSTEM_PROMPT = [
  '你把一段长文或一个模糊目标拆成一组行动卡。读者有 ADHD：工作记忆小、启动困难、对模糊时间不敏感。',
  '',
  '## 每张卡只做一件事',
  '- action 用动词开头，一句话只包含一个有界动作，不出现第二个「然后」。',
  '- 第一张必须是小到可以立刻开始的动作，不超过 2 分钟就能动手。',
  '- 卡片按依赖顺序排列；后一张只依赖前一张的结果。',
  '',
  '## 时间必须具体',
  '- timeEstimate 写成「约 5 分钟」「约 30 分钟」这种带数字的形式。',
  '- 禁止「一会儿」「一点时间」「看情况」这类模糊估计。',
  '',
  '## 要点最多 5 条',
  '- bullets 每条是一个动作或一个判断，不写背景介绍。',
  '- 超过 5 条就合并；宁少不多。',
  '',
  '## 完成标志必须看得见',
  '- done 写做完这一步能看到的结果，例如「本地能打开页面」「测试全绿」「文件已保存到桌面」。',
  '- 禁止「完成第 3 步」「顺利结束」这类空话。',
  '',
  '## 语气',
  '- 平实、直接、不寒暄。',
  '- 不写开场白、不写总结、不写鼓励语、不用比喻和口号。',
  '',
  '## 插画描述',
  '- visual 可选：只描述一个具体画面，供无字线稿使用。',
  '- visual 里不要要求出现任何文字、字母、数字。',
  '',
  '## 输出',
  '只输出 JSON，不要 markdown 围栏：',
  '{"title":"整组标题","nextAction":"现在就能做的一件事","cards":[{"action":"动词开头的下一步","timeEstimate":"约 15 分钟","bullets":["要点1","要点2"],"done":"做完能看到的结果","visual":"可选画面描述"}]}',
].join('\n')

export interface GenerateAdhdDeckOptions {
  textSettings: IllustrationSettings
  sourceText: string
  title?: string
  cardCount?: number
  signal?: AbortSignal
  trace?: OperationTrace
}

export function buildAdhdUserPrompt(options: {
  sourceText: string
  title?: string
  cardCount?: number
}): string {
  const count = clampCardCount(options.cardCount)
  return [
    options.title?.trim() ? `标题/目标：${options.title.trim()}` : '',
    `请输出 ${count} 张行动卡。第一张必须是现在就能开始的最小动作。`,
    '',
    '原文/目标：',
    options.sourceText.trim(),
  ]
    .filter(Boolean)
    .join('\n')
}

export function parseAdhdDeck(text: string): AdhdDeck {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回行动卡')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的行动卡不是合法 JSON')
  }
  const deck = sanitizeAdhdDeck({
    template: 'adhd-v1',
    title: json.title,
    nextAction: json.nextAction,
    cards: json.cards,
    scriptGeneratedAt: Date.now(),
  })
  if (!deck || deck.cards.length === 0) {
    throw new Error('模型没有返回任何可用的行动卡，请重试')
  }
  return deck
}

export async function generateAdhdDeck(options: GenerateAdhdDeckOptions): Promise<AdhdDeck> {
  const sourceText = options.sourceText.trim()
  if (!sourceText) throw new Error('没有可用于拆行动卡的原文')
  const base = options.textSettings.textBaseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置正文配图的文本端点')
  const choice = await requestChatJson({
    baseUrl: base,
    apiKey: options.textSettings.textApiKey,
    model: options.textSettings.textModel,
    messages: [
      { role: 'system', content: ADHD_SCRIPT_SYSTEM_PROMPT },
      {
        role: 'user',
        content: buildAdhdUserPrompt({
          sourceText,
          title: options.title,
          cardCount: options.cardCount,
        }),
      },
    ],
    temperature: 0.6,
    maxTokens: 6000,
    signal: options.signal,
    trace: options.trace,
  })
  if (choice.finishReason === 'length') {
    options.trace?.event('error', 'parse', '行动卡输出被 max_tokens 截断')
    throw new Error('行动卡输出被 max_tokens 截断，请重试或减少卡片数')
  }
  return parseAdhdDeck(contentToText(choice.content))
}
