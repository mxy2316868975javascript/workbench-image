/** 提问起稿：先给出准确答案，再把同一个答案写成上下双格候选，支持按修改意见重写。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import type { RedrawCopyItem } from './draft.ts'
import { clipCopyText, REDRAW_COPY_BOTTOM_MAX, REDRAW_COPY_TOP_MAX } from './source-copy.ts'

export const QUESTION_MAX_PAIRS = 30

export interface QuestionCopyPair {
  top: string
  bottom: string
}

export interface QuestionCopyResult {
  /** 给用户核对和修改的直接答案；问题缺信息时为需要补充的说明 */
  answer: string
  /** 基于同一答案生成的双格候选；信息不足时为空数组 */
  pairs: QuestionCopyPair[]
}

export interface BuildQuestionPromptInput {
  question: string
  /** 已确认或用户修改过的答案；传入后只按它写双格，不再重新作答 */
  answer?: string
  /** 当前角色设定摘要；用于回答「你……」这类指角色的问题 */
  character?: string
  /** 重写已选双格时传入当前双格 */
  current?: QuestionCopyPair[]
  /** 用户给出的修改意见 */
  feedback?: string
}

export interface GenerateQuestionInput extends BuildQuestionPromptInput {
  signal?: AbortSignal
}

function clipQuestionPair(raw: unknown): QuestionCopyPair | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const top = typeof record.top === 'string' ? clipCopyText(record.top, REDRAW_COPY_TOP_MAX) : ''
  const bottom = typeof record.bottom === 'string' ? clipCopyText(record.bottom, REDRAW_COPY_BOTTOM_MAX) : ''
  if (!top || !bottom) return null
  return { top, bottom }
}

export function normalizeQuestionPairs(raw: unknown): QuestionCopyPair[] {
  if (!Array.isArray(raw)) return []
  const pairs: QuestionCopyPair[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const pair = clipQuestionPair(item)
    if (!pair || seen.has(pair.top)) continue
    seen.add(pair.top)
    pairs.push(pair)
    if (pairs.length >= QUESTION_MAX_PAIRS) break
  }
  return pairs
}

export function parseQuestionDraftJson(raw: string): QuestionCopyResult {
  const data = extractJson(raw, '提问与双格文案')
  const record = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null
  const answer = typeof record?.answer === 'string' ? record.answer.trim() : ''
  if (!answer) throw new AppError({ kind: 'validation', message: '模型没有返回答案' })
  const rawPairs =
    record && Array.isArray(record.pairs)
      ? (record.pairs as unknown[])
      : record && Array.isArray(record.items)
        ? (record.items as unknown[])
        : null
  const pairs = normalizeQuestionPairs(rawPairs ?? [])
  if (rawPairs && rawPairs.length > 0 && pairs.length === 0) {
    throw new AppError({ kind: 'validation', message: '模型返回的双格文案不可用' })
  }
  return { answer, pairs }
}

