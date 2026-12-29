/** 把两格文案转成插画分镜：每格拆成「画面简述 + 表情 + 动作 + 手势」，并校验重复与道具过载。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError, messageOf } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'

export interface PanelCopyInput {
  index: number
  top: string
  bottom: string
}

export interface PanelBrief {
  description: string
  expression: string
  action: string
  gesture: string
  /** 景别与视角，例如全身侧身、半身特写 */
  shot?: string
  /** 角色造型、临时配饰、配角或状态 */
  staging?: string
}

export interface PanelBriefItem {
  index: number
  top: PanelBrief
  bottom: PanelBrief
}

export interface BuildPanelBriefsInput {
  panels: PanelCopyInput[]
  character: string
  style: string
  signal?: AbortSignal
}

export interface BuildPanelBriefsResult {
  briefs: PanelBriefItem[]
  warnings: string[]
}

function emptyBrief(): PanelBrief {
  return {
    shot: '全身或七分身，身体朝向与相邻画面有变化',
    staging: '无额外配饰，按角色设定保留固定服装和标志物',
    description:
      '角色围绕 2–3 个与文案意象直接相关的象征物做出与文案情绪呼应的动作，物件错落摆放，画面里不要出现文字。',
    expression: '眉头微皱、眼睛看向文案情绪对应的方向、嘴角平直、头部微低，表情清晰可辨',
    action: '身体侧向一侧并前倾，靠近道具的一侧前肢抬起，与中心物件形成明确互动',
    gesture: '靠近道具一侧的前肢抬起并指向物件，动作清晰直接',
  }
}

export function fallbackPanelBrief(): PanelBrief {
  return emptyBrief()
}

export function fallbackBriefs(panels: PanelCopyInput[]): PanelBriefItem[] {
  return panels.map((panel) => ({ index: panel.index, top: emptyBrief(), bottom: emptyBrief() }))
}

/** 兼容旧草稿里的纯字符串分镜，以及新对象结构。 */
export function normalizePanelBrief(value: unknown): PanelBrief {
  if (typeof value === 'string') {
    return { description: value.trim(), expression: '', action: '', gesture: '', shot: '', staging: '' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...emptyBrief() }
  const record = value as Record<string, unknown>
  const read = (key: string) => (typeof record[key] === 'string' ? (record[key] as string).trim() : '')
  const brief = {
    description: read('description'),
    expression: read('expression'),
    action: read('action'),
    gesture: read('gesture'),
    shot: read('shot'),
    staging: read('staging'),
  }
  if (!brief.description && !brief.expression && !brief.action && !brief.gesture && !brief.shot && !brief.staging) {
    return { ...emptyBrief() }
  }
  return brief
}

function toBriefItem(item: unknown): PanelBriefItem | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const index = typeof record.index === 'number' ? record.index : Number(record.index)
  if (!Number.isInteger(index)) return null
  return {
    index,
    top: normalizePanelBrief(record.top),
    bottom: normalizePanelBrief(record.bottom),
  }
}

function parseBriefMap(raw: string): Map<number, PanelBriefItem> {
  const data = extractJson(raw, '分镜提示词')
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).items)
      ? ((data as Record<string, unknown>).items as unknown[])
      : []
  const byIndex = new Map<number, PanelBriefItem>()
  for (const item of list) {
    const brief = toBriefItem(item)
    if (brief) byIndex.set(brief.index, brief)
  }
  return byIndex
}

export function parsePanelBriefs(raw: string, panels: PanelCopyInput[]): PanelBriefItem[] {
  const byIndex = parseBriefMap(raw)
  return panels.map((panel) => {
    const found = byIndex.get(panel.index)
    return {
      index: panel.index,
      top: found?.top ?? emptyBrief(),
      bottom: found?.bottom ?? emptyBrief(),
    }
  })
}

