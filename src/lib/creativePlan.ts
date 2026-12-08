/** 文章到漫画创作方案：只负责类型、LLM 生成和适配，不负责图片生成。 */

import { buildCharacterPrompt } from './characters/prompt.ts'
import type { CharacterCard } from './characters/types.ts'
import {
  type ComicCastMember,
  type ComicDraft,
  createComicId,
  createDefaultComicDraft,
  DEFAULT_CHARACTER_STYLE,
  MAX_PAGES,
  MAX_SCRIPT_SOURCE,
  pagesFromStoryboard,
} from './comic.ts'
import { castFromCharacterCard } from './creativePlanCharacter.ts'
import { AppError } from './errors.ts'
import type { ContentPage, ParsedNoteContent } from './noteContent.ts'
import { chatText, type OpenAIEndpoint } from './openai/index.ts'
import { chatJson } from './openai/json.ts'

export interface CreativePlanContext {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
}

export interface CreativePlanConcept {
  title: string
  theme: string
  emotion: string
  audience: string
  hook: string
  ending: string
}

export interface CreativePlanVisual {
  characterName: string
  characterDescription: string
  style: string
  palette: string
  props: string[]
  atmosphere: string
  negativePrompt: string
}

export interface CreativePlanPanel {
  sourceText: string
  scene: string
  action: string
  expression: string
  cast: string
  shot: string
  composition: string
  /** 对应内容包里的文案片段；用于局部改文案和标记画面 stale。 */
  segmentId?: string
}

export interface CreativePlanPage {
  id: string
  title: string
  goal: string
  panels: [CreativePlanPanel, CreativePlanPanel]
}

export interface CreativePlan {
  source: string
  concept: CreativePlanConcept
  visual: CreativePlanVisual
  pages: CreativePlanPage[]
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError({ kind: 'validation', message: `模型返回的 ${label} 不是对象` })
  }
  return value as Record<string, unknown>
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new AppError({ kind: 'validation', message: `模型返回的 ${label} 不是数组` })
  return value
}

function asString(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError({ kind: 'validation', message: `模型返回缺少 ${label}` })
  }
  return value.trim().slice(0, maxLength)
}

function asOptionalString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

/** 模型有时把 cast 返回成数组，统一压成顿号分隔的文本。 */
function asCastText(value: unknown, maxLength: number): string {
  if (typeof value === 'string') return value.trim().slice(0, maxLength)
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .join('、')
      .slice(0, maxLength)
  }
  return ''
}

function asStringArray(value: unknown, label: string, maxItems: number): string[] {
  return asArray(value, label)
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, maxItems)
}

function extractJson(raw: string): unknown {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const candidates = [text]
  const objectStart = text.indexOf('{')
  const objectEnd = text.lastIndexOf('}')
  if (objectStart >= 0 && objectEnd > objectStart) candidates.push(text.slice(objectStart, objectEnd + 1))
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown
    } catch {
      // 尝试下一个候选片段。
    }
  }
  throw new AppError({ kind: 'validation', message: '模型没有返回可解析的创作方案 JSON', detail: raw.slice(0, 800) })
}

function sourceBlock(source: string): string {
  const text = source.trim()
  if (!text) throw new AppError({ kind: 'validation', message: '请先粘贴文章正文' })
  if (text.length > MAX_SCRIPT_SOURCE) {
    throw new AppError({ kind: 'validation', message: `文章超过 ${MAX_SCRIPT_SOURCE} 字，请先精简` })
  }
  return `文章原文（必须保留其中的关键句，不要静默改写）：\n"""\n${text}\n"""`
}

function normalizeId(value: unknown, fallback: string, used: Set<string>): string {
  const base = typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : fallback
  let id = base
  let suffix = 2
  while (used.has(id)) id = `${base}-${suffix++}`
  used.add(id)
  return id
}

