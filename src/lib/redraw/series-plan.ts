/** 整组双格内容的系列视觉规划：只定整组一致性与每卡上下格节拍，具体场景/光影/景别由分镜层决定。 */

import { resolveCompanionPermission } from '../characters/prompt.ts'
import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError, messageOf } from '../errors.ts'
import type { LinkSource } from '../link/types.ts'
import { extractJson } from '../openai/extract-json.ts'

export interface RedrawSeriesCardPlan {
  index: number
  /** 上格节拍：建立/铺垫/提问 + 一句说明 */
  beatTop: string
  /** 下格节拍：转折/揭晓/收束 + 一句说明 */
  beatBottom: string
  /** 上下格对比轴：近-远 / 暗-明 / 静-动 / 冷-暖 */
  contrastAxis: string
  /** 本卡 2–3 个道具母题与互动方向 */
  propMotif: string
  /** 配角身份/职责/动作/互动；无配角写“无额外配角” */
  companion: string
  /** 旧草稿兼容字段，仅用于迁移与展示，不作为新规划来源 */
  scene?: string
  landmark?: string
  foreground?: string
  lighting?: string
  palette?: string
  shot?: string
  emotionBeat?: string
  storyAction?: string
  characterChange?: string
  stagingHint?: string
}

export interface RedrawSeriesPlan {
  visualConcept: string
  palette: string
  recurringMotifs: string[]
  cards: RedrawSeriesCardPlan[]
  model: string
  warnings: string[]
  generatedAt: string
}

export interface SeriesPlanCopyInput {
  index: number
  top: string
  bottom: string
}

export interface BuildSeriesPlanInput {
  panels: SeriesPlanCopyInput[]
  source: LinkSource | null
  character: string
  style: string
  /** 角色卡是否允许出现配角；缺省时从 character 文本推断 */
  companionAllowed?: boolean
  signal?: AbortSignal
}

export interface BuildSeriesPlanResult {
  plan: RedrawSeriesPlan
  warnings: string[]
}

type NonEmptyStrings = readonly [string, ...string[]]

const FALLBACK_BEAT_TOPS: NonEmptyStrings = [
  '建立：交代场景与角色处境，角色侧身靠近桌面，视线落在核心物件上',
  '铺垫：角色停在门前犹豫，前肢扶住门框，身体微微前倾',
  '提问：角色发现桌上的异常物件，眉头轻抬，伸手靠近',
  '铺垫：角色抱着物件走在窗边，视线望向画面外侧',
  '建立：角色坐在矮几旁整理道具，桌面留出一块空位',
  '铺垫：角色踮脚探向架子，另一只前肢扶住柜沿',
]

const FALLBACK_BEAT_BOTTOMS: NonEmptyStrings = [
  '转折：角色做出意外选择，转身把物件递向画外，身体重心前移',
  '揭晓：角色举起关键物件，视线与情绪转向观看者',
  '收束：角色停下手上的动作，视线落在远处，情绪沉下来',
  '揭晓：角色把选好的物件放进托盘，抬头露出确认的表情',
  '转折：角色从矮柜取出另一件道具，身体蹲下再探出',
  '收束：角色合上手中的册子，肩膀放松，视线移向窗外',
]

const FALLBACK_CONTRAST_AXES: NonEmptyStrings = ['近-远', '暗-明', '静-动', '冷-暖']

const FALLBACK_PALETTES: NonEmptyStrings = [
  '暖赭与米白，点缀砖红',
  '灰蓝与烛黄，暗部偏暖棕',
  '鼠尾草绿与旧金，辅以赭石',
  '薰衣草紫与暖灰，局部奶油白',
  '砖红与暖棕，背景偏灰蓝',
  '芥末黄与赭石，局部鼠尾草绿',
]

const FALLBACK_PROP_MOTIFS: NonEmptyStrings = [
  '核心物件与容器：角色前肢扶住或托起，容器放在手边桌面',
  '主题器物与辅助小物：角色指向其中一个，另一个半遮挡在旁',
  '两件成组道具：角色一手扶住、一手整理，形成前后错落',
  '容器与内容物：角色打开或倾倒，内容物散落在桌面焦点',
  '可拿取道具与承载物：角色把道具放进托盘或册子旁',
  '工具与材料：角色握持工具触碰材料，另一件放在脚边',
]

