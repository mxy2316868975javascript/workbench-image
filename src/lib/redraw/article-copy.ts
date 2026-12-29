/** 一句话起稿：根据输入的一句话/问题生成文章配图的双格文案计划。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { RedrawCopyItem } from './draft.ts'
import { REDRAW_COPY_BOTTOM_MAX, REDRAW_COPY_TOP_MAX } from './source-copy.ts'
import { cleanDuplicatedTitlePrefix, estimateTitleLineCount, stripLeadingTitleNumber } from './template.ts'

export const ARTICLE_MIN_CARDS = 1
export const ARTICLE_DEFAULT_CARDS = 30
export const ARTICLE_MAX_CARDS = 30

export const ARTICLE_LAYOUTS = ['double-items', 'item-comment', 'contrast', 'viewpoint'] as const
export type ArticleLayout = (typeof ARTICLE_LAYOUTS)[number]

export const ARTICLE_LAYOUT_LABELS: Record<ArticleLayout, string> = {
  'double-items': '双条目',
  'item-comment': '条目+点评',
  contrast: '对照',
  viewpoint: '观点',
}

export type ArticlePrefixMode = 'number' | 'none'

export interface ArticleItem {
  title: string
  comment?: string
}

export interface ArticlePlan {
  layout: ArticleLayout
  prefixMode: ArticlePrefixMode
  items: ArticleItem[]
  closing?: string
  clarification?: string
}

export interface BuildArticleCopyPromptInput {
  input: string
  layout?: ArticleLayout | null
  count?: number
  character?: string
  feedback?: string
  current?: ArticlePlan | null
}

export interface GenerateArticleCopyInput extends BuildArticleCopyPromptInput {
  signal?: AbortSignal
}

export interface ArticleCopyIssue {
  cardIndex: number
  panel: 'top' | 'bottom'
  message: string
}

export interface FormattedArticleCopies {
  copies: RedrawCopyItem[]
  issues: ArticleCopyIssue[]
}

const SHARE_NOISE_PATTERNS: RegExp[] = [
  /先复制一下[\s\S]*$/,
  /先复制再打开[\s\S]*$/,
  /复制一下这行字[\s\S]*$/,
  /复制内容后[\s\S]*$/,
  /内容复制后[\s\S]*$/,
  /复制后前往[\s\S]*$/,
  /复制后直接打开[\s\S]*$/,
  /复制后[\s\S]*$/,
  /存下链接[\s\S]*$/,
  /存好这段口令[\s\S]*$/,
  /打开【小红书】[\s\S]*$/,
  /去【小红书】[\s\S]*$/,
  /进入【小红书】[\s\S]*$/,
  /这篇笔记[\s\S]*$/,
]

/** 清理分享文案里的 URL、复制引导语、话题标签与 emoji；保留主标题原文和标点。 */
export function cleanCoverTitle(raw: string): string {
  let text = raw.replace(/\r\n?/g, '\n')
  text = text.replace(/https?:\/\/\S+/gi, ' ')
  for (const pattern of SHARE_NOISE_PATTERNS) text = text.replace(pattern, ' ')
  text = text.split('#')[0] ?? ''
  text = text.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ')
  return text.replace(/\s+/g, ' ').trim()
}

export function clampArticleCardCount(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return ARTICLE_DEFAULT_CARDS
  return Math.min(ARTICLE_MAX_CARDS, Math.max(ARTICLE_MIN_CARDS, Math.round(numeric)))
}

function pairsTwoPerCard(layout: ArticleLayout): boolean {
  return layout === 'double-items' || layout === 'contrast'
}

function needsComment(layout: ArticleLayout): boolean {
  return layout !== 'double-items'
}

function maxItemsForLayout(layout: ArticleLayout): number {
  return pairsTwoPerCard(layout) ? ARTICLE_MAX_CARDS * 2 : ARTICLE_MAX_CARDS
}

function trimText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function readClarification(record: Record<string, unknown>): string {
  return trimText(record.clarification)
}

function readClosing(record: Record<string, unknown>): string {
  return trimText(record.closing)
}