/** 为每张图构造带前后文上下文的文案块，帮助模型理解跨图断句。 */
export function buildPanelBriefContexts(panels: PanelCopyInput[]): string {
  return panels
    .map((panel, position) => {
      const prevBottom = panels[position - 1]?.bottom
      const nextTop = panels[position + 1]?.top
      return [
        `#${panel.index + 1}`,
        `上一张下格（仅用于理解上下文）：${prevBottom || '（无）'}`,
        `当前上格：${panel.top || '（空）'}`,
        `当前下格：${panel.bottom || '（空）'}`,
        `下一张上格（仅用于理解上下文）：${nextTop || '（无）'}`,
      ].join('\n')
    })
    .join('\n\n')
}

const BRIEF_RULES = `要求：
- 文案可能跨图断句：先结合上一张下格、当前上下格、下一张上格理解当前图在整段里的完整意思，再设计当前图画面，不要按孤立半句字面配图。
- 每张图先确定一个专属的视觉隐喻 / 动作目标（例如：被困住→半开的木门与锁链；悬着→绳子吊在半空；情绪像水→水渠 / 堤坝；拖延→断桥或停摆的钟），description 要写清角色动作、2–3 个直接服务这个语义的道具，以及道具如何表达这句话的意思或因果。
- 禁止默认堆砌沙漏、旧书、卷轴、天平、钟表、齿轮、羽毛笔、墨水瓶等通用古董填料；道具必须从文案意象里提炼；同一个道具全篇最多出现在 3 张图内，所有场景和 description 必须互不重复。
- shot：写清画面景别与视角，例如全身正面、全身侧身、七分身、半身特写、微俯视；相邻两格的景别和人物朝向必须有变化，一个系列至少安排全身、半身/特写和带配角/单人交替，避免所有图都是同一正面站姿。
- staging：按角色设定的「可变」「表演」许可写当前格的临时配饰、角色状态（如湿漉漉、沾着水珠/草屑）、材质细节，或按语义出现的小跟班/一次性配角；没有合适理由写「无额外配饰」；配角不抢主体，连续三格不要出现完全相同的造型和配角组合。
- description：40–80 字，写清角色动作、2–3 个服务语义的道具、角色状态或材质细节，以及物件如何围绕或衬托角色；画面里不要出现文字。
- expression：必须写可画的面部细节——眉毛、眼睛、嘴角、视线方向、头部角度，不能只写“专注”“沉思”一个情绪词。示例：眉头微皱、眼睛看向左下方、嘴角平直不张嘴、头部微低、视线落在书页上。
- action：写大幅、有方向的动作，包含身体朝向（面向 / 侧身 / 背对）、前倾或后仰、重心高低以及与道具的互动；避免“微微俯身、端详、专注地看”这类小动作。示例：侧身面向左侧木门、上身前倾约 30°、双脚一前一后站稳，前肢伸向门缝。
- gesture：写任何角色都能做的肢体动作（前肢 / 鳍手抬起、伸出、抵住、指向、环抱、贴靠、托起），禁止写托腮、托下巴、握笔、按住纸角、握拳、摊手、比数字、捂脸、双手合十、手指 / 掌心类依赖人类手指的手势。示例：靠近木门一侧的前肢抬起并抵住门板；双前肢环抱木匣。
- 主角统一用「角色」指代；角色设定里的固定物种、固定服装、固定标志物和禁改项不要改写，但「可变」「表演」明确允许的临时配饰、状态和配角可以写进 staging，不得遮挡或替换固定服装和标志物。
- 如果角色设定写明没有手指、鳍状手、翅膀或蹄，只写该角色实际能做的肢体动作，不要求人类手指才能完成的手势。
- 保持风格设定（__STYLE__）要求的绘画质感；场景与道具从文案意象出发，不要现代场景、不要办公电脑等现代器物。
- 不要出现任何文字、标题、字母、数字、logo、水印，也不要把文案原文写进画面描述。
- 角色设定：__CHARACTER__
- 风格：__STYLE__`

