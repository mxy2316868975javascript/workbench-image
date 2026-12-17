/** 内容增长的模型调用：文本生成 + 帖子配图。解析器在 parse.ts，Node 单测只测纯逻辑。 */
import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import type { ChatContentPart, ChatMessage } from '../openai'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import { type ChatJsonProgress, chatJson } from '../openai/json.ts'
import type { GrowthImageText } from './image-lines.ts'
import type { GrowthPostDraft } from './parse.ts'
import {
  buildGrowthImagePrompt,
  buildGrowthLogoPrompt,
  parseAccountPlan,
  parseMaintenancePlan,
  parseMonetizationPlan,
  parseNicheBrief,
  parsePosts,
  parseReferenceAnalysis,
  parseResearchSummary,
} from './parse.ts'
import type {
  GrowthAccountPlan,
  GrowthLanguage,
  GrowthMaintenancePlan,
  GrowthMonetizationPlan,
  GrowthNicheBrief,
  GrowthReference,
  GrowthReferenceAnalysis,
} from './types.ts'

export {
  buildGrowthImagePrompt,
  buildGrowthLogoPrompt,
  parseAccountPlan,
  parseMaintenancePlan,
  parseMonetizationPlan,
  parseNicheBrief,
  parsePosts,
  parseReferenceAnalysis,
  parseResearchSummary,
} from './parse.ts'

function languageInstruction(language: GrowthLanguage): string {
  return language === 'en'
    ? '输出语言：英文（English）。所有面向读者的文案、bio、标签都用英文；JSON 字段名保持不变。'
    : '输出语言：简体中文。所有面向读者的文案、bio、标签都用简体中文；JSON 字段名保持不变。'
}

function textEndpoint(): { baseUrl: string } {
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成内容' })
  }
  return { baseUrl: ENDPOINTS.text.baseUrl }
}

interface CallJsonInput<T> {
  system: string
  user: string
  parse: (raw: string) => T
  logLabel: string
  temperature: number
  baseMaxTokens: number
  maxMaxTokens: number
  retryPrompt: string
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}

async function callJson<T>(input: CallJsonInput<T>): Promise<T> {
  const content: ChatContentPart[] = [{ type: 'text', text: input.user }]
  const messages: ChatMessage[] = [
    { role: 'system', content: input.system },
    { role: 'user', content },
  ]
  const result = await chatJson(
    textEndpoint(),
    {
      model: ENDPOINTS.text.model,
      messages,
      temperature: input.temperature,
      maxTokens: input.baseMaxTokens,
      stream: true,
    },
    {
      baseMaxTokens: input.baseMaxTokens,
      maxMaxTokens: input.maxMaxTokens,
      retryPrompt: input.retryPrompt,
      parse: input.parse,
      signal: input.signal,
      onProgress: input.onProgress,
      connectTimeoutMs: 120_000,
      idleTimeoutMs: 180_000,
      logLabel: input.logLabel,
    },
  )
  return result.data
}

// ---------- 生成器 ----------

const NICHE_SYSTEM_PROMPT = `你在帮个人创作者确定 Instagram 内容账号的细分定位。
用户会给出一个想做的大方向。请输出 JSON：
{
  "niche": "更具体的细分领域名称",
  "audience": "目标受众是谁、他们当前最痛的问题",
  "pillars": ["三到五个可持续更新的内容支柱"],
  "keywords": ["五到八个受众会搜索或使用的关键词"],
  "positioning": "一句话账号定位，说明为谁提供什么价值"
}
规则：
- 基于用户输入收窄到具体可执行的人群和主题，不要泛泛而谈。
- 内容支柱要能反复产出不同帖子，避免互相重叠。
- 不要承诺收益、不要写空话。`