export function buildArticleCopyPrompt(input: BuildArticleCopyPromptInput): string {
  const coverTitle = cleanCoverTitle(input.input)
  if (!coverTitle) throw new AppError({ kind: 'validation', message: '请输入一句话或问题' })
  const count = clampArticleCardCount(input.count ?? ARTICLE_DEFAULT_CARDS)
  const requestedLayout = input.layout && ARTICLE_LAYOUTS.includes(input.layout) ? input.layout : null
  const feedback = input.feedback?.trim() ?? ''
  const character = input.character?.trim() ?? ''
  const current = input.current && input.current.items.length > 0 ? input.current : null
  const rewriting = Boolean(feedback && current)

  const sections = [`输入的一句话/问题（封面标题，已锁定，不要改写）：\n${coverTitle}`]
  if (character) {
    sections.push(`当前角色设定（当问题里的「你」指角色时以此为准；设定没写的内容不要编造）：\n${character}`)
  }
  if (rewriting && current) {
    sections.push(`当前文案方案（需要按修改意见修订）：\n${JSON.stringify(current, null, 2)}`)
    sections.push(`修改意见：\n${feedback}`)
  } else if (feedback) {
    sections.push(`补充要求：\n${feedback}`)
  }

  const layoutRules = `版式只能选一种（不要混合）：
- double-items 双条目：每张图上下两格是两条并列的独立短句，适合忠告/清单/推荐（如「1、穷地不考编 / 2、富地不从政」「1、一月吃车厘子 / 2、二月吃草莓」）；prefixMode 为 number 时程序会自动加「1、2、…」跨图编号，title 里不要再写序号；prefixMode 为 none 时标题内可自带「一月」「1912年：」等前缀。
- item-comment 条目+点评：每张图 1 个条目，上下格是一对关系：title=标题/时间/特征/描述（如「2018 脏脏包」「睡不到的那个」「爱咬吸管的人」），comment=点评/结果/命名/结论（如「排队抢、吃完满脸可可粉」「叫白月光」「往往比较好色」）。
- contrast 对照：每张图上下两格是一对对照概念，每个条目都要有 title 与 comment，程序会拼成「title=comment」作为一格（如「内耗=正在找屎吃」「执念=不是屎不吃」）。
- viewpoint 观点：每张图 1 个条目，title=观点句，comment=解释或承接（上格 title，下格 comment）。
- 选择规则：每条内容是「上格引出 + 下格给出名称/结论/点评」的一对关系时用 item-comment；每条内容是独立并列短句时用 double-items。`

  const countRule = `数量规则：
- 默认请求生成 ${count} 张图；double-items 和 contrast 每张图需要 2 条，所以 items 目标数量为 ${count * 2} 条；item-comment 和 viewpoint 每张图 1 条，items 目标数量为 ${count} 条。
- 如果输入句本身有明确数量（如「16部」「十二个月」），以该数量作为 items 总数（不是每张图的条数）；双条目/对照仍按每图 2 条配图，图片数向上取整，可在 closing 中补一句收尾。
- 每个条目只写一个独立对象或一个分点，不要把同一个对象或同一个时间点拆成两条；时间类清单每个时间点只出一条（例如「一月吃车厘子」「二月吃草莓」），不要重复同一前缀。
- double-items 和 contrast 的 items 尽量为偶数；如果是奇数，必须提供 closing。
- 不能为了凑数量编造；无法达到请求数量时可以少给。`

  const taskRule = rewriting
    ? `- 本次是重写任务：沿用当前方案的 layout、prefixMode 和条目数量（除非修改意见明确要求更改），按修改意见修订；事实和数字不得改变，输出完整修订后的 plan。`
    : requestedLayout
      ? `- 本次版式必须使用 ${requestedLayout}（${ARTICLE_LAYOUT_LABELS[requestedLayout]}）。`
      : '- 先根据输入句判断最合适的版式，再按该版式输出。'
  const sectionsRule = rewriting
    ? ''
    : '\n- 若固定了版式但当前条目字段不匹配，请按该版式补齐 title/comment，而不是换版式。'

  return `你是小红书上「双格图文」的资深编辑。请根据用户输入的一句话/问题，生成一组文章配图的双格文案计划。

${layoutRules}
${countRule}
${taskRule}${sectionsRule}

事实与信息规则：
- 事实、品牌、影视、历史、年份、数字必须真实准确；禁止编造数据、研究、专家、出处或不存在的内容。
- 若输入信息不足或指代不明（例如只说「你的家乡」但没说是哪个城市/哪位角色），不要猜：在 clarification 写「需要补充：…」，items 输出空数组。
- 有角色设定且问题里的「你」指角色时按设定回答，设定没写的内容不要补造。
- 所有双格内容必须与正确答案一致，不能出现互相矛盾的事实或结论。

文字格式：
- 每条 title/comment 都是单行纯文本，尽量 5–18 个中文字符；上格最多 ${REDRAW_COPY_TOP_MAX} 字，下格最多 ${REDRAW_COPY_BOTTOM_MAX} 字。
- 不要出现 Markdown、话题标签 #、emoji、URL、作者署名、序号以外的解释；标题末尾不加句号；上下格内容不能重复。
- 只模仿下面的句式与长度，不要照抄内容：
  · 2018 脏脏包 / 排队抢、吃完满脸可可粉
  · 一月吃车厘子 / 二月吃草莓
  · 1912年：千万别进宫当太监 / 1949年：一定要放弃国军，加入我党
  · 内耗=正在找屎吃 / 执念=不是屎不吃
  · 1、想笑出声，看《功夫》 / 2、想哭出声，看《忠犬八公》
  · 1、霸王茶姬，喝白雾红尘 / 2、喜茶，喝多肉葡萄
  · 1、2025年：手机把我的孩子都毁了 / 2、2013年：电脑把我的孩子都毁了
- 不要输出封面标题字段：封面标题由系统使用上面锁定的输入原句。

只输出合法 JSON，不要 Markdown 代码块、不要解释：
{"layout":"double-items | item-comment | contrast | viewpoint","prefixMode":"number | none","closing":"","items":[{"title":"条目标题","comment":"点评或解释，double-items 可省略"}],"clarification":""}

${sections.join('\n\n')}`
}