const JSON_SCHEMA_LINE =
  '[{"index":0,"top":{"shot":"景别与视角","staging":"造型/配饰/配角/状态","description":"上格画面简述","expression":"表情","action":"动作","gesture":"手势"},"bottom":{"shot":"景别与视角","staging":"造型/配饰/配角/状态","description":"下格画面简述","expression":"表情","action":"动作","gesture":"手势"}}]'

function buildBriefPrompt(input: BuildPanelBriefsInput): string {
  const rules = BRIEF_RULES.replace('__CHARACTER__', input.character.slice(0, 1400) || '参考角色参考图').replace(
    '__STYLE__',
    input.style.slice(0, 1200) || '复古博物图鉴',
  )
  return `你是插画分镜师。下面每一条是一张上下双格图的两格文案，以及相邻文案作为上下文。请为每一格写分镜字段，供图像模型生成单格插画使用。

${rules}

只输出 JSON 数组，不要 Markdown 代码块、不要解释：
${JSON_SCHEMA_LINE}

文案与上下文：
${buildPanelBriefContexts(input.panels)}`
}

function buildRepairPrompt(
  briefs: PanelBriefItem[],
  problemPanels: PanelCopyInput[],
  issues: PanelBriefIssues,
): string {
  const current = problemPanels
    .map((panel) => {
      const brief = briefs.find((item) => item.index === panel.index)
      return `#${panel.index + 1} 原分镜：${JSON.stringify({ index: panel.index, top: brief?.top, bottom: brief?.bottom })}`
    })
    .join('\n')
  return `你之前生成的分镜存在问题，请只重写下列图片的分镜，其余图片保持不动。

问题：
${issues.messages.map((message) => `- ${message}`).join('\n')}

修复要求：
- 被点名的图片必须换成与其它图片不同的专属场景、角色动作和视觉隐喻，不能复用原描述。
- 同时重写或补齐 shot 和 staging，确保景别、人物朝向、临时配饰、状态和配角与其它图片有变化；固定物种、固定服装和固定标志物不要改写。
- 每张图围绕当前文案意思设计 2–3 个直接服务语义的道具，禁止再用沙漏、旧书、卷轴、天平、钟表、齿轮、羽毛笔、墨水瓶等通用古董填料凑数（除非该道具确实是本张文案的核心意象）。
- 保留可画面部细节、身体朝向、肢体无关手势和无手指角色约束。
- 只输出 JSON 数组，包含被点名的图片编号：${JSON_SCHEMA_LINE}

问题图片的文案上下文：
${buildPanelBriefContexts(problemPanels)}

原分镜（需要重写）：
${current}`
}

const FILLER_PROPS = ['沙漏', '卷轴', '天平', '钟表', '怀表', '齿轮', '羽毛笔', '墨水瓶', '书']