function parsePlan(raw: unknown, source: string): CreativePlan {
  const root = asRecord(raw, 'creativePlan')
  const concept = asRecord(root.concept, 'concept')
  const visual = asRecord(root.visual, 'visual')
  const rawPages = asArray(root.pages, 'pages').slice(0, MAX_PAGES)
  if (rawPages.length === 0) throw new AppError({ kind: 'validation', message: '模型没有返回任何页面' })

  const used = new Set<string>()
  const pages = rawPages.map((value, pageIndex) => {
    const page = asRecord(value, `pages[${pageIndex}]`)
    const rawPanels = asArray(page.panels, `pages[${pageIndex}].panels`)
    if (rawPanels.length < 2) throw new AppError({ kind: 'validation', message: `第 ${pageIndex + 1} 页少于两格` })
    const panels = rawPanels.slice(0, 2).map((panelValue, panelIndex) => {
      const panel = asRecord(panelValue, `pages[${pageIndex}].panels[${panelIndex}]`)
      return {
        sourceText: asString(panel.sourceText, `第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格原句`, 500),
        scene: asString(panel.scene, `第 ${pageIndex + 1} 页第 ${panelIndex + 1} 格画面`, 800),
        cast: asCastText(panel.cast, 200),
        shot: asOptionalString(panel.shot, 100),
        composition: asOptionalString(panel.composition, 240),
      }
    })
    return {
      id: normalizeId(page.id, `page-${pageIndex + 1}`, used),
      title: asString(page.title, `第 ${pageIndex + 1} 页标题`, 120),
      goal: asString(page.goal, `第 ${pageIndex + 1} 页目标`, 240),
      panels: panels as [CreativePlanPanel, CreativePlanPanel],
    }
  })

  return {
    source,
    concept: {
      title: asString(concept.title, '方案标题', 120),
      theme: asString(concept.theme, '主题', 200),
      emotion: asString(concept.emotion, '核心情绪', 120),
      audience: asString(concept.audience, '目标读者', 160),
      hook: asString(concept.hook, '封面钩子', 200),
      ending: asString(concept.ending, '结尾', 240),
    },
    visual: {
      characterName: asString(visual.characterName, '角色名', 80),
      characterDescription: asString(visual.characterDescription, '角色设定', 1000),
      style: asString(visual.style, '画风', 500),
      palette: asString(visual.palette, '色彩', 240),
      props: asStringArray(visual.props, '固定道具', 8),
      atmosphere: asString(visual.atmosphere, '场景基调', 300),
      negativePrompt: asString(visual.negativePrompt, '负向约束', 500),
    },
    pages,
  }
}

export async function generateCreativePlan(ctx: CreativePlanContext, source: string): Promise<CreativePlan> {
  const prompt = `你是内容导演和视觉漫画策划。请根据文章自主决定角色、画风、场景、道具和页面数量，把文章改造成可执行的竖版双格文字漫画方案。

只输出 JSON，不要 Markdown、解释或前后缀。不要套用固定角色或固定画风；视觉设定必须从文章气质中推导。

严格输出以下结构：
{
  "concept": {"title":"作品标题","theme":"主题","emotion":"核心情绪","audience":"目标读者","hook":"封面钩子","ending":"结尾"},
  "visual": {"characterName":"角色名","characterDescription":"外观、服装、年龄/物种、标志性特征","style":"画风","palette":"主色和光线","props":["贯穿道具"],"atmosphere":"场景基调","negativePrompt":"不要出现的内容"},
  "pages": [
    {"id":"p1","title":"页面主题","goal":"页面目标","panels":[
      {"sourceText":"原文中的完整句子或连续片段","scene":"可视化画面，不写文字、对白或水印","cast":"出场角色","shot":"景别和机位","composition":"构图和留白"},
      {"sourceText":"原文中的完整句子或连续片段","scene":"可视化画面，不写文字、对白或水印","cast":"出场角色","shot":"景别和机位","composition":"构图和留白"}
    ]}
  ]
}

要求：
- 文章原句必须逐字摘录，不能把原句改写成鸡汤；每个 sourceText 都必须来自文章。
- 页面数量根据文章长度和内容决定，1-12 页；每页固定两格只是当前画布规格，不能少于两格。
- 所有页面覆盖文章的主要信息，不要只挑开头。
- 角色和画风要具体到可以直接交给图片模型；同一方案内角色外观、服装、道具保持一致。
- scene 只写视觉，不生成任何文字；顶部预留给后期叠字。

${sourceBlock(source)}`

  if (!ctx.model.trim()) throw new AppError({ kind: 'validation', message: '请先配置文本模型' })
  const result = await chatText(
    ctx.endpoint,
    {
      model: ctx.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。所有原文句子必须逐字保留。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.7,
      maxTokens: 8000,
    },
    // 长方案输出走流式，连接超时放宽到 60 秒，避免预填充阶段被 30 秒打断。
    { signal: ctx.signal, logLabel: '创作方案', connectTimeoutMs: 60_000, idleTimeoutMs: 180_000 },
  )
  if (!result.content.trim()) throw new AppError({ kind: 'http', message: '文本模型没有返回创作方案' })
  try {
    return parsePlan(extractJson(result.content), source)
  } catch (error) {
    if (result.finishReason === 'length') {
      throw new AppError({ kind: 'validation', message: '创作方案输出被截断，请减少文章长度后重试' })
    }
    throw error
  }
}

