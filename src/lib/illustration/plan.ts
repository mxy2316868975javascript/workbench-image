/**
 * 第 1-2 步：消化正文，输出小黑 skill 的 shot list。
 *
 * shot list 只包含上游规定的 7 个字段，不包含 composition。构图在第 3 步
 * 由 composition.ts 用隐喻方法生成，避免把「策略」和「画面」混在一起。
 */
import { contentToText, requestChatJson } from '../chat-client'
import { extractJson } from '../llm'
import type { OperationTrace } from '../operation-log'
import { uid } from '../image-utils'
import { XIAOHEI_STRUCTURE_NAMES, type XiaoheiStructureName } from './xiaohei'
import type {
  IllustrationSettings,
  IllustrationShot,
} from '../types'

export const MIN_SHOTS = 1
export const DEFAULT_MIN_SHOTS = 4
export const DEFAULT_MAX_SHOTS = 8
export const MAX_SHOTS = 9

const ILLUSTRATION_PLAN_SYSTEM_PROMPT = [
  '你是中文文章正文配图策划。先消化正文，再输出 shot list；不要平均配图，也不要直接生图。',
  '',
  '## 先消化正文',
  '- 提炼核心观点、认知转折、流程结构、状态变化、前后对比、常见坑、承接路径。',
  '- 只选真正值得画的“认知锚点”。不适合视觉化的段落直接跳过。',
  '- 不要每段都配图。默认 4-8 张；文章很短时 1-3 张；长文也不要超过 9 张。',
  '',
  '## 每张图只讲一件事',
  '- 一张图只讲一个核心动作、结构、状态或隐喻，不要把多个结构塞进一张。',
  '- 小黑必须承担画面的核心动作，不能只是站在旁边当装饰。',
  '- 每次都要从当前文章重新发明一个低科技、怪诞但成立的隐喻；不要复刻旧案例。',
  `- 结构类型只能从这 8 种里选 1 个，并且原样填写：${XIAOHEI_STRUCTURE_NAMES.join(' / ')}。`,
  '',
  '## 输出',
  '只输出 JSON，不要 markdown 围栏或解释。结构如下：',
  '{"title":"文章标题","shots":[{"afterParagraph":3,"theme":"图的主题","coreIdea":"这张图要表达的核心意思","structure":"概念隐喻","characterAction":"小黑在图里做什么","elements":["元素1","元素2"],"labels":["标注1","标注2"]}]}',
  'afterParagraph：放在第几段后；0 表示放在开头；取值必须在 0 到文章段落数之间。',
  'elements 和 labels 用数组；labels 是图上要出现的中文手写短词，建议 5-8 个，每个 2-8 个字。',
].join('\n')

/** 默认小黑返回原文；自定义 IP 只替换角色名，不改变 shot list 规则。 */
export function buildIllustrationPlanSystemPrompt(characterName = '小黑'): string {
  const name = characterName.trim() || '小黑'
  return ILLUSTRATION_PLAN_SYSTEM_PROMPT.split('小黑').join(name)
}

export interface IllustrationPlanResult {
  title: string
  shots: IllustrationShot[]
  warnings: string[]
}

export interface GenerateIllustrationPlanOptions {
  textSettings: IllustrationSettings
  article: string
  title?: string
  targetCount?: number
  /** 默认小黑；自定义 IP 只替换角色名 */
  characterName?: string
  /** 只影响选题/结构，不进入最终生图 Prompt */
  styleBrief?: string
  signal?: AbortSignal
  trace?: OperationTrace
}

// 6000 足够 4-8 条 shot；12000 在 DeepSeek 上会挂起不返回。
const PLAN_MAX_TOKENS = 6000

/** 按空行拆段；Markdown 标题、列表、引用都保留为独立块。 */
export function splitArticleParagraphs(article: string): string[] {
  return article
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
}

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function toStringList(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[/|｜、\n]/)
      : []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (!text || out.includes(text)) continue
    out.push(text)
  }
  return out
}