const COMPARE_STRIP = /[\s，。、；：！？,.;:!?「」『』“”"'（）()【】[\]—\-…]/g

function normalizeForCompare(text: string): string {
  return text.replace(COMPARE_STRIP, '').trim()
}

function bigramDice(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return 0
  const grams = (text: string) => {
    const set = new Set<string>()
    const list = Array.from(text)
    for (let index = 0; index < list.length - 1; index += 1) set.add(`${list[index]}${list[index + 1]}`)
    return set
  }
  const ga = grams(a)
  const gb = grams(b)
  let overlap = 0
  for (const gram of ga) if (gb.has(gram)) overlap += 1
  return (2 * overlap) / (ga.size + gb.size)
}

export interface PanelBriefIssues {
  ok: boolean
  duplicateGroups: Array<{
    images: number[]
    panels: Array<{ index: number; panel: 'top' | 'bottom' }>
    reason: string
  }>
  overusedProps: Array<{ prop: string; images: number[]; count: number }>
  repeatedShots: Array<{
    first: { index: number; panel: 'top' | 'bottom' }
    second: { index: number; panel: 'top' | 'bottom' }
    shot: string
  }>
  repeatedStagings: Array<{
    panels: Array<{ index: number; panel: 'top' | 'bottom' }>
    staging: string
  }>
  messages: string[]
}

/** 校验分镜重复（描述或动作+手势高度相似）与复古通用道具过载，供自动修复和 UI 提示使用。 */
export function validatePanelBriefs(briefs: PanelBriefItem[]): PanelBriefIssues {
  const entries: Array<{
    index: number
    panel: 'top' | 'bottom'
    description: string
    actionGesture: string
    shot: string
    shotText: string
    staging: string
    stagingText: string
  }> = []
  for (const item of briefs) {
    for (const panel of ['top', 'bottom'] as const) {
      const brief = item[panel]
      const shotText = (brief.shot ?? '').trim()
      const stagingText = (brief.staging ?? '').trim()
      entries.push({
        index: item.index,
        panel,
        description: normalizeForCompare(brief.description),
        actionGesture: normalizeForCompare(`${brief.action} ${brief.gesture}`),
        shot: normalizeForCompare(shotText),
        shotText,
        staging: normalizeForCompare(stagingText),
        stagingText,
      })
    }
  }
  const parent: number[] = entries.map((_, index) => index)
  const find = (value: number): number => {
    const direct = parent[value]
    if (direct === undefined || direct === value) return value
    const root = find(direct)
    parent[value] = root
    return root
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }
  const reasons = new Map<number, string>()
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i]
      const b = entries[j]
      if (!a || !b) continue
      const descriptionScore = bigramDice(a.description, b.description)
      const actionScore = bigramDice(a.actionGesture, b.actionGesture)
      if (descriptionScore >= 0.82 || actionScore >= 0.82) {
        union(i, j)
        const root = find(i)
        reasons.set(root, descriptionScore >= 0.82 ? '画面描述高度相似' : '动作/手势高度相似')
      }
    }
  }
  const groups = new Map<number, typeof entries>()
  for (const [index, entry] of entries.entries()) {
    const root = find(index)
    const list = groups.get(root) ?? []
    list.push(entry)
    groups.set(root, list)
  }
  const duplicateGroups: PanelBriefIssues['duplicateGroups'] = []
  for (const [root, group] of groups) {
    if (group.length < 2) continue
    const images = [...new Set(group.map((entry) => entry.index))].sort((a, b) => a - b)
    duplicateGroups.push({
      images,
      panels: group.map((entry) => ({ index: entry.index, panel: entry.panel })),
      reason: reasons.get(root) ?? '画面描述高度相似',
    })
  }
  const totalImages = new Set(briefs.map((item) => item.index)).size
  const threshold = Math.max(3, Math.ceil(totalImages * 0.5))
  const overusedProps: PanelBriefIssues['overusedProps'] = []
  for (const prop of FILLER_PROPS) {
    const images = briefs
      .filter((item) => `${item.top.description} ${item.bottom.description}`.includes(prop))
      .map((item) => item.index)
      .sort((a, b) => a - b)
    if (images.length >= threshold) overusedProps.push({ prop, images, count: images.length })
  }
  overusedProps.sort((a, b) => b.count - a.count)

  const repeatedShots: PanelBriefIssues['repeatedShots'] = []
  for (let index = 1; index < entries.length; index += 1) {
    const previous = entries[index - 1]
    const current = entries[index]
    if (!previous || !current || !previous.shot || !current.shot) continue
    if (previous.shot !== current.shot) continue
    repeatedShots.push({
      first: { index: previous.index, panel: previous.panel },
      second: { index: current.index, panel: current.panel },
      shot: current.shotText,
    })
  }

  const repeatedStagings: PanelBriefIssues['repeatedStagings'] = []
  let runStart = 0
  for (let index = 1; index <= entries.length; index += 1) {
    const previous = entries[index - 1]
    const current = entries[index]
    const same = Boolean(previous?.staging) && current?.staging === previous?.staging
    if (same) continue
    const run = entries.slice(runStart, index)
    if (run.length >= 3 && run[0]?.staging) {
      repeatedStagings.push({
        panels: run.map((entry) => ({ index: entry.index, panel: entry.panel })),
        staging: run[0].stagingText,
      })
    }
    runStart = index
  }

  const messages: string[] = []
  for (const group of duplicateGroups) {
    messages.push(`第 ${group.images.map((index) => index + 1).join('、')} 张分镜重复（${group.reason}）`)
  }
  if (overusedProps.length > 0) {
    messages.push(
      `道具重复过多：${overusedProps
        .slice(0, 4)
        .map((item) => `${item.prop} ${item.count} 张`)
        .join('、')}`,
    )
  }
  for (const item of repeatedShots.slice(0, 6)) {
    messages.push(
      `第 ${item.first.index + 1} 张${item.first.panel === 'top' ? '上' : '下'}格与第 ${item.second.index + 1} 张${item.second.panel === 'top' ? '上' : '下'}格景别/视角重复（${item.shot}）`,
    )
  }
  for (const item of repeatedStagings) {
    messages.push(
      `连续 ${item.panels.length} 格造型/配角完全相同（${item.panels.map((entry) => `第${entry.index + 1}张${entry.panel === 'top' ? '上' : '下'}格`).join('、')}：${item.staging}）`,
    )
  }
  return {
    ok:
      duplicateGroups.length === 0 &&
      overusedProps.length === 0 &&
      repeatedShots.length === 0 &&
      repeatedStagings.length === 0,
    duplicateGroups,
    overusedProps,
    repeatedShots,
    repeatedStagings,
    messages,
  }
}