const FALLBACK_COMPANIONS: NonEmptyStrings = [
  '小水滴精灵（帮手）：从托盘旁探身，用小手扶住主角手里的道具，看向道具',
  '小星星跟班（观察）：趴在桌角抬头看主角，跟着主角的视线移动',
  '小纸团精灵（试吃）：坐在纸页旁捧着食物小口品尝，抬头对主角眨眼',
  '小面团精灵（捣蛋）：从道具后面探出头，伸出小手想要碰主角手里的东西',
  '小海星（帮手）：贴在主角脚边，举着一片纸页递向主角',
  '小水滴精灵（引导）：飘在前景上方，指向画面中的关键物件',
]

const NO_COMPANION = '无额外配角'

function chars(text: string): string[] {
  return Array.from(text)
}

function clip(value: unknown, maxChars: number): string {
  if (typeof value !== 'string') return ''
  const normalized = value.replace(/\s+/g, ' ').trim()
  return chars(normalized).slice(0, maxChars).join('').trim()
}

function textOfCopy(panel: SeriesPlanCopyInput): string {
  return [panel.top, panel.bottom].filter(Boolean).join('：')
}

function pick(list: NonEmptyStrings, position: number): string {
  return list[position % list.length] ?? list[0]
}

export function isNoCompanionText(value: string): boolean {
  const text = value.replace(/\s+/g, '').replace(/[。.！!]+$/u, '')
  if (!text) return true
  if (/^none$/i.test(text) || /^nocompanion$/i.test(text)) return true
  return /^(?:无|没有)(?:额外|第二|其他)?(?:配角|角色|跟班|人物|第二角色)?(?:[（(].*)?$/.test(text)
}

/** 旧版规划卡片（仍带每格 scene/shot/lighting 等字段）用于 UI 提示重新规划。 */
export function isLegacySeriesCard(card: RedrawSeriesCardPlan): boolean {
  return Boolean(
    card.scene ||
      card.landmark ||
      card.foreground ||
      card.lighting ||
      card.shot ||
      card.emotionBeat ||
      card.storyAction ||
      card.characterChange,
  )
}

export function isLegacySeriesPlan(plan: RedrawSeriesPlan | null | undefined): boolean {
  return Boolean(plan?.cards.some(isLegacySeriesCard))
}

function hasCompanionAt(position: number, allowed: boolean): boolean {
  return allowed && position % 3 !== 2
}

function fallbackCardPlan(panel: SeriesPlanCopyInput, position: number, companionAllowed = true): RedrawSeriesCardPlan {
  const theme = clip(textOfCopy(panel), 24) || `第 ${position + 1} 组文案`
  return {
    index: panel.index,
    beatTop: pick(FALLBACK_BEAT_TOPS, position),
    beatBottom: pick(FALLBACK_BEAT_BOTTOMS, position),
    contrastAxis: pick(FALLBACK_CONTRAST_AXES, position),
    propMotif: `围绕「${theme}」的${pick(FALLBACK_PROP_MOTIFS, position)}`,
    companion: hasCompanionAt(position, companionAllowed) ? pick(FALLBACK_COMPANIONS, position) : NO_COMPANION,
  }
}

export function fallbackSeriesPlan(
  panels: SeriesPlanCopyInput[],
  options: { companionAllowed?: boolean } = {},
): RedrawSeriesPlan {
  const companionAllowed = options.companionAllowed !== false
  const cards: RedrawSeriesCardPlan[] = panels.map((panel, position) =>
    fallbackCardPlan(panel, position, companionAllowed),
  )
  return {
    visualConcept: '围绕整组文案建立有前后景层次和光影变化的中等高密度插画，避免每格只剩角色和空白纸面',
    palette: pick(FALLBACK_PALETTES, 0),
    recurringMotifs: ['主题道具', '材质纹理', '环境光影'],
    cards,
    model: '本地兜底规划',
    warnings: [],
    generatedAt: new Date().toISOString(),
  }
}

function applyCompanionCadence(cards: RedrawSeriesCardPlan[], companionAllowed: boolean): RedrawSeriesCardPlan[] {
  if (!companionAllowed) return cards.map((card) => ({ ...card, companion: NO_COMPANION }))
  if (cards.length <= 1) return cards
  const target = Math.min(cards.length - 1, Math.max(1, Math.round(cards.length * 0.65)))
  const next = cards.map((card) => ({ ...card }))
  let count = next.filter((card) => !isNoCompanionText(card.companion)).length
  if (count === 0) {
    for (let position = 0; position < next.length && count < target; position += 1) {
      const card = next[position]
      if (!card || !hasCompanionAt(position, true)) continue
      card.companion = pick(FALLBACK_COMPANIONS, position)
      count += 1
    }
    return next
  }
  if (count > target) {
    for (let position = next.length - 1; position >= 0 && count > target; position -= 1) {
      const card = next[position]
      if (!card || isNoCompanionText(card.companion)) continue
      card.companion = NO_COMPANION
      count -= 1
    }
  }
  return next
}

function legacyFieldsOf(item: Record<string, unknown>): Partial<RedrawSeriesCardPlan> {
  const fields: Partial<RedrawSeriesCardPlan> = {}
  const scene = clip(item.scene, 120)
  const landmark = clip(item.landmark, 80)
  const foreground = clip(item.foreground, 80)
  const lighting = clip(item.lighting, 100)
  const palette = clip(item.palette, 80)
  const shot = clip(item.shot, 60)
  const emotionBeat = clip(item.emotionBeat, 90)
  const storyAction = clip(item.storyAction, 100)
  const characterChange = clip(item.characterChange, 100)
  const stagingHint = clip(item.stagingHint, 100)
  if (scene) fields.scene = scene
  if (landmark) fields.landmark = landmark
  if (foreground) fields.foreground = foreground
  if (lighting) fields.lighting = lighting
  if (palette) fields.palette = palette
  if (shot) fields.shot = shot
  if (emotionBeat) fields.emotionBeat = emotionBeat
  if (storyAction) fields.storyAction = storyAction
  if (characterChange) fields.characterChange = characterChange
  if (stagingHint) fields.stagingHint = stagingHint
  return fields
}

export function normalizeSeriesPlan(
  raw: unknown,
  panels: SeriesPlanCopyInput[],
  options: { companionAllowed?: boolean } = {},
): RedrawSeriesPlan {
  const companionAllowed = options.companionAllowed !== false
  const fallback = fallbackSeriesPlan(panels, { companionAllowed })
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback
  const record = raw as Record<string, unknown>
  const rawCards = Array.isArray(record.cards) ? record.cards : []
  const byIndex = new Map<number, RedrawSeriesCardPlan>()
  for (const entry of rawCards) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const item = entry as Record<string, unknown>
    const rawIndex = typeof item.index === 'number' ? item.index : Number(item.index)
    if (!Number.isInteger(rawIndex)) continue
    const legacy = legacyFieldsOf(item)
    byIndex.set(rawIndex, {
      index: rawIndex,
      // 旧版没有 beat 字段时，用旧情绪/叙事动作派生展示用节拍，保留旧字段只读展示
      beatTop: clip(item.beatTop, 90) || clip(item.emotionBeat, 90) || clip(item.storyAction, 90),
      beatBottom: clip(item.beatBottom, 90) || clip(item.storyAction, 90) || clip(item.emotionBeat, 90),
      contrastAxis: clip(item.contrastAxis, 20),
      propMotif: clip(item.propMotif, 100),
      companion: clip(item.companion, 120),
      ...legacy,
    })
  }
  const cards = panels.map((panel, position) => {
    const planned = byIndex.get(panel.index)
    const fallbackCard = fallback.cards[position] ?? fallbackCardPlan(panel, position, companionAllowed)
    return {
      index: panel.index,
      beatTop: planned?.beatTop || fallbackCard.beatTop,
      beatBottom: planned?.beatBottom || fallbackCard.beatBottom,
      contrastAxis: planned?.contrastAxis || fallbackCard.contrastAxis,
      propMotif: planned?.propMotif || fallbackCard.propMotif,
      companion: planned?.companion || fallbackCard.companion,
      ...(planned?.scene ? { scene: planned.scene } : {}),
      ...(planned?.landmark ? { landmark: planned.landmark } : {}),
      ...(planned?.foreground ? { foreground: planned.foreground } : {}),
      ...(planned?.lighting ? { lighting: planned.lighting } : {}),
      ...(planned?.palette ? { palette: planned.palette } : {}),
      ...(planned?.shot ? { shot: planned.shot } : {}),
      ...(planned?.emotionBeat ? { emotionBeat: planned.emotionBeat } : {}),
      ...(planned?.storyAction ? { storyAction: planned.storyAction } : {}),
      ...(planned?.characterChange ? { characterChange: planned.characterChange } : {}),
      ...(planned?.stagingHint ? { stagingHint: planned.stagingHint } : {}),
    }
  })
  const cadenceCards = applyCompanionCadence(cards, companionAllowed)
  const motifs = Array.isArray(record.recurringMotifs)
    ? record.recurringMotifs
        .map((item) => clip(item, 24))
        .filter(Boolean)
        .slice(0, 5)
    : []
  return {
    visualConcept: clip(record.visualConcept, 200) || fallback.visualConcept,
    palette: clip(record.palette, 140) || fallback.palette,
    recurringMotifs: motifs.length > 0 ? motifs : fallback.recurringMotifs,
    cards: cadenceCards,
    model: clip(record.model, 80) || '模型规划',
    warnings: Array.isArray(record.warnings)
      ? record.warnings.filter((item): item is string => typeof item === 'string').slice(0, 8)
      : [],
    generatedAt:
      typeof record.generatedAt === 'string' && record.generatedAt ? record.generatedAt : new Date().toISOString(),
  }
}