export interface PanelSceneTarget {
  pageIndex: number
  panelIndex: number
  text: string
}

export interface PanelScene {
  scene: string
  action: string
  expression: string
  shot: string
  composition: string
  cast: string
}

export interface PanelScenesResult {
  visual: CreativePlanVisual
  panels: PanelScene[]
}

export interface GeneratePanelScenesInput {
  source: string
  targets: PanelSceneTarget[]
  character?: CharacterCard | null
  /** 解析出的角色候选没有 CharacterCard 结构，用这两个字段补角色设定。 */
  characterName?: string
  characterDescription?: string
  style?: string
  negativePrompt?: string
}

function parseVisual(raw: unknown, fallback: CreativePlanVisual): CreativePlanVisual {
  const record = asRecord(raw, 'visual')
  return {
    characterName: asOptionalString(record.characterName, 80) || fallback.characterName,
    characterDescription: asOptionalString(record.characterDescription, 1000) || fallback.characterDescription,
    style: asOptionalString(record.style, 500) || fallback.style,
    palette: asOptionalString(record.palette, 240) || fallback.palette,
    props: Array.isArray(record.props) ? asStringArray(record.props, 'props', 8) : fallback.props,
    atmosphere: asOptionalString(record.atmosphere, 300) || fallback.atmosphere,
    negativePrompt: asOptionalString(record.negativePrompt, 500) || fallback.negativePrompt,
  }
}

/** 文案已由本地切分；这里只让模型为每一格补画面，不改写原文。 */
export async function generatePanelScenes(
  ctx: CreativePlanContext,
  input: GeneratePanelScenesInput,
): Promise<PanelScenesResult> {
  if (!ctx.model.trim()) throw new AppError({ kind: 'validation', message: '请先配置文本模型' })
  if (input.targets.length === 0) throw new AppError({ kind: 'validation', message: '没有可生成的画格' })
  const sourceText = sourceBlock(input.source)

  const character = input.character
  const characterDescription = character ? buildCharacterPrompt(character) : input.characterDescription?.trim() || ''
  const characterName = character?.name.trim() || input.characterName?.trim() || ''
  const characterBlock = characterDescription
    ? `角色设定（所有格子必须使用这个角色，不要另造角色）：\n${characterName ? `${characterName}：` : ''}${characterDescription}`
    : '没有指定角色。请先根据文章气质设计一个贯穿全篇的角色，并在 visual 中返回。'
  const style = input.style?.trim() || character?.style.trim() || ''
  const targetLines = input.targets
    .map((target, index) => `${index + 1}. [P${target.pageIndex + 1}-${target.panelIndex + 1}] ${target.text}`)
    .join('\n')
  // 按格数给预算：2 格 3000，24 格 8000；固定 8000 会让推理模型想太久。
  const maxTokens = Math.min(8000, Math.max(3000, input.targets.length * 400))

  const prompt = `你是视觉漫画分镜师。文案已经由用户确定，绝对不要改写、摘要或替换任何原句。你只负责为每一格写画面描述。

${characterBlock}
${style ? `画风：${style}` : '画风：根据文章气质决定，并在 visual 中返回。'}
${input.negativePrompt?.trim() ? `负向约束：${input.negativePrompt.trim()}` : ''}

只输出 JSON：
{
  "visual": {
    "characterName": "角色名",
    "characterDescription": "外观、服装、年龄/物种、标志性特征",
    "style": "画风",
    "palette": "主色和光线",
    "props": ["贯穿道具"],
    "atmosphere": "场景基调",
    "negativePrompt": "不要出现的内容"
  },
  "panels": [
    {
      "scene": "环境与情境",
      "action": "身体动作：重心、手、道具怎么互动",
      "expression": "脸部表情：眼睛、眉毛、嘴",
      "shot": "景别和机位",
      "composition": "构图和留白",
      "cast": "出场角色"
    }
  ]
}

要求：
- panels 的顺序和数量必须与下面给定的格子完全一致，共 ${input.targets.length} 格；
- scene 只写环境与情境；动作写 action，表情写 expression，不要把三者混成一句；
- action 和 expression 必须能回应这一格的原文情绪，不要写“站着”“看着镜头”这类通用动作；
- 动作要有明确重心和手部参与，手不要缩在袖子里；用 3/4 侧或动作中段，避免对称站桩；
- scene/action/expression 不写文字、对白、气泡、水印；
- 每格顶部预留约 30% 空白，供后期叠字；
- 同一个角色在全篇保持脸型、配色、服装和标志物一致；
- 如果已给角色设定，visual.characterName 和 characterDescription 必须沿用，不要发明新角色。

待配画面的格子：
${targetLines}

${sourceText}`

  const fallbackVisual: CreativePlanVisual = {
    characterName: character?.name ?? input.characterName ?? '',
    characterDescription: character ? buildCharacterPrompt(character) : (input.characterDescription ?? ''),
    style,
    palette: '',
    props: [],
    atmosphere: '',
    negativePrompt: input.negativePrompt?.trim() || '',
  }

  const parse = (raw: string): PanelScenesResult => {
    const root = asRecord(extractJson(raw), 'panelScenes')
    const rawPanels = asArray(root.panels, 'panels')
    if (rawPanels.length !== input.targets.length) {
      throw new AppError({
        kind: 'validation',
        message: `模型返回 ${rawPanels.length} 格，应为 ${input.targets.length} 格，请重试`,
      })
    }

    const visual = root.visual ? parseVisual(root.visual, fallbackVisual) : fallbackVisual
    if (!visual.characterName.trim() || !visual.characterDescription.trim()) {
      throw new AppError({
        kind: 'validation',
        message: '模型没有返回角色设定，请重试或先选择一个角色',
      })
    }

    const panels = rawPanels.map((value, index) => {
      const panel = asRecord(value, `panels[${index}]`)
      return {
        scene: asString(panel.scene, `第 ${index + 1} 格画面`, 800),
        action: asOptionalString(panel.action, 300),
        expression: asOptionalString(panel.expression, 200),
        shot: asOptionalString(panel.shot, 100),
        composition: asOptionalString(panel.composition, 240),
        cast: asCastText(panel.cast, 200),
      }
    })

    return { visual, panels }
  }

  const result = await chatJson(
    ctx.endpoint,
    {
      model: ctx.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。不要改写用户提供的原句。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.6,
      // 必须走流式：非流式要等整段 JSON 生成完才返回响应头，
      // 22 格配 reasoning 模型经常超过 30 秒连接超时。
      stream: true,
    },
    {
      baseMaxTokens: maxTokens,
      maxMaxTokens: 8000,
      signal: ctx.signal,
      logLabel: '画面分镜',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse,
    },
  )
  return result.data
}