function parseLayout(value: unknown): ArticleLayout | null {
  return typeof value === 'string' && ARTICLE_LAYOUTS.includes(value as ArticleLayout) ? (value as ArticleLayout) : null
}

export function parseArticlePlanJson(raw: string, options: { layout?: ArticleLayout | null } = {}): ArticlePlan {
  const data = extractJson(raw, '文章配图文案')
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError({ kind: 'validation', message: '模型没有返回文案方案' })
  }
  const record = data as Record<string, unknown>
  const clarification = readClarification(record)
  const rawItems = Array.isArray(record.items) ? record.items : []
  const layout = options.layout ?? parseLayout(record.layout)
  if (!layout) {
    if (clarification && rawItems.length === 0) {
      return { layout: 'double-items', prefixMode: 'number', items: [], clarification }
    }
    throw new AppError({ kind: 'validation', message: '模型没有返回有效的版式' })
  }

  const items: ArticleItem[] = []
  const seen = new Set<string>()
  const limit = maxItemsForLayout(layout)
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue
    const itemRecord = rawItem as Record<string, unknown>
    const title = cleanDuplicatedTitlePrefix(trimText(itemRecord.title))
    const comment = trimText(itemRecord.comment)
    if (!title) continue
    if (needsComment(layout) && !comment) continue
    const pair: ArticleItem = needsComment(layout) ? { title, comment } : { title }
    const key = `${pair.title}\u0000${pair.comment ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push(pair)
    if (items.length >= limit) break
  }

  if (items.length === 0) {
    if (clarification) {
      return {
        layout,
        prefixMode: layout === 'double-items' && record.prefixMode !== 'none' ? 'number' : 'none',
        items: [],
        clarification,
      }
    }
    throw new AppError({ kind: 'validation', message: '模型没有返回可用的文案条目' })
  }

  const rawPrefix = record.prefixMode
  const prefixMode: ArticlePrefixMode = layout === 'double-items' && rawPrefix !== 'none' ? 'number' : 'none'
  const closing = readClosing(record)
  return {
    layout,
    prefixMode,
    items,
    ...(closing ? { closing } : {}),
  }
}

export async function generateArticleCopy(input: GenerateArticleCopyInput): Promise<ArticlePlan> {
  const coverTitle = cleanCoverTitle(input.input)
  if (!coverTitle) throw new AppError({ kind: 'validation', message: '请输入一句话或问题' })
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成文章文案' })
  }
  const { chatJson } = await import('../openai/json.ts')
  const requestedLayout = input.layout && ARTICLE_LAYOUTS.includes(input.layout) ? input.layout : null
  const rewritingLayout = input.current && input.feedback?.trim() ? input.current.layout : null
  const expectedLayout = rewritingLayout ?? requestedLayout
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
    {
      model: ENDPOINTS.text.model,
      messages: [
        {
          role: 'system',
          content:
            '你只输出合法 JSON。先确保事实准确，按用户输入生成双格图文文案；信息不足就说明，不编造，不改写封面标题。',
        },
        { role: 'user', content: buildArticleCopyPrompt(input) },
      ],
      temperature: 0.6,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 6000,
      maxMaxTokens: 12000,
      retryPrompt:
        '上次输出无法解析。请只输出 JSON：{"layout":"double-items|item-comment|contrast|viewpoint","prefixMode":"number|none","closing":"","items":[{"title":"...","comment":"..."}],"clarification":""}；信息不足时 clarification 写需要补充的内容并让 items 为空。不要代码块，字符串用双引号。',
      signal: input.signal,
      logLabel: '一句话起稿',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => parseArticlePlanJson(raw, { layout: expectedLayout }),
    },
  )
  return result.data
}

function normalizedPlanItems(plan: ArticlePlan): ArticleItem[] {
  const result: ArticleItem[] = []
  for (const item of plan.items) {
    const title = item.title.replace(/\s+/g, ' ').trim()
    if (!title) continue
    if (needsComment(plan.layout)) {
      result.push({ title, comment: (item.comment ?? '').replace(/\s+/g, ' ').trim() })
    } else {
      result.push({ title })
    }
  }
  return result
}

/** 把文案计划按版式确定性排成 RedrawCopyItem[]，并返回模板/字数校验问题。 */
export function formatArticlePlanToCopy(plan: ArticlePlan): FormattedArticleCopies {
  const items = normalizedPlanItems(plan)
  const copies: RedrawCopyItem[] = []
  const issues: ArticleCopyIssue[] = []
  const fallbackClosing = '你怎么看？'

  function checkPanel(cardIndex: number, panel: 'top' | 'bottom', value: string) {
    const text = value.trim()
    if (!text) {
      issues.push({ cardIndex, panel, message: `${panel === 'top' ? '上格' : '下格'}文案不能为空` })
      return
    }
    const limit = panel === 'top' ? REDRAW_COPY_TOP_MAX : REDRAW_COPY_BOTTOM_MAX
    const chars = Array.from(text).length
    if (chars > limit) {
      issues.push({
        cardIndex,
        panel,
        message: `${panel === 'top' ? '上格' : '下格'}超过 ${limit} 字（当前 ${chars} 字）`,
      })
    }
    const lines = estimateTitleLineCount(text)
    if (lines > 2) {
      issues.push({
        cardIndex,
        panel,
        message: `${panel === 'top' ? '上格' : '下格'}约 ${lines} 行，模板最多 2 行`,
      })
    }
  }

  function pushCard(top: string, bottom: string) {
    const cardIndex = copies.length
    copies.push({
      index: cardIndex,
      top,
      bottom,
      sourceImageIndex: null,
      sourceLayout: 'text',
      origin: 'question',
      inferredBottom: false,
    })
    checkPanel(cardIndex, 'top', top)
    checkPanel(cardIndex, 'bottom', bottom)
    if (top.trim() && top.trim() === bottom.trim()) {
      issues.push({ cardIndex, panel: 'bottom', message: '上下格文案不能相同' })
    }
    return cardIndex
  }

  if (plan.layout === 'double-items') {
    for (let index = 0; index < items.length; index += 2) {
      const first = items[index]
      if (!first) break
      const second = items[index + 1]
      const top =
        plan.prefixMode === 'number'
          ? `${index + 1}、${stripLeadingTitleNumber(cleanDuplicatedTitlePrefix(first.title))}`
          : first.title
      const bottom = second
        ? plan.prefixMode === 'number'
          ? `${index + 2}、${stripLeadingTitleNumber(cleanDuplicatedTitlePrefix(second.title))}`
          : second.title
        : plan.closing?.trim() || fallbackClosing
      pushCard(top, bottom)
    }
    return { copies, issues }
  }

  if (plan.layout === 'contrast') {
    const side = (item: ArticleItem) => {
      const comment = (item.comment ?? '').trim()
      return comment ? `${item.title}=${comment}` : item.title
    }
    let index = 0
    while (index < items.length) {
      const first = items[index]
      if (!first) break
      const second = items[index + 1]
      const top = side(first)
      const bottom = second ? side(second) : plan.closing?.trim() || fallbackClosing
      const cardIndex = pushCard(top, bottom)
      if (!(first.comment ?? '').trim()) {
        issues.push({ cardIndex, panel: 'top', message: '对照条目缺少解释' })
      }
      if (second && !(second.comment ?? '').trim()) {
        issues.push({ cardIndex, panel: 'bottom', message: '对照条目缺少解释' })
      }
      index += 2
    }
    return { copies, issues }
  }

  for (const item of items) {
    pushCard(item.title, item.comment ?? '')
  }
  return { copies, issues }
}