function normalizeStructure(value: unknown): XiaoheiStructureName | undefined {
  const text = pick(value)
  if (!text) return undefined
  const exact = XIAOHEI_STRUCTURE_NAMES.find((name) => text === name)
  if (exact) return exact
  const aliases: Array<[RegExp, XiaoheiStructureName]> = [
    [/workflow|流程/i, 'Workflow'],
    [/系统|模块|局部/i, '系统局部'],
    [/对比|前后|混乱|有序/i, '前后对比'],
    [/状态|角色|痛点/i, '角色状态'],
    [/隐喻|概念|机器|工厂/i, '概念隐喻'],
    [/分层|层级|框架|栈/i, '方法分层'],
    [/路线|地图|路径/i, '地图路线'],
    [/分镜|漫画|多格/i, '小漫画分镜'],
  ]
  return aliases.find(([pattern]) => pattern.test(text))?.[1]
}

/** 约束 shot list 数量；超过 9 截断，0 张报错。 */
export function clampShots<T>(shots: T[]): { shots: T[]; warning?: string } {
  if (shots.length === 0) throw new Error('模型没有返回有效的配图策略')
  if (shots.length > MAX_SHOTS) {
    return { shots: shots.slice(0, MAX_SHOTS), warning: `模型返回了 ${shots.length} 条，已按上游上限截取前 ${MAX_SHOTS} 条` }
  }
  return { shots }
}

export function parseIllustrationPlan(text: string, paragraphCount: number): IllustrationPlanResult {
  const content = text.trim()
  if (!content) throw new Error('模型没有返回配图策略')
  let json: Record<string, unknown>
  try {
    json = extractJson<Record<string, unknown>>(content)
  } catch {
    throw new Error('模型返回的配图策略不是合法 JSON，请重试')
  }

  const rawShots = Array.isArray(json.shots)
    ? json.shots
    : Array.isArray(json.sections)
      ? json.sections
      : Array.isArray(json.items)
        ? json.items
        : null
  if (!rawShots) throw new Error('模型返回的配图策略缺少 shots 数组')

  const warnings: string[] = []
  const now = Date.now()
  const shots: IllustrationShot[] = []
  for (const [index, entry] of rawShots.entries()) {
    if (!entry || typeof entry !== 'object') continue
    const obj = entry as Record<string, unknown>
    const theme = pick(obj.theme || obj.title)
    const coreIdea = pick(obj.coreIdea || obj.core_idea || obj.idea)
    const characterAction = pick(
      obj.characterAction || obj.character_action || obj.action || obj.xiaoheiAction,
    )
    const structure = normalizeStructure(obj.structure || obj.structureType || obj.type)
    if (!theme || !coreIdea || !characterAction || !structure) {
      warnings.push(`第 ${index + 1} 条缺少主题/核心意思/小黑动作/结构类型，已跳过`)
      continue
    }
    const parsedAfter = Number(obj.afterParagraph ?? obj.after_paragraph ?? 0)
    const afterParagraph = Number.isFinite(parsedAfter)
      ? Math.min(Math.max(0, Math.round(parsedAfter)), Math.max(0, paragraphCount))
      : 0
    const labels = toStringList(obj.labels || obj.caption || obj.annotations).slice(0, 8)
    const elements = toStringList(obj.elements || obj.props || obj.objects).slice(0, 6)
    if (labels.length === 0) warnings.push(`第 ${index + 1} 条没有中文标注词，生成前需要补上`)
    if (elements.length === 0) warnings.push(`第 ${index + 1} 条没有建议元素，生成前需要补上`)
    shots.push({
      id: uid('ish_'),
      afterParagraph,
      theme,
      coreIdea,
      structure,
      characterAction,
      elements,
      labels,
      updatedAt: now,
    })
  }

  const clamped = clampShots(shots)
  if (clamped.warning) warnings.push(clamped.warning)
  return {
    title: pick(json.title) || '未命名配图',
    shots: clamped.shots,
    warnings,
  }
}