export interface BuildPlanFromContentOptions {
  content: ParsedNoteContent
  pages: ContentPage[]
  character?: CharacterCard | null
  castMember?: ComicCastMember | null
  styleOverride?: string
  negativePromptOverride?: string
}

/** 从内容包和选中的片段构建方案；画面描述留给 generatePanelScenes。 */
export function buildPlanFromContent(options: BuildPlanFromContentOptions): CreativePlan {
  const { content, pages, character, castMember } = options
  const candidate = content.characters[0]
  const name = castMember?.name || character?.name || candidate?.name || '主角'
  const description =
    castMember?.description ||
    (character ? buildCharacterPrompt(character) : candidate?.description) ||
    '主角，外貌、服装和标志物保持全篇一致。'
  const style =
    options.styleOverride?.trim() ||
    character?.style.trim() ||
    candidate?.style.trim() ||
    content.style.style.trim() ||
    DEFAULT_CHARACTER_STYLE
  const firstUnit = pages[0]?.units[0]?.text ?? ''
  const lastPage = pages[pages.length - 1]
  const lastUnit = lastPage?.units[lastPage.units.length - 1]?.text ?? ''

  return {
    source: content.segments
      .filter((segment) => segment.selected && segment.text.trim())
      .map((segment) => segment.text)
      .join('\n'),
    concept: {
      title: content.source.title || firstUnit || '未命名漫画',
      theme: content.source.title,
      emotion: '',
      audience: '',
      hook: firstUnit,
      ending: lastUnit,
    },
    visual: {
      characterName: name,
      characterDescription: description,
      style,
      palette: content.style.palette,
      props: content.style.props,
      atmosphere: content.style.atmosphere,
      negativePrompt: options.negativePromptOverride?.trim() || '',
    },
    pages: pages.map((page, pageIndex) => ({
      id: page.id,
      title: page.title || `第 ${pageIndex + 1} 页`,
      goal: page.title,
      panels: [0, 1].map((slot) => {
        const unit = page.units[slot]
        return {
          sourceText: unit?.text ?? '',
          scene: '',
          action: '',
          expression: '',
          cast: '',
          shot: '',
          composition: '',
          segmentId: unit?.segmentId ?? undefined,
        }
      }) as [CreativePlanPanel, CreativePlanPanel],
    })),
  }
}