/** 一次文本调用给所有两格写出四项分镜；重复/道具过载时自动追加一次修复调用。 */
export async function buildPanelBriefs(input: BuildPanelBriefsInput): Promise<BuildPanelBriefsResult> {
  if (input.panels.length === 0) return { briefs: [], warnings: [] }
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成分镜提示词' })
  }

  const { chatJson } = await import('../openai/json.ts')
  const call = async (prompt: string, logLabel: string) =>
    chatJson(
      { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
      {
        model: ENDPOINTS.text.model,
        messages: [
          { role: 'system', content: '你只输出合法 JSON。不要改写文案，只输出分镜的四项字段。' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.4,
        stream: true,
        extra: { thinking: { type: 'disabled' } },
      },
      {
        baseMaxTokens: 5000,
        maxMaxTokens: 10000,
        retryPrompt: `上次输出无法解析。请只输出 JSON 数组：${JSON_SCHEMA_LINE}，不要代码块。`,
        signal: input.signal,
        logLabel,
        connectTimeoutMs: 60_000,
        idleTimeoutMs: 180_000,
        parse: (raw) => parsePanelBriefs(raw, input.panels),
      },
    )

  const first = await call(buildBriefPrompt(input), '分镜提示词')
  let briefs = first.data
  const warnings: string[] = []
  const issues = validatePanelBriefs(briefs)

  if (!issues.ok) {
    const problemIndexes = new Set<number>()
    for (const group of issues.duplicateGroups) for (const index of group.images) problemIndexes.add(index)
    for (const item of issues.overusedProps) for (const index of item.images) problemIndexes.add(index)
    for (const item of issues.repeatedShots) {
      problemIndexes.add(item.first.index)
      problemIndexes.add(item.second.index)
    }
    for (const item of issues.repeatedStagings) {
      for (const panel of item.panels) problemIndexes.add(panel.index)
    }
    const problemPanels = input.panels.filter((panel) => problemIndexes.has(panel.index))
    if (problemPanels.length > 0) {
      try {
        const repair = await call(buildRepairPrompt(briefs, problemPanels, issues), '分镜修复')
        const repaired = parsePanelBriefs(repair.data ? JSON.stringify(repair.data) : '', problemPanels)
        const byIndex = new Map(repaired.map((item) => [item.index, item]))
        briefs = briefs.map((item) => {
          const replacement = byIndex.get(item.index)
          return replacement && problemIndexes.has(item.index) ? replacement : item
        })
        const after = validatePanelBriefs(briefs)
        if (!after.ok) warnings.push(`分镜仍需人工检查：${after.messages.join('；')}`)
      } catch (error) {
        if (input.signal?.aborted) throw error
        warnings.push(`分镜自动修复失败：${messageOf(error)}`)
      }
    }
  }

  if (isLimbLimitedCharacter(input.character)) {
    briefs = briefs.map((item) => ({
      index: item.index,
      top: adaptBriefForLimb(item.top),
      bottom: adaptBriefForLimb(item.bottom),
    }))
  }

  return { briefs, warnings }
}

function adaptBriefForLimb(brief: PanelBrief): PanelBrief {
  return {
    ...brief,
    description: adaptLimbLimitedText(brief.description),
    action: adaptLimbLimitedText(brief.action),
    gesture: adaptLimbLimitedText(brief.gesture),
    staging: brief.staging ? adaptLimbLimitedText(brief.staging) : brief.staging,
  }
}

const LIMB_LIMITED_PATTERN = /无指|无手指|没有手指|鳍状|鳍手|蹄/

const FINGER_GESTURE_PATTERN =
  /托着?下巴|托下巴|托腮|握[^，。；、\s]{0,4}笔|握住|握着|握拳|按住|按着|按纸角|捂脸|捂嘴|合十|比数字|比耶|竖起?大拇指|手指|指尖|食指|拇指|掌心|手掌|双手|单手|一手|另一手|摊手/

export interface FingerGestureConflict {
  index: number
  panel: 'top' | 'bottom'
  words: string[]
}

/** 角色设定是否注明没有手指 / 鳍状手 / 蹄，手势需要按肢体结构调整。 */
export function isLimbLimitedCharacter(characterPrompt: string): boolean {
  return LIMB_LIMITED_PATTERN.test(characterPrompt)
}

export function findFingerGestureWords(text: string): string[] {
  const pattern = new RegExp(FINGER_GESTURE_PATTERN.source, 'g')
  return [...new Set(text.match(pattern) ?? [])]
}

/** 找出分镜中依赖人类手指的手势，用于提示按当前形象重新生成分镜。 */
export function findFingerGestureConflicts(briefs: PanelBriefItem[]): FingerGestureConflict[] {
  const conflicts: FingerGestureConflict[] = []
  for (const item of briefs) {
    for (const panel of ['top', 'bottom'] as const) {
      const brief = item[panel]
      const words = findFingerGestureWords(
        `${brief.description} ${brief.action} ${brief.gesture} ${brief.staging ?? ''}`,
      )
      if (words.length > 0) conflicts.push({ index: item.index, panel, words })
    }
  }
  return conflicts
}

/** 把依赖人类手指的动作/手势文本替换为无指角色可做的前肢动作。 */
export function adaptLimbLimitedText(text: string): string {
  return text
    .replace(/摊手[，,]?\s*掌心朝上/g, '双前肢向前摊开')
    .replace(/另一只手/g, '另一侧前肢')
    .replace(/一只手/g, '一侧前肢')
    .replace(/双手/g, '双前肢')
    .replace(/掌心朝上/g, '前肢向前摊开')
    .replace(/掌心|手掌/g, '前肢')
    .replace(/摊手/g, '双前肢向前摊开')
    .replace(/握拳/g, '前肢抵住')
    .replace(/前肢握(住|着)/g, '前肢贴住')
    .replace(/前肢按(住|着)/g, '前肢压住')
    .replace(/前肢抓(住)/g, '前肢扣住')
    .replace(/前肢捂(住)/g, '前肢遮住')
    .replace(/握住|握着/g, '前肢贴住')
    .replace(/按住|按着/g, '前肢压住')
    .replace(/抓住/g, '前肢扣住')
    .replace(/捂住/g, '前肢遮住')
    .replace(/伸手/g, '伸出前肢')
    .replace(/托着?下巴|托下巴|托腮/g, '前肢贴在脸侧')
    .replace(/手指|指尖|食指|拇指/g, '前肢')
}