/** 用户 Prompt：把文章按段编号，模型只需要返回锚点位置。 */
export function buildPlanUserPrompt(
  article: string,
  title?: string,
  hints: { characterName?: string; styleBrief?: string } = {},
): string {
  const paragraphs = splitArticleParagraphs(article)
  const name = hints.characterName?.trim() || '小黑'
  const numbered = paragraphs
    .map((text, index) => `【段落 ${index + 1}】\n${text}`)
    .join('\n\n')
  const styleBlock = hints.styleBrief?.trim()
    ? [
        '参考配图风格（只用于选择认知锚点和结构类型；不要改变小黑视觉 DNA，不要复刻原笔记角色、场景或构图）：',
        hints.styleBrief.trim(),
      ]
    : []
  return [
    title?.trim() ? `文章标题：${title.trim()}` : '',
    `文章共 ${paragraphs.length} 段。请先消化，再输出 4-8 条 shot list；短文 1-3 条，长文不超过 9 条。`,
    `不要平均配图，只选认知锚点；每张图只讲一个结构，${name}承担核心动作。`,
    ...styleBlock,
    '',
    numbered,
  ]
    .filter(Boolean)
    .join('\n')
}

async function requestPlanText(
  options: GenerateIllustrationPlanOptions,
  system: string,
  user: string,
  label: string,
): Promise<string> {
  const base = options.textSettings.textBaseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有配置正文配图的文本端点')
  const choice = await requestChatJson({
    baseUrl: base,
    apiKey: options.textSettings.textApiKey,
    model: options.textSettings.textModel,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.7,
    maxTokens: PLAN_MAX_TOKENS,
    signal: options.signal,
    trace: options.trace,
  })
  if (choice.finishReason === 'length') {
    options.trace?.event('error', 'parse', `${label}输出被 max_tokens 截断`)
    throw new Error(`${label}输出被 max_tokens 截断，没有生成完整；请重试，或减少配图数量`)
  }
  return contentToText(choice.content)
}

export async function generateIllustrationPlan(
  options: GenerateIllustrationPlanOptions,
): Promise<IllustrationPlanResult> {
  if (!options.article.trim()) throw new Error('文章还是空的，先粘贴正文')
  const paragraphs = splitArticleParagraphs(options.article)
  if (paragraphs.length === 0) throw new Error('文章里没有可识别的段落')
  const hint =
    options.targetCount && options.targetCount > 0
      ? `本次请输出约 ${Math.min(MAX_SHOTS, Math.max(MIN_SHOTS, Math.round(options.targetCount)))} 条，但仍以文章内容为准。`
      : ''
  const user = [
    buildPlanUserPrompt(options.article, options.title, {
      characterName: options.characterName,
      styleBrief: options.styleBrief,
    }),
    hint,
  ]
    .filter(Boolean)
    .join('\n\n')
  const text = await requestPlanText(
    options,
    buildIllustrationPlanSystemPrompt(options.characterName),
    user,
    '配图策略',
  )
  return parseIllustrationPlan(text, paragraphs.length)
}

/** 单条重规划：保持文章上下文，只重写这一条 shot。 */
export async function replanShot(options: {
  textSettings: IllustrationSettings
  article: string
  shot: IllustrationShot
  instruction?: string
  characterName?: string
  styleBrief?: string
  signal?: AbortSignal
  trace?: OperationTrace
}): Promise<IllustrationShot> {
  const paragraphs = splitArticleParagraphs(options.article)
  const name = options.characterName?.trim() || '小黑'
  const focus = [
    `只重写下面这一条 shot，不要输出其他 shot。`,
    `当前 shot：${JSON.stringify({
      afterParagraph: options.shot.afterParagraph,
      theme: options.shot.theme,
      coreIdea: options.shot.coreIdea,
      structure: options.shot.structure,
      characterAction: options.shot.characterAction,
      elements: options.shot.elements,
      labels: options.shot.labels,
    })}`,
    options.instruction?.trim() ? `修改要求：${options.instruction.trim()}` : '',
    `仍然遵守 shot list 的 7 个字段、8 种结构、每张只讲一个结构、${name}承担核心动作。`,
    buildPlanUserPrompt(options.article, undefined, {
      characterName: options.characterName,
      styleBrief: options.styleBrief,
    }),
  ]
    .filter(Boolean)
    .join('\n\n')
  const text = await requestPlanText(
    {
      textSettings: options.textSettings,
      article: options.article,
      signal: options.signal,
      trace: options.trace,
    },
    buildIllustrationPlanSystemPrompt(options.characterName),
    focus,
    '单条配图策略',
  )
  const result = parseIllustrationPlan(text, paragraphs.length)
  const next = result.shots[0]
  if (!next) throw new Error('模型没有返回可用的单条配图策略')
  return { ...next, id: options.shot.id, updatedAt: Date.now() }
}