/** 把画面生成结果按页/格写回方案。 */
export function applyPanelScenes(plan: CreativePlan, targets: PanelSceneTarget[], scenes: PanelScene[]): CreativePlan {
  const byKey = new Map(
    targets.map((target, index) => [`${target.pageIndex}:${target.panelIndex}`, scenes[index]] as const),
  )
  return {
    ...plan,
    pages: plan.pages.map((page, pageIndex) => ({
      ...page,
      panels: page.panels.map((panel, panelIndex) => {
        const scene = byKey.get(`${pageIndex}:${panelIndex}`)
        return scene
          ? {
              ...panel,
              scene: scene.scene,
              action: scene.action,
              expression: scene.expression,
              shot: scene.shot,
              composition: scene.composition,
              cast: scene.cast,
            }
          : panel
      }) as [CreativePlanPanel, CreativePlanPanel],
    })),
  }
}

export interface CreativePlanDraftOptions {
  character?: CharacterCard | null
  /** 解析出的角色候选：项目内参考图已经落库后直接传 cast。 */
  castMember?: ComicCastMember | null
  /** 高级设置里手填的画风，优先级高于角色卡画风。 */
  styleOverride?: string
  /** 高级设置里手填的负向词，优先级高于模型返回值。 */
  negativePromptOverride?: string
}

export function creativePlanToComicDraft(plan: CreativePlan, options: CreativePlanDraftOptions = {}): ComicDraft {
  const draft = createDefaultComicDraft()
  const character = options.character
  const castId = createComicId('cast')
  const castName = character?.name.trim() || plan.visual.characterName.trim() || '主角'
  const castDescription =
    (character ? buildCharacterPrompt(character) : plan.visual.characterDescription).trim() ||
    '主角，外貌、服装和标志物保持全篇一致。'
  const cast = options.castMember
    ? options.castMember
    : character
      ? castFromCharacterCard(character, castId)
      : { id: castId, cardId: null, name: castName, description: castDescription, referenceIds: [] }
  const style = [
    options.styleOverride?.trim() || character?.style.trim() || plan.visual.style,
    plan.visual.palette ? `色彩：${plan.visual.palette}` : '',
    plan.visual.atmosphere ? `场景：${plan.visual.atmosphere}` : '',
    plan.visual.props.length > 0 ? `道具：${plan.visual.props.join('、')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const storyboard = plan.pages.map((page) => ({
    pageId: page.id,
    panels: page.panels.map((panel) => ({
      headline: panel.sourceText,
      action: panel.action,
      expression: panel.expression,
      scene: [panel.scene, panel.cast ? `出场：${panel.cast}` : ''].filter(Boolean).join('；'),
      shot: panel.shot,
      composition: panel.composition,
      props: plan.visual.props.join('、'),
    })) as [
      ComicDraft['script']['storyboard'][number]['panels'][number],
      ComicDraft['script']['storyboard'][number]['panels'][number],
    ],
  }))
  const pages = pagesFromStoryboard(storyboard, [])
  return {
    ...draft,
    style,
    imageOptions: {
      ...draft.imageOptions,
      negativePrompt:
        options.negativePromptOverride?.trim() ||
        plan.visual.negativePrompt.trim() ||
        draft.imageOptions.negativePrompt,
    },
    cast: [cast],
    script: {
      storyboardReviewedHash: null,
      source: plan.source,
      brief: {
        claim: plan.concept.theme || plan.concept.title || '未命名主题',
        audience: plan.concept.audience || '读者',
        emotion: plan.concept.emotion || '共鸣',
        action: plan.concept.ending || '收藏',
        keywords: plan.visual.props,
      },
      beats: plan.pages.map((page, index) => ({
        id: `beat-${index + 1}`,
        purpose: index === 0 ? 'hook' : index === plan.pages.length - 1 ? 'cta' : 'example',
        summary: page.goal || page.title || `第 ${index + 1} 页`,
        emotion: plan.concept.emotion || '共鸣',
      })),
      pagePlan: plan.pages.map((page, index) => ({
        id: page.id,
        beatIds: [`beat-${index + 1}`],
        title: page.title || `第 ${index + 1} 页`,
        goal: page.goal || page.title || `第 ${index + 1} 页`,
      })),
      storyboard,
    },
    pages,
  }
}
