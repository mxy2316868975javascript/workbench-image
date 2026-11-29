/**
 * 第 3 步前置：为单条 shot 发明画面构图。
 *
 * 这是 shot list 之后、最终生图 Prompt 之前的独立调用。
 * 它只使用上游 composition-patterns.md 的隐喻方法、物件池、动作池和反复刻清单；
 * 产出的 composition 会进入最终 Prompt，但方法本身不会写进 Prompt。
 */
import { contentToText, requestChatJson } from '../chat-client'
import { extractJson } from '../llm'
import type { OperationTrace } from '../operation-log'
import {
  XIAOHEI_ACTION_POOL,
  XIAOHEI_COPY_BLACKLIST,
  XIAOHEI_METAPHOR_STEPS,
  XIAOHEI_PROP_POOL,
  XIAOHEI_STRUCTURES,
  type XiaoheiStructureName,
} from './xiaohei'
import type { IllustrationSettings } from '../types'

export const COMPOSITION_SYSTEM_PROMPT = [
  '你是小黑正文配图的构图策划。你只负责为一张图发明“画面”，不写标题、不排版、不写图上文字。',
  '',
  '## 目标',
  '把这条 shot 的核心意思换成一个低科技、怪诞但成立的物理隐喻，让小黑承担核心动作。',
  '',
  '## 方法',
  ...XIAOHEI_METAPHOR_STEPS,
  '',
  `可用物件池（只选 1-2 个，不要堆满）：${XIAOHEI_PROP_POOL.join('、')}。`,
  `小黑动作池：${XIAOHEI_ACTION_POOL.join('、')}。动作要服务核心意思，不要为了怪而怪。`,
  '',
  '## 反复刻',
  `不要复刻这些旧构图：${XIAOHEI_COPY_BLACKLIST.join('；')}。`,
  '同类主题也要换新隐喻。例如“承接路径”不一定画路线，可以画小黑把内容尾巴接到门把手；“一鱼多吃”不一定画鱼，可以画小黑把一个纸团压成几种形状。',
  '',
  '## 排版留白',
  '画面主体压在中下部，顶部约 12%、底部约 20% 留出干净白面，供排版层放标题、核心观点和标注。',
  '不要在画面里安排任何文字、字母、数字、标题或标注；文字由排版层统一绘制。',
  '',
  '## 输出',
  '只用中文写 1-3 句具体画面：小黑在哪里、正在做什么、主要物件是什么、信息如何流动。',
  '只描述画面本身，不要写“标题”“左上角”“图上文字”“排版”。',
  '只输出 JSON，不要 markdown 围栏或解释：{"composition":"具体画面"}',
].join('\n')

export interface CompositionInput {
  theme: string
  coreIdea: string
  structure: XiaoheiStructureName
  characterAction: string
  elements: string[]
  labels: string[]
  characterName?: string
}

function structureHint(name: XiaoheiStructureName): string {
  return XIAOHEI_STRUCTURES.find((item) => item.name === name)?.drawing ?? ''
}

export function buildCompositionUserPrompt(input: CompositionInput, paragraphText?: string): string {
  return [
    `配图主题：${input.theme}`,
    `核心意思：${input.coreIdea}`,
    `结构类型：${input.structure}`,
    structureHint(input.structure) ? `结构画法参考（只用于你想画面，不要写进 composition）：${structureHint(input.structure)}` : '',
    `小黑在图里做什么：${input.characterAction}`,
    `建议元素：${input.elements.join(' / ') || '（未填）'}`,
    `建议中文标注：${input.labels.join(' / ') || '（未填）'}`,
    input.characterName?.trim() && input.characterName.trim() !== '小黑'
      ? `本图主角是 ${input.characterName.trim()}，不是小黑。请让 ${input.characterName.trim()} 承担核心动作。`
      : '',
    paragraphText?.trim() ? `所在段落原文：\n${paragraphText.trim()}` : '',
    '请只输出 {"composition":"..."}。',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function parseComposition(text: string): string {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回画面构图')
  let json: { composition?: unknown }
  try {
    json = extractJson<{ composition?: unknown }>(content)
  } catch {
    throw new Error('模型返回的画面构图不是合法 JSON，请重试')
  }
  const composition = typeof json.composition === 'string' ? json.composition.trim() : ''
  if (!composition) throw new Error('缺少 composition')
  return composition
}

export interface GenerateCompositionOptions {
  textSettings: IllustrationSettings
  input: CompositionInput
  paragraphText?: string
  /** QA 返修时的迭代要求，只影响构图，不进入最终 Prompt */
  instruction?: string
  signal?: AbortSignal
  trace?: OperationTrace
}

export async function generateComposition(options: GenerateCompositionOptions): Promise<string> {
  const base = options.textSettings.textBaseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置正文配图的文本端点')
  const choice = await requestChatJson({
    baseUrl: base,
    apiKey: options.textSettings.textApiKey,
    model: options.textSettings.textModel,
    messages: [
      { role: 'system', content: COMPOSITION_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          buildCompositionUserPrompt(options.input, options.paragraphText),
          options.instruction?.trim() ? `额外迭代要求：${options.instruction.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
    ],
    temperature: 0.8,
    maxTokens: 2000,
    signal: options.signal,
    trace: options.trace,
  })
  if (choice.finishReason === 'length') {
    options.trace?.event('error', 'parse', '画面构图输出被 max_tokens 截断')
    throw new Error('画面构图输出被 max_tokens 截断；请重试')
  }
  return parseComposition(contentToText(choice.content))
}