export function parseSeriesPlanJson(
  raw: string,
  panels: SeriesPlanCopyInput[],
  options: { companionAllowed?: boolean } = {},
): RedrawSeriesPlan {
  const data = extractJson(raw, '系列视觉规划')
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError({ kind: 'validation', message: '系列视觉规划不是 JSON 对象' })
  }
  const record = data as Record<string, unknown>
  if (!Array.isArray(record.cards)) {
    throw new AppError({ kind: 'validation', message: '系列视觉规划缺少 cards' })
  }
  return normalizeSeriesPlan(record, panels, options)
}

function buildSeriesPlanPrompt(input: BuildSeriesPlanInput, companionAllowed: boolean): string {
  const panelsText = input.panels
    .map((panel) => `#${panel.index} 上格：${panel.top}\n   下格：${panel.bottom}`)
    .join('\n')
  const sourceTitle = input.source?.title?.trim() ?? ''
  const sourceCaption = input.source?.caption?.trim() ?? ''
  const metadata = [
    sourceTitle ? `标题：${sourceTitle}` : '',
    sourceCaption ? `正文：${chars(sourceCaption).slice(0, 1500).join('')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const companionCount = companionAllowed
    ? input.panels.length <= 1
      ? 1
      : Math.min(input.panels.length - 1, Math.max(1, Math.round(input.panels.length * 0.65)))
    : 0
  const companionRule = companionAllowed
    ? input.panels.length <= 1
      ? '- 配角权限为允许：本组只有 1 张卡，可按文案需要安排 1 个配角或写“无额外配角”；有配角时写清身份、职责、动作和互动。'
      : `- 配角权限为允许：整组约 60–70% 的卡片安排配角（本组目标 ${companionCount}/${input.panels.length} 张），至少保留 1 张无配角卡形成节奏；同一配角连续不超过 3 格。每张有配角的卡必须写清：配角身份、职责（引导/帮手/试吃/捣蛋/观察等）、动作、与主角或道具的互动；配角体型约为主角 1/3，不抢主体、不遮挡角色标志物。无配角的卡必须写“无额外配角”。`
    : '- 配角权限为禁止：每一张卡的 companion 必须写“无额外配角”，不得安排任何第二角色、小动物或小精灵。'
  return `你是系列插画的美术指导。请为下面 ${input.panels.length} 组上下双格文案生成整组视觉节奏规划。

分工边界（必须遵守）：
- 本规划只负责整组一致性（视觉概念、色调、主题元素）与每张卡上下两格的节拍关系。
- 不要写具体场景、景别、光影、前景遮挡、情绪细节和人物变化，这些由后续分镜层逐格独立设计。
- 上下两格是一组小叙事：上格建立/铺垫/提问，下格转折/揭晓/收束；同一张卡的上下格要形成可见反差。

要求：
- 为每个 index 输出一张卡的规划，必须覆盖全部 index，按顺序不重不漏。
- palette 写出主色、辅色、点缀色三项；整组色调要贴合文案气质。
- recurringMotifs 列出 3–5 个可复现的主题元素，必须来自文案意象，不要通用古董填料。
- beatTop / beatBottom 各写一句节拍说明（节拍类型 + 可见动作或情绪转折），禁止只写“开心”“温馨”等抽象词。
- contrastAxis 从「近-远 / 暗-明 / 静-动 / 冷-暖」中选一个，相邻卡不能相同。
- propMotif 列出本卡 2–3 个命名道具母题和互动方向；从文案意象提炼，禁止沙漏、旧书、卷轴、天平、钟表、齿轮、羽毛笔、墨水瓶等通用古董填料堆砌；同一个道具全篇最多出现在 3 张卡。
${companionRule}
- 风格沿用给定风格，不要写任何画面文字。

角色设定：
${input.character.slice(0, 1400) || '参考角色参考图'}

风格：
${input.style.slice(0, 1200) || '默认复古图鉴风格'}

${metadata ? `链接信息：\n${metadata}\n` : ''}
文案：
${panelsText}

只输出 JSON，不要 Markdown 代码块、不要解释：
{"visualConcept":"整组视觉概念","palette":"主色/辅色/点缀色","recurringMotifs":["可复现主题元素"],"cards":[{"index":0,"beatTop":"上格节拍：建立/铺垫/提问 + 一句说明","beatBottom":"下格节拍：转折/揭晓/收束 + 一句说明","contrastAxis":"近-远/暗-明/静-动/冷-暖","propMotif":"2-3个命名道具与互动方向","companion":"配角身份/职责/动作/互动，或“无额外配角”"}]}`
}

export async function buildSeriesPlan(input: BuildSeriesPlanInput): Promise<BuildSeriesPlanResult> {
  const companionAllowed = input.companionAllowed ?? resolveCompanionPermission(input.character)
  const fallback = fallbackSeriesPlan(input.panels, { companionAllowed })
  if (input.panels.length === 0) return { plan: fallback, warnings: [] }
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    return {
      plan: fallback,
      warnings: ['未配置文本模型：系列视觉规划使用本地降级模板'],
    }
  }
  try {
    const { chatJson } = await import('../openai/json.ts')
    const result = await chatJson(
      { baseUrl: ENDPOINTS.text.baseUrl, apiKey: ENDPOINTS.text.apiKey },
      {
        model: ENDPOINTS.text.model,
        messages: [
          {
            role: 'system',
            content: '你只输出合法 JSON。作为系列插画美术指导，严格按文案和角色设定规划，不编造事实。',
          },
          { role: 'user', content: buildSeriesPlanPrompt(input, companionAllowed) },
        ],
        temperature: 0.5,
        stream: true,
        extra: { thinking: { type: 'disabled' } },
      },
      {
        baseMaxTokens: 3000,
        maxMaxTokens: 6000,
        retryPrompt:
          '上次输出无法解析。请只输出 JSON：{"visualConcept":"...","palette":"...","recurringMotifs":["..."],"cards":[{"index":0,"beatTop":"...","beatBottom":"...","contrastAxis":"近-远","propMotif":"...","companion":"..."}]}，不要代码块、不要解释。',
        signal: input.signal,
        logLabel: '系列视觉规划',
        connectTimeoutMs: 60_000,
        idleTimeoutMs: 180_000,
        parse: (raw) => parseSeriesPlanJson(raw, input.panels, { companionAllowed }),
      },
    )
    const plan = {
      ...result.data,
      model: ENDPOINTS.text.model || '模型规划',
      warnings: [],
      generatedAt: new Date().toISOString(),
    }
    return { plan, warnings: [] }
  } catch (error) {
    if (input.signal?.aborted) throw error
    return {
      plan: fallback,
      warnings: [`系列视觉规划失败，已用本地降级规划：${messageOf(error)}`],
    }
  }
}

export function seriesPlanSummary(plan: RedrawSeriesPlan | null | undefined): string {
  if (!plan) return ''
  const lines = [
    `整组视觉概念：${plan.visualConcept}`,
    `整组色调：${plan.palette}`,
    plan.recurringMotifs.length > 0 ? `可复现主题元素：${plan.recurringMotifs.join('、')}` : '',
  ].filter(Boolean)
  return lines.join('\n')
}

function legacyCardLines(card: RedrawSeriesCardPlan, prefix = ''): string[] {
  const lines: string[] = []
  if (card.scene) lines.push(`${prefix}旧版场景：${card.scene}`)
  if (card.landmark) lines.push(`${prefix}旧版地标：${card.landmark}`)
  if (card.foreground) lines.push(`${prefix}旧版前景：${card.foreground}`)
  if (card.lighting) lines.push(`${prefix}旧版光影：${card.lighting}`)
  if (card.palette) lines.push(`${prefix}旧版色调：${card.palette}`)
  if (card.shot) lines.push(`${prefix}旧版景别：${card.shot}`)
  if (card.emotionBeat) lines.push(`${prefix}旧版情绪节拍：${card.emotionBeat}`)
  if (card.storyAction) lines.push(`${prefix}旧版叙事动作：${card.storyAction}`)
  if (card.characterChange) lines.push(`${prefix}旧版人物变化：${card.characterChange}`)
  if (card.stagingHint) lines.push(`${prefix}旧版补充造型：${card.stagingHint}`)
  return lines
}

function formatSeriesCard(card: RedrawSeriesCardPlan): string {
  const lines = [
    `#${card.index + 1} 上格节拍：${card.beatTop}`,
    `下格节拍：${card.beatBottom}`,
    `对比轴：${card.contrastAxis}`,
    `道具母题：${card.propMotif}`,
    `配角安排：${card.companion}`,
    ...legacyCardLines(card),
  ]
  return lines.filter(Boolean).join('；')
}