export async function generateNicheBrief(input: {
  nicheInput: string
  language: GrowthLanguage
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<GrowthNicheBrief> {
  const nicheInput = input.nicheInput.trim()
  if (!nicheInput) throw new AppError({ kind: 'validation', message: '先填写细分领域' })
  return callJson({
    system: NICHE_SYSTEM_PROMPT,
    user: [`大方向：${nicheInput}`, languageInstruction(input.language)].join('\n'),
    parse: parseNicheBrief,
    logLabel: '内容增长·定位方案',
    temperature: 0.6,
    baseMaxTokens: 2_000,
    maxMaxTokens: 4_000,
    retryPrompt: '上次输出不完整。请输出完整 JSON，必须包含 niche、audience、pillars、keywords、positioning。',
    signal: input.signal,
    onProgress: input.onProgress,
  })
}

const ACCOUNT_SYSTEM_PROMPT = `你在给 Instagram 内容账号做包装。根据细分定位输出 JSON：
{
  "displayName": "账号显示名，简短好记",
  "username": "英文/拼音用户名，不含空格、不含 @，尽量短",
  "bio": "简介，两三行，说明提供什么和关注理由，可包含一句行动号召",
  "logoPrompt": "生成头像 logo 用的英文画面描述，包含主体、配色、风格，不要真实品牌"
}
规则：
- 用户名只用字母、数字、下划线和点。
- 不要虚构已有账号或品牌。`

export async function generateAccountPlan(input: {
  niche: GrowthNicheBrief
  language: GrowthLanguage
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<GrowthAccountPlan> {
  const user = [
    `细分领域：${input.niche.niche}`,
    `目标受众：${input.niche.audience}`,
    `一句话定位：${input.niche.positioning}`,
    `内容支柱：${input.niche.pillars.join('、')}`,
    languageInstruction(input.language),
  ].join('\n')
  return callJson({
    system: ACCOUNT_SYSTEM_PROMPT,
    user,
    parse: parseAccountPlan,
    logLabel: '内容增长·账号包装',
    temperature: 0.7,
    baseMaxTokens: 1_500,
    maxMaxTokens: 3_000,
    retryPrompt: '上次输出不完整。请输出完整 JSON，包含 displayName、username、bio、logoPrompt。',
    signal: input.signal,
    onProgress: input.onProgress,
  })
}

const REFERENCE_SYSTEM_PROMPT = `你在拆解一条社交媒体爆款帖子。用户会给出帖子正文、链接或备注。
请输出 JSON：
{
  "hook": "开头钩子怎么抓注意力",
  "painPoint": "击中了受众什么痛点或欲望",
  "structure": ["按顺序概括正文的段落结构"],
  "cta": "结尾的行动号召或互动引导",
  "whyViral": ["三到五条具体可复用的爆款原因"]
}
规则：
- 只基于给定材料，不编造互动数据。
- 原因要落到具体写法、结构或情绪，不要写空话。`

export async function analyzeReferencePost(input: {
  reference: Pick<GrowthReference, 'text' | 'url' | 'note'>
  language: GrowthLanguage
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<GrowthReferenceAnalysis> {
  const text = input.reference.text.trim()
  if (!text) throw new AppError({ kind: 'validation', message: '对标内容为空' })
  const user = [
    `对标正文：\n${text}`,
    `链接：${input.reference.url.trim() || '无'}`,
    `备注：${input.reference.note.trim() || '无'}`,
    languageInstruction(input.language),
  ].join('\n')
  return callJson({
    system: REFERENCE_SYSTEM_PROMPT,
    user,
    parse: parseReferenceAnalysis,
    logLabel: '内容增长·对标拆解',
    temperature: 0.4,
    baseMaxTokens: 2_000,
    maxMaxTokens: 4_000,
    retryPrompt: '上次输出不完整。请输出完整 JSON，包含 hook、painPoint、structure、cta、whyViral。',
    signal: input.signal,
    onProgress: input.onProgress,
  })
}

const SUMMARY_SYSTEM_PROMPT = `你在汇总多条对标爆款的共性。用户会给出每条对标的正文和拆解结果。
输出 JSON：
{
  "summary": ["三到八条跨帖子共性，指出可复用的钩子类型、结构、情绪和 CTA 模式"]
}
规则：
- 只总结给出的材料，不编造新帖子或数据。
- 每条一句话，具体可执行。`

export async function summarizeReferences(input: {
  references: GrowthReference[]
  language: GrowthLanguage
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<string[]> {
  const blocks = input.references.map((reference, index) => {
    const analysis = reference.analysis
    return [
      `对标 ${index + 1}（id=${reference.id}）`,
      `正文：${reference.text.slice(0, 1_200)}`,
      analysis
        ? `拆解：钩子=${analysis.hook}；痛点=${analysis.painPoint}；结构=${analysis.structure.join(' → ')}；CTA=${analysis.cta}；原因=${analysis.whyViral.join('；')}`
        : '拆解：无',
    ].join('\n')
  })
  const user = [blocks.join('\n\n'), languageInstruction(input.language)].join('\n\n')
  return callJson({
    system: SUMMARY_SYSTEM_PROMPT,
    user,
    parse: parseResearchSummary,
    logLabel: '内容增长·对标共性',
    temperature: 0.4,
    baseMaxTokens: 2_000,
    maxMaxTokens: 4_000,
    retryPrompt: '上次输出不完整。请输出完整 JSON，summary 为 3-8 条字符串数组。',
    signal: input.signal,
    onProgress: input.onProgress,
  })
}

const POSTS_SYSTEM_PROMPT = `你既是用户指定细分领域的资深专家（具备系统化的专业知识、实操经验和判断标准），也是 Instagram 内容策略师。
用户会给出账号定位、账号包装、对标共性和对标拆解。请用你的专业知识产出原创、可执行、信息密度高的帖子，并输出 JSON：
{
  "posts": [
    {
      "referenceId": "参考的对标 id，没有可留空字符串",
      "hook": "帖子开头钩子",
      "caption": "完整正文，可分段落，带换行",
      "tags": ["标签，不带 #"],
      "cta": "结尾行动号召",
      "imageTitle": "图上主标题，简短有力",
      "imageSubtitle": "图上副标题，一句话说明核心观点",
      "imagePoints": ["3-5 条图上知识要点，每条包含一个具体做法、判断标准或常见误区"],
      "imagePrompt": "这张帖子配图用的英文美术指导"
    }
  ]
}
规则：
- 以领域专家身份调用专业知识：正文和图上要点要给出具体方法、步骤、清单、判断标准、常见误区或案例，术语准确、逻辑自洽；禁止「内容优质」「值得一看」这类空泛套话。
- 不编造统计数据、研究、引用或来源；不确定的内容用经验性表述；不做医疗、收益或法律保证。
- 必须按用户要求返回足够条数的帖子，每条聚焦一个明确主题，覆盖不同内容支柱。
- hook、caption、imageTitle、imageSubtitle、imagePoints 必须讲同一件事；caption 展开解释要点，不是简单重复。
- imageTitle 简洁有力（英文 4-10 词，中文不超过 16 字）；imageSubtitle 一句话（英文不超过 18 词，中文不超过 28 字）；imagePoints 必须 3-5 条（英文每条不超过 14 词，中文每条不超过 22 字），彼此不重复、可独立阅读。
- imagePrompt 用英文写，给出完整美术指导：画面主体与场景、构图与分区（顶部标题区/中部要点区/下部插画区）、插画风格、配色、光影、材质细节和整体质感，要求高端编辑级信息图插画、高细节；不要在 imagePrompt 里写具体文字行，图上文字由 imageTitle/imageSubtitle/imagePoints 决定。
- 只借鉴对标的结构和节奏，不抄原文句子，不写作者名或账号名。
- 标签贴合受众搜索词，不要堆无关热门词。
- 只输出 JSON，不要 Markdown 代码块或解释。`

export async function generatePosts(input: {
  niche: GrowthNicheBrief
  account: GrowthAccountPlan
  references: GrowthReference[]
  researchSummary: string[]
  count: number
  language: GrowthLanguage
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<GrowthPostDraft[]> {
  const count = Math.min(30, Math.max(1, Math.trunc(input.count) || 7))
  const referenceBlocks = input.references.map((reference, index) => {
    const analysis = reference.analysis
    return [
      `id=${reference.id}（对标 ${index + 1}）`,
      `正文：${reference.text.slice(0, 1_000)}`,
      analysis
        ? `拆解：钩子=${analysis.hook}；痛点=${analysis.painPoint}；结构=${analysis.structure.join(' → ')}；CTA=${analysis.cta}；原因=${analysis.whyViral.join('；')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n')
  })
  const user = [
    `细分领域：${input.niche.niche}`,
    `目标受众：${input.niche.audience}`,
    `定位：${input.niche.positioning}`,
    `内容支柱：${input.niche.pillars.join('、')}`,
    `账号显示名：${input.account.displayName}`,
    `账号简介：${input.account.bio}`,
    `对标共性：${input.researchSummary.join('；') || '无'}`,
    `需要生成 ${count} 条帖子。`,
    '对标材料：',
    referenceBlocks.join('\n\n') || '无',
    languageInstruction(input.language),
  ].join('\n')
  const validIds = input.references.map((reference) => reference.id)
  return callJson({
    system: POSTS_SYSTEM_PROMPT,
    user,
    parse: (raw) => parsePosts(raw, validIds).slice(0, count),
    logLabel: `内容增长·批量改写 ${count} 条`,
    temperature: 0.65,
    baseMaxTokens: Math.min(16_000, 3_000 + count * 1_400),
    maxMaxTokens: Math.min(32_000, 6_000 + count * 2_800),
    retryPrompt: `上次输出不完整。请输出完整 JSON，posts 数组包含 ${count} 条，每条必须有 referenceId、hook、caption、tags、cta、imageTitle、imageSubtitle、imagePoints（3-5 条）、imagePrompt。`,
    signal: input.signal,
    onProgress: input.onProgress,
  })
}

const MAINTENANCE_SYSTEM_PROMPT = `你在给 Instagram 新账号做发布后的运营维护计划。根据细分定位输出 JSON：
{
  "replies": [
    { "scenario": "评论区出现的场景，例如求链接/质疑/共鸣", "reply": "可以直接使用的回复模板" }
  ],
  "checklist": ["每日或每周维护动作"]
}
规则：
- 回复模板自然、简短，不承诺收益，不刷屏。
- 检查清单覆盖回复评论、保存新爆款、复盘数据。`

export async function generateMaintenancePlan(input: {
  niche: GrowthNicheBrief
  language: GrowthLanguage
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<GrowthMaintenancePlan> {
  const user = [
    `细分领域：${input.niche.niche}`,
    `目标受众：${input.niche.audience}`,
    `定位：${input.niche.positioning}`,
    `内容支柱：${input.niche.pillars.join('、')}`,
    languageInstruction(input.language),
  ].join('\n')
  return callJson({
    system: MAINTENANCE_SYSTEM_PROMPT,
    user,
    parse: parseMaintenancePlan,
    logLabel: '内容增长·运营维护',
    temperature: 0.6,
    baseMaxTokens: 2_000,
    maxMaxTokens: 4_000,
    retryPrompt: '上次输出不完整。请输出完整 JSON，包含 replies 数组和 checklist 数组。',
    signal: input.signal,
    onProgress: input.onProgress,
  })
}

const MONETIZATION_SYSTEM_PROMPT = `你在给 Instagram 账号规划设计变现路径。根据细分定位输出 JSON：
{
  "options": [
    {
      "kind": "digital",
      "title": "数字产品方案",
      "firstStep": "本周就能做的第一步",
      "notes": "定价、交付方式或注意事项"
    },
    {
      "kind": "affiliate",
      "title": "联盟佣金方案",
      "firstStep": "第一步",
      "notes": "适合推广的品类和合规提醒"
    },
    {
      "kind": "brand",
      "title": "品牌喊话方案",
      "firstStep": "第一步",
      "notes": "报价、作品集或联系品牌的方式"
    }
  ]
}
规则：
- kind 必须是 digital、affiliate、brand 各一条。
- 不承诺具体收入，不推荐违规灰产。`

export async function generateMonetizationPlan(input: {
  niche: GrowthNicheBrief
  language: GrowthLanguage
  signal?: AbortSignal
  onProgress?: (progress: ChatJsonProgress) => void
}): Promise<GrowthMonetizationPlan> {
  const user = [
    `细分领域：${input.niche.niche}`,
    `目标受众：${input.niche.audience}`,
    `定位：${input.niche.positioning}`,
    `内容支柱：${input.niche.pillars.join('、')}`,
    languageInstruction(input.language),
  ].join('\n')
  return callJson({
    system: MONETIZATION_SYSTEM_PROMPT,
    user,
    parse: parseMonetizationPlan,
    logLabel: '内容增长·变现方案',
    temperature: 0.6,
    baseMaxTokens: 2_500,
    maxMaxTokens: 5_000,
    retryPrompt: '上次输出不完整。请输出完整 JSON，options 必须包含 digital、affiliate、brand 三种方案。',
    signal: input.signal,
    onProgress: input.onProgress,
  })
}

// ---------- 图片 ----------

export interface GenerateGrowthImageResult {
  dataUrl: string
  prompt: string
  seed: number | null
}

/** 生成一张帖子配图或 logo；返回 data URL，由调用方落库。 */
export async function generateGrowthImage(input: {
  /** 画面/插画方向；传了 text 时同时生成图上知识卡文字 */
  prompt: string
  language: GrowthLanguage
  text?: GrowthImageText
  size?: string
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
  logLabel?: string
}): Promise<GenerateGrowthImageResult> {
  if (!isEndpointConfigured(ENDPOINTS.image)) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法生成配图' })
  }
  const prompt = input.text
    ? buildGrowthImagePrompt({
        title: input.text.title,
        subtitle: input.text.subtitle,
        points: input.text.points,
        visualPrompt: input.prompt,
        language: input.language,
      })
    : buildGrowthLogoPrompt(input.prompt, input.language)
  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size: input.size ?? '1024x1024',
      partialImages: 3,
      referenceMode: ENDPOINTS.image.refMode,
      extra: { response_format: 'b64_json' },
    },
    {
      signal: input.signal,
      connectTimeoutMs: 180_000,
      idleTimeoutMs: 300_000,
      logLabel: input.logLabel ?? '内容增长·配图',
    },
  )
  let seed: number | null = null
  for await (const event of events) {
    if (event.type === 'done') continue
    const dataUrl = imageToDataUrl(event.image)
    if (!dataUrl) continue
    if (event.type === 'partial') {
      input.onPartial?.(dataUrl)
      continue
    }
    seed = event.image.seed
    return { dataUrl, prompt, seed }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}

export function isGrowthTextConfigured(): boolean {
  return isEndpointConfigured(ENDPOINTS.text)
}

export function isGrowthImageConfigured(): boolean {
  return isEndpointConfigured(ENDPOINTS.image)
}