export function buildQuestionPrompt(input: BuildQuestionPromptInput): string {
  const question = input.question.trim()
  if (!question) throw new AppError({ kind: 'validation', message: '请输入提问或主题' })
  const answer = input.answer?.trim() ?? ''
  const feedback = input.feedback?.trim() ?? ''
  const character = input.character?.trim() ?? ''
  const current = normalizeQuestionPairs(input.current ?? [])
  const rewriting = Boolean(feedback && current.length > 0)
  const hasAnswer = Boolean(answer)

  const sections = [`用户提问/主题：\n${question}`]
  if (character) {
    sections.push(`当前角色设定（当问题里的「你」指角色时以此为准；设定没写的内容不要编造）：\n${character}`)
  }
  if (hasAnswer) {
    sections.push(`用户已确认的答案（必须以此为准，不得改变其中的事实、数字、地名和结论）：\n${answer}`)
  }
  if (rewriting) {
    const currentText = current
      .map((pair, index) => `${index + 1}. 上格：${pair.top}\n   下格：${pair.bottom}`)
      .join('\n')
    sections.push(`当前已选双格（共 ${current.length} 组，可能已被用户手动修改）：\n${currentText}`)
    sections.push(
      `修改意见：\n${feedback}\n请只修订上面给出的双格，保持组数不变，不要增删组数；未被要求改动的优点可以保留。`,
    )
  } else if (feedback) {
    sections.push(`补充要求：\n${feedback}`)
  }

  const taskRule = rewriting
    ? `- 本次是重写任务：只修订给出的 ${current.length} 组已选双格，保持组数不变，不要额外生成新候选；每组仍须忠实于${hasAnswer ? '已确认答案' : '正确回答'}。`
    : `- 在 answer 确定后写出 ${QUESTION_MAX_PAIRS} 组互不重复的双格候选供用户挑选：事实题是同一答案的不同表达或切入角度；清单/建议/观点题则是不同情况、不同理由或不同做法的具体要点，角度要实质不同，不能只做同义词改写凑数。每组都要能独立成卡。`
  const answerRule = hasAnswer
    ? '- 用户已提供确认过的答案：answer 原样返回该答案，不要另行作答，不得改写其中的事实、数字、地名和结论。'
    : '- 先判断问题信息是否足够：若缺少关键信息或指代不明（例如问「你的家乡」但没说明是哪个城市、哪位角色，且没有角色设定），不要猜测也不要编造；answer 写明需要补充什么（一两句话），pairs 输出空数组。问题里的「你」有角色设定时按角色设定回答，设定没写的内容直接说明，不要补造身份或经历。'
  const noAnswerRule = hasAnswer ? '' : '\n- 如果信息不足或需要澄清，pairs 输出空数组；不要为了凑候选而编造答案。'

  return `你是严谨的知识编辑与双格文案作者。请回答用户的提问，再把答案写成「上格金句 + 下格承接」双格候选。

规则：
- answer 字段是给用户核对和修改的答案：事实题直接给唯一正确答案（2–4 句）；清单/建议/观点类问题（如「哪些情况……」「有什么办法……」「怎么看……」）用 1、2、3…… 分点列出多个实质不同的要点，每条一句话说清情况或结论。事实必须可靠，不确定就明确说不确定或建议核实，禁止编造数据、研究、专家、机构、引语、古地名出处或来源。
${answerRule}
- 双格候选必须紧扣正确答案：事实题围绕同一个正确答案换表达或切入角度，不能给出不同答案；清单/建议/观点题每组对应 answer 里的一个具体分点，也可对同一分点换角度展开，但事实和结论必须与 answer 一致、不能互相矛盾。
- 清单式回答与双格的映射示例（只示意格式，不要照抄内容）：提问「哪些婚礼不用随礼？」时，answer 可写「1、许久不联系的人，突然喊你去参加婚礼随礼\n2、亲戚不亲自告知，托人传话要礼金，直接不用搭理\n3、微信群发的婚礼邀请，不必当真，无需随礼\n4、同事起哄让你随份子，不想随礼，不用死撑面子」，对应双格如 {"top":"许久不联系的人突然喊你随礼","bottom":"关系没到，不必随礼"}。
${taskRule}
- top 是上格短金句或具体场景，最多 ${REDRAW_COPY_TOP_MAX} 字；bottom 是下格承接、结论或行动提示，最多 ${REDRAW_COPY_BOTTOM_MAX} 字，不能是 top 的重复。
- 不要输出话题标签、emoji、作者署名；提问是中文就输出中文，是英文就输出英文。
- 只输出合法 JSON，不要 Markdown 代码块、不要解释：
{"answer":"直接、准确的答案；清单题用 1、2、3… 分点","pairs":[{"top":"...","bottom":"..."}]}${noAnswerRule}

${sections.join('\n\n')}`
}

export async function generateQuestionCopy(input: GenerateQuestionInput): Promise<QuestionCopyResult> {
  const question = input.question.trim()
  if (!question) throw new AppError({ kind: 'validation', message: '请输入提问或主题' })
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成提问初稿' })
  }
  const { chatJson } = await import('../openai/json.ts')
  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.text.model,
      messages: [
        {
          role: 'system',
          content:
            '你只输出合法 JSON。先准确回答问题（清单/建议类问题用 1、2、3… 分点列要点），不确定或信息不足就说明；再围绕答案写双格，不编造事实。',
        },
        { role: 'user', content: buildQuestionPrompt(input) },
      ],
      temperature: 0.45,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 6000,
      maxMaxTokens: 12000,
      retryPrompt: `上次输出无法解析。请只输出 JSON：{"answer":"...","pairs":[{"top":"...","bottom":"..."}]}，最多 ${QUESTION_MAX_PAIRS} 组；信息不足时 pairs 输出空数组。不要代码块，字符串用双引号。`,
      signal: input.signal,
      logLabel: '提问起稿',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => parseQuestionDraftJson(raw),
    },
  )
  return result.data
}

/** 把双格初稿转成工作流文案项：来源标记为提问，不关联来源图。 */
export function buildQuestionCopyItems(pairs: QuestionCopyPair[]): RedrawCopyItem[] {
  return normalizeQuestionPairs(pairs).map((pair, index) => ({
    index,
    top: pair.top,
    bottom: pair.bottom,
    sourceImageIndex: null,
    sourceLayout: 'text',
    origin: 'question',
    inferredBottom: false,
  }))
}