export function formatSeriesPlanForCard(plan: RedrawSeriesPlan | null | undefined, index: number): string {
  if (!plan) return ''
  const card = plan.cards.find((item) => item.index === index)
  if (!card) return seriesPlanSummary(plan)
  return [
    seriesPlanSummary(plan),
    `本张上格节拍：${card.beatTop}`,
    `本张下格节拍：${card.beatBottom}`,
    `本张对比轴：${card.contrastAxis}`,
    `本张道具母题：${card.propMotif}`,
    `本张配角安排：${card.companion}`,
    ...legacyCardLines(card, '本张'),
  ]
    .filter(Boolean)
    .join('\n')
}

export function formatNeighborCards(plan: RedrawSeriesPlan | null | undefined, index: number): string {
  if (!plan) return ''
  return plan.cards
    .filter((card) => Math.abs(card.index - index) === 1)
    .map(
      (card) =>
        `相邻#${card.index + 1} 上格节拍：${card.beatTop}；下格节拍：${card.beatBottom}；对比轴：${card.contrastAxis}；道具母题：${card.propMotif}；配角：${card.companion}`,
    )
    .join('\n')
}

export function formatSeriesPlanForPrompt(plan?: RedrawSeriesPlan | null, cardIndexes?: number[]): string {
  if (!plan) {
    return '未提供系列视觉规划：请按整组文案自行设计每格独立的场景、光影、景别和道具，并让相邻卡与同卡上下格形成反差，不要复读同一套模板。'
  }
  const wanted = cardIndexes ? new Set(cardIndexes) : null
  const lines = [seriesPlanSummary(plan)]
  for (const card of plan.cards) {
    if (wanted && !wanted.has(card.index)) continue
    lines.push(formatSeriesCard(card))
  }
  return lines.filter(Boolean).join('\n')
}
