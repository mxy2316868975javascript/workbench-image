/** 漫画草稿的纯数据层：类型、默认值、清洗、标题解析、prompt 拼装。不依赖 React。 */

import { DEFAULT_GENERATION_OPTIONS, type GenerationOptions, sanitizeGenerationOptions } from './generation/types.ts'

export type ComicQuality = 'low' | 'medium' | 'high' | 'auto'
export type ComicCandidateCount = 1 | 2 | 4

/** 旧版单角色结构，只用于读取 v1 草稿和兼容旧 UI；新代码使用 ComicCastMember。 */
export interface ComicCharacter {
  description: string
  style: string
  referenceDataUrl: string | null
}

/** 项目角色组成员：描述是快照，referenceIds 指向 characterImages。 */
export interface ComicCastMember {
  id: string
  /** 关联角色卡；卡被删除后仍保留描述快照 */
  cardId: string | null
  name: string
  description: string
  referenceIds: string[]
}

export interface ComicPanelDraft {
  scene: string
  title: string
  /** 本格动作/身体语言；只进生图 prompt，不画进图 */
  action: string
  /** 本格表情；只进生图 prompt，不画进图 */
  expression: string
  /** 景别与机位 */
  shot: string
  /** 构图与留白 */
  composition: string
  /** 本格道具 */
  props: string
  /** 旧版参考图开关，新代码按 castIds + referenceIds 组装 */
  useReference: boolean
  /** 旧版内联图片；迁移完成后为空 */
  selectedImage: string | null
  /** 指向 comicImages 的已选图 */
  selectedImageId: string | null
  /** 完整提示词覆盖；为空时用模板 */
  promptOverride: string | null
  /** 本格出场角色；为空表示全部角色 */
  castIds: string[]
  /** 本格额外参考图，指向 comicImages */
  referenceIds: string[]
}

export interface ComicPageDraft {
  id: string
  panels: [ComicPanelDraft, ComicPanelDraft]
}

/** 批量生图的目标格；pageIndex 用于 UI 标签，slot 是 0/1。 */
export interface ComicPanelTarget {
  pageId: string
  pageIndex: number
  slot: 0 | 1
  panel: ComicPanelDraft
}

export type TitleFontFamily = 'zcool' | 'mashan' | 'kalam' | 'custom'

export interface TitleFontConfig {
  family: TitleFontFamily
  /** 上传时的文件名，仅用于展示 */
  customName: string | null
  /** 自定义字体的 CSS family，上传时生成，避免与系统字体重名 */
  customFamily: string | null
  /** 自定义字体文件 data URL；只存本机 */
  customDataUrl: string | null
}

export const TITLE_FONT_OPTIONS = [
  { value: 'mashan', label: '马善政毛笔楷书' },
  { value: 'kalam', label: 'Kalam（英文手写）' },
  { value: 'zcool', label: '站酷快乐体' },
  { value: 'custom', label: '自定义字体' },
] as const

export const DEFAULT_TITLE_FONT: TitleFontConfig = {
  family: 'mashan',
  customName: null,
  customFamily: null,
  customDataUrl: null,
}

/** canvas 用的 CSS family；自定义字体没上传时回退马善政。 */
export function titleFontFamily(font: TitleFontConfig): string {
  if (font.family === 'mashan') return 'Ma Shan Zheng'
  if (font.family === 'kalam') return 'Kalam'
  if (font.family === 'custom' && font.customFamily) return font.customFamily
  return 'ZCOOL KuaiLe'
}

/** 各语言的默认标题字体，用于切换语言时自动跟随。 */
export function defaultTitleFontFamily(language: ContentLanguage): TitleFontFamily {
  return language === 'en' ? 'kalam' : 'mashan'
}

export const BEAT_PURPOSES = [
  { value: 'hook', label: '钩子' },
  { value: 'reframe', label: '重构' },
  { value: 'example', label: '例子' },
  { value: 'method', label: '方法' },
  { value: 'boundary', label: '边界' },
  { value: 'cta', label: '收尾' },
] as const

export type BeatPurpose = (typeof BEAT_PURPOSES)[number]['value']

/** 项目级分发设置：决定生成内容带哪些人群、场景和搜索词。 */
export interface ComicDistribution {
  /** 账号定位，一句话 */
  persona: string
  /** 目标人群，一句话 */
  audience: string
  /** 目标搜索词，3-5 个 */
  searchTerms: string[]
  /** 结尾互动问题模板，可空 */
  interactionPrompt: string
}

export interface ContentBriefDistribution {
  /** 人群词，2-3 个 */
  audienceKeywords: string[]
  /** 场景词，2-3 个 */
  sceneKeywords: string[]
  /** 品类词，1-2 个 */
  categoryKeywords: string[]
  /** 争议点或反常识点 */
  tension: string
  /** 结尾提问 */
  interactionQuestion: string
}

export interface ContentBrief {
  claim: string
  audience: string
  emotion: string
  action: string
  keywords: string[]
  /** 旧简报没有分发字段，保持可选。 */
  distribution?: ContentBriefDistribution
}

export interface StoryBeat {
  id: string
  purpose: BeatPurpose
  summary: string
  emotion: string
}

export interface PagePlanItem {
  id: string
  beatIds: string[]
  title: string
  goal: string
}

export interface StoryboardPanel {
  headline: string
  action: string
  expression: string
  scene: string
  shot: string
  composition: string
  props: string
}

export interface StoryboardPage {
  pageId: string
  panels: [StoryboardPanel, StoryboardPanel]
}

export const SCRIPT_STAGES = ['source', 'brief', 'beats', 'pagePlan', 'storyboard'] as const
export type ScriptStage = (typeof SCRIPT_STAGES)[number]
export type ReviewableStep = Exclude<ScriptStage, 'source'>
export type ScriptReview = Partial<Record<ReviewableStep, ScriptStage>>

export interface ComicScript {
  /** 仅记录待复核的步骤及原因，兼容没有该字段的 v1 草稿。 */
  stale?: ScriptReview
  /** 用户确认过的分镜版本；与当前 storyboard 不一致时重新要求确认。 */
  storyboardReviewedHash: string | null
  source: string
  brief: ContentBrief | null
  beats: StoryBeat[]
  pagePlan: PagePlanItem[]
  storyboard: StoryboardPage[]
}

/** 小红书发布元数据；跟随项目草稿保存，不进图片表。 */
export interface XhsPublishMeta {
  title: string
  caption: string
  tags: string[]
  coverImageId: string | null
  generatedAt: number | null
  /** 人工确认过的 QA 版本；与 comicContentHash 不一致时自动失效。 */
  qaConfirmedHash: string | null
  qaConfirmedAt: number | null
  /** 最近一次导出对应的内容版本；用于流程图的“已导出/完成”状态。 */
  exportedHash: string | null
  exportedAt: number | null
}

/** 小红书链接读取到的原笔记元数据；发布文案生成时合并其标签。 */
export interface ComicNoteMeta {
  title: string
  desc: string
  tags: string[]
}

export const CONTENT_LANGUAGES = ['zh', 'en'] as const
export type ContentLanguage = (typeof CONTENT_LANGUAGES)[number]

/** 一种语言的完整内容；图片 id 随语言保存，Blob 在 comicImages 里共享。 */
export interface ComicLocaleContent {
  script: ComicScript
  publish: XhsPublishMeta
  pages: ComicPageDraft[]
}

export interface ComicDraft {
  version: 3
  /** 旧版单角色字段，迁移后保留快照，新 UI 不再直接修改 */
  character: ComicCharacter
  /** 项目统一画风 */
  style: string
  /** 项目角色组 */
  cast: ComicCastMember[]
  quality: ComicQuality
  candidateCount: ComicCandidateCount
  imageOptions: GenerationOptions
  titleFont: TitleFontConfig
  /** 项目级分发设置，不随语言切换 */
  distribution: ComicDistribution
  /** 当前编辑/生成语言；script/publish/pages 属于这个语言 */
  contentLanguage: ContentLanguage
  /** 非活动语言快照；活动语言不会留在这里 */
  localized: Partial<Record<ContentLanguage, ComicLocaleContent>>
  script: ComicScript
  /** 小红书发布标题/正文/标签/封面 */
  publish: XhsPublishMeta
  /** 链接读取的原笔记元数据；手动粘贴文案时为 null */
  note: ComicNoteMeta | null
  pages: ComicPageDraft[]
}

export interface TitleSegment {
  text: string
  accent: boolean
}

export type TitleLine = TitleSegment[]

export const DEFAULT_CHARACTER_DESCRIPTION =
  '白色鹅，橘色喙，紫色翅尖；男生穿青绿色衬衫、紫色领带；女生戴粉色蝴蝶结、穿粉色裙子；圆润可爱，表情丰富。'

export const DEFAULT_CHARACTER_STYLE =
  '手绘情感漫画，彩色铅笔和水彩质感，奶油色纸张背景，粗黑描边，暖色调，构图干净，留白充足。'

export const MAX_CANDIDATES = 8
export const MAX_PAGES = 12
export const MIN_PAGES = 3
export const MAX_SCRIPT_SOURCE = 20_000
export const MAX_CAST = 8
export const MAX_PANEL_REFERENCES = 3
export const MAX_NOTE_TITLE = 20
export const MAX_NOTE_TITLE_EN = 60
export const MAX_NOTE_CAPTION = 1000
export const MAX_NOTE_CAPTION_EN = 2200
export const MAX_NOTE_TAGS = 10
export const MIN_NOTE_TAGS = 5

/** 发布文案的长度限制按内容语言切换；标签数量两种语言一致。 */
export function publishLimits(language: ContentLanguage = 'zh'): { title: number; caption: number; tags: number } {
  return language === 'en'
    ? { title: MAX_NOTE_TITLE_EN, caption: MAX_NOTE_CAPTION_EN, tags: MAX_NOTE_TAGS }
    : { title: MAX_NOTE_TITLE, caption: MAX_NOTE_CAPTION, tags: MAX_NOTE_TAGS }
}

const EMPTY_PUBLISH: XhsPublishMeta = {
  title: '',
  caption: '',
  tags: [],
  coverImageId: null,
  generatedAt: null,
  qaConfirmedHash: null,
  qaConfirmedAt: null,
  exportedHash: null,
  exportedAt: null,
}

const EMPTY_PANEL: ComicPanelDraft = {
  scene: '',
  title: '',
  action: '',
  expression: '',
  shot: '',
  composition: '',
  props: '',
  useReference: true,
  selectedImage: null,
  selectedImageId: null,
  promptOverride: null,
  castIds: [],
  referenceIds: [],
}

/** 由旧版单角色描述生成一个默认角色组成员。 */
export function castFromCharacter(character: ComicCharacter): ComicCastMember[] {
  return [
    {
      id: 'cast-1',
      cardId: null,
      name: '主角',
      description: character.description,
      referenceIds: [],
    },
  ]
}

export function createComicId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.()
  return random ? `${prefix}-${random}` : `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

export function createPanelDraft(): ComicPanelDraft {
  return { ...EMPTY_PANEL }
}

export function createPageDraft(id = createComicId('page')): ComicPageDraft {
  return { id, panels: [createPanelDraft(), createPanelDraft()] }
}

export function createDefaultComicDraft(): ComicDraft {
  const character: ComicCharacter = {
    description: DEFAULT_CHARACTER_DESCRIPTION,
    style: DEFAULT_CHARACTER_STYLE,
    referenceDataUrl: null,
  }
  return {
    version: 3,
    character,
    style: DEFAULT_CHARACTER_STYLE,
    cast: castFromCharacter(character),
    quality: 'high',
    candidateCount: 4,
    imageOptions: {
      ...DEFAULT_GENERATION_OPTIONS,
      consistency: { ...DEFAULT_GENERATION_OPTIONS.consistency },
    },
    titleFont: { ...DEFAULT_TITLE_FONT },
    distribution: { persona: '', audience: '', searchTerms: [], interactionPrompt: '' },
    contentLanguage: 'zh',
    localized: {},
    script: {
      storyboardReviewedHash: null,
      source: '',
      brief: null,
      beats: [],
      pagePlan: [],
      storyboard: [],
    },
    publish: { ...EMPTY_PUBLISH, tags: [] },
    note: null,
    pages: [createPageDraft('page-1')],
  }
}

/** 多角色版本：每个角色一段，画风由项目统一锁定。 */
export interface PanelPromptOptions {
  /** 本格文案；只作为表演依据，不画进图里 */
  caption?: string
  action?: string
  expression?: string
  shot?: string
  composition?: string
  props?: string
  negativePrompt?: string
  /** 生图 prompt 使用英文标签与说明；默认中文。 */
  language?: ContentLanguage
}

export function buildCastPanelPrompt(
  cast: ComicCastMember[],
  style: string,
  scene: string,
  options?: PanelPromptOptions,
): string {
  if (options?.language === 'en') return buildEnglishPanelPrompt(cast, style, scene, options)

  const characters = cast
    .map((member, index) => {
      const description = member.description.trim()
      if (!description) return ''
      return `${member.name.trim() || `角色${index + 1}`}：${description}`
    })
    .filter(Boolean)

  const consistency =
    characters.length > 1
      ? '每个角色的外貌、配色和标志物分别与各自参考图一致；不要把角色特征融合或互换；画面只出现本格出场角色。'
      : '角色外貌与参考图一致；不要改变脸型、配色和标志物；不要增加其他角色。'

  const performance = [
    options?.action?.trim() ? `动作：${options.action.trim()}` : '',
    options?.expression?.trim() ? `表情：${options.expression.trim()}` : '',
    options?.props?.trim() ? `道具：${options.props.trim()}` : '',
  ].filter(Boolean)

  const camera = [
    options?.shot?.trim() ? `景别：${options.shot.trim()}` : '',
    options?.composition?.trim() ? `构图：${options.composition.trim()}` : '',
  ].filter(Boolean)

  return [
    style.trim(),
    characters.length > 0 ? `[角色]\n${characters.join('\n')}` : '',
    options?.caption?.trim() ? `[文案]\n本格文案：${options.caption.trim()}\n只作为表演依据，不要把文字画进图里。` : '',
    scene.trim() ? `[画面]\n${scene.trim()}` : '',
    `[表演]\n${performance.join('\n')}${performance.length > 0 ? '\n' : ''}动作要有明确重心和手部参与，关节弯曲，手不要缩在袖子里；不要对称站桩；用 3/4 侧或动作中段；表情要具体，不要只画半睁眼。`,
    camera.length > 0 ? `[镜头]\n${camera.join('\n')}` : '',
    '画面中不要出现任何文字、字母、数字、对话气泡、水印。',
    '横构图，主体居中，顶部预留约 30% 的空白区域，用于后期标题排版。',
    consistency,
    options?.negativePrompt?.trim() ? `不要出现：${options.negativePrompt.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/** 英文项目的单格生图 prompt；字段含义与中文版一致。 */
function buildEnglishPanelPrompt(
  cast: ComicCastMember[],
  style: string,
  scene: string,
  options: PanelPromptOptions,
): string {
  const characters = cast
    .map((member, index) => {
      const description = member.description.trim()
      if (!description) return ''
      return `${member.name.trim() || `Character ${index + 1}`}: ${description}`
    })
    .filter(Boolean)

  const consistency =
    characters.length > 1
      ? 'Keep each character’s look, palette, and signature props consistent with their own reference; do not blend or swap features; only show the characters assigned to this panel.'
      : 'Keep the character’s face, palette, and signature props consistent with the reference; do not add other characters.'

  const performance = [
    options.action?.trim() ? `Action: ${options.action.trim()}` : '',
    options.expression?.trim() ? `Expression: ${options.expression.trim()}` : '',
    options.props?.trim() ? `Props: ${options.props.trim()}` : '',
  ].filter(Boolean)

  const camera = [
    options.shot?.trim() ? `Shot: ${options.shot.trim()}` : '',
    options.composition?.trim() ? `Composition: ${options.composition.trim()}` : '',
  ].filter(Boolean)

  return [
    style.trim(),
    characters.length > 0 ? `[Characters]\n${characters.join('\n')}` : '',
    options.caption?.trim()
      ? `[Copy]\nPanel caption: ${options.caption.trim()}\nUse it only as performance guidance; do not render any text.`
      : '',
    scene.trim() ? `[Scene]\n${scene.trim()}` : '',
    `[Performance]\n${performance.join('\n')}${performance.length > 0 ? '\n' : ''}Give the pose a clear center of gravity and visible hands; bend the joints; do not hide hands in sleeves; avoid symmetrical standing; use a 3/4 angle or a mid-action pose; keep the expression specific.`,
    camera.length > 0 ? `[Camera]\n${camera.join('\n')}` : '',
    'No text, letters, numbers, speech bubbles, or watermarks in the artwork.',
    'Landscape composition, subject centered, about 30% empty space at the top for the title.',
    consistency,
    options.negativePrompt?.trim() ? `Avoid: ${options.negativePrompt.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/** `[[文字]]` 标记橙色强调；其余按普通黑字。按换行拆行。 */
export function parseTitle(raw: string): TitleLine[] {
  return raw
    .split('\n')
    .map((line) => {
      const segments: TitleSegment[] = []
      const pattern = /\[\[(.*?)\]\]/g
      let lastIndex = 0
      let match = pattern.exec(line)

      while (match) {
        if (match.index > lastIndex) {
          segments.push({ text: line.slice(lastIndex, match.index), accent: false })
        }
        if (match[1]) segments.push({ text: match[1], accent: true })
        lastIndex = pattern.lastIndex
        match = pattern.exec(line)
      }

      if (lastIndex < line.length) {
        segments.push({ text: line.slice(lastIndex), accent: false })
      }
      return segments.filter((segment) => segment.text.length > 0)
    })
    .filter((line) => line.length > 0)
}

/** 把 L4 分镜写进画布草稿；按 pageId 和格序保留已生成的图。 */
export function pagesFromStoryboard(storyboard: StoryboardPage[], existingPages: ComicPageDraft[]): ComicPageDraft[] {
  const existingById = new Map(existingPages.map((page) => [page.id, page]))
  const usedIds = new Set<string>()

  return storyboard.map((page, pageIndex) => {
    const pageId = uniqueId(page.pageId, `page-${pageIndex + 1}`, usedIds)
    const existing = pageId === page.pageId ? existingById.get(pageId) : undefined

    const panels = [0, 1].map((panelIndex) => {
      const storyboardPanel = page.panels[panelIndex]
      const previous = existing?.panels[panelIndex]
      return {
        scene: storyboardPanel?.scene ?? '',
        title: storyboardPanel?.headline ?? '',
        action: storyboardPanel?.action ?? '',
        expression: storyboardPanel?.expression ?? '',
        shot: storyboardPanel?.shot ?? '',
        composition: storyboardPanel?.composition ?? '',
        props: storyboardPanel?.props ?? '',
        useReference: previous?.useReference ?? true,
        selectedImage: previous?.selectedImage ?? null,
        selectedImageId: previous?.selectedImageId ?? null,
        promptOverride: previous?.promptOverride ?? null,
        castIds: previous?.castIds ?? [],
        referenceIds: previous?.referenceIds ?? [],
      }
    })

    return { id: pageId, panels: panels as [ComicPanelDraft, ComicPanelDraft] }
  })
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function readStringArray(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, maxItems)
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function readNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function readQuality(value: unknown): ComicQuality {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'auto' ? value : 'high'
}

function readCandidateCount(value: unknown): ComicCandidateCount {
  return value === 1 || value === 2 ? value : 4
}

function readPurpose(value: unknown): BeatPurpose {
  const match = BEAT_PURPOSES.find((purpose) => purpose.value === value)
  return match?.value ?? 'example'
}

function uniqueId(value: string, fallback: string, used: Set<string>): string {
  const base = value.trim() || fallback
  let candidate = base
  let suffix = 2
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`
    suffix += 1
  }
  used.add(candidate)
  return candidate
}

function sanitizeCharacter(raw: unknown): ComicCharacter {
  const record = asRecord(raw)
  return {
    description: readString(record?.description, DEFAULT_CHARACTER_DESCRIPTION).slice(0, 2000),
    style: readString(record?.style, DEFAULT_CHARACTER_STYLE).slice(0, 2000),
    referenceDataUrl: readNullableString(record?.referenceDataUrl),
  }
}

function sanitizeCast(raw: unknown, character: ComicCharacter): ComicCastMember[] {
  if (!Array.isArray(raw)) return castFromCharacter(character)
  const used = new Set<string>()
  const cast = raw
    .map((item, index) => {
      const record = asRecord(item)
      if (!record) return null
      const id = uniqueId(readString(record.id), `cast-${index + 1}`, used)
      const name = readString(record.name, `角色${index + 1}`).slice(0, 40)
      const description = readString(record.description).slice(0, 2000)
      if (!description) return null
      return {
        id,
        cardId: readNullableString(record.cardId),
        name: name || `角色${index + 1}`,
        description,
        referenceIds: readStringArray(record.referenceIds, 2),
      }
    })
    .filter((member): member is ComicCastMember => member !== null)
    .slice(0, MAX_CAST)

  return cast.length > 0 ? cast : castFromCharacter(character)
}

function sanitizePanel(raw: unknown): ComicPanelDraft {
  const record = asRecord(raw)
  return {
    scene: readString(record?.scene).slice(0, 2000),
    title: readString(record?.title).slice(0, 400),
    action: readString(record?.action).slice(0, 300),
    expression: readString(record?.expression).slice(0, 200),
    shot: readString(record?.shot).slice(0, 200),
    composition: readString(record?.composition).slice(0, 300),
    props: readString(record?.props).slice(0, 200),
    useReference: readBoolean(record?.useReference, true),
    selectedImage: readNullableString(record?.selectedImage),
    selectedImageId: readNullableString(record?.selectedImageId),
    promptOverride: readNullableString(record?.promptOverride),
    castIds: readStringArray(record?.castIds, MAX_CAST),
    referenceIds: readStringArray(record?.referenceIds, MAX_PANEL_REFERENCES),
  }
}

function sanitizePage(raw: unknown, index: number): ComicPageDraft {
  const record = asRecord(raw)
  const panelsRaw = Array.isArray(record?.panels) ? record.panels : []
  const panels = [0, 1].map((panelIndex) => sanitizePanel(panelsRaw[panelIndex]))
  return {
    id: readString(record?.id, `page-${index + 1}`).slice(0, 80) || `page-${index + 1}`,
    panels: panels as [ComicPanelDraft, ComicPanelDraft],
  }
}

function sanitizeBriefDistribution(raw: unknown): ContentBriefDistribution | undefined {
  const record = asRecord(raw)
  if (!record) return undefined
  return {
    audienceKeywords: readStringArray(record.audienceKeywords, 4),
    sceneKeywords: readStringArray(record.sceneKeywords, 4),
    categoryKeywords: readStringArray(record.categoryKeywords, 3),
    tension: readString(record.tension).slice(0, 120),
    interactionQuestion: readString(record.interactionQuestion).slice(0, 120),
  }
}

function sanitizeBrief(raw: unknown): ContentBrief | null {
  const record = asRecord(raw)
  if (!record) return null
  const distribution = sanitizeBriefDistribution(record.distribution)
  return {
    claim: readString(record.claim).slice(0, 200),
    audience: readString(record.audience).slice(0, 200),
    emotion: readString(record.emotion).slice(0, 120),
    action: readString(record.action).slice(0, 200),
    keywords: readStringArray(record.keywords, 8),
    ...(distribution ? { distribution } : {}),
  }
}

function sanitizeDistribution(raw: unknown): ComicDistribution {
  const record = asRecord(raw)
  return {
    persona: readString(record?.persona).slice(0, 120),
    audience: readString(record?.audience).slice(0, 200),
    searchTerms: readStringArray(record?.searchTerms, 5).map((term) => term.slice(0, 24)),
    interactionPrompt: readString(record?.interactionPrompt).slice(0, 120),
  }
}

function sanitizeBeats(raw: unknown): StoryBeat[] {
  if (!Array.isArray(raw)) return []
  const used = new Set<string>()
  return raw
    .map((item, index) => {
      const record = asRecord(item)
      if (!record) return null
      return {
        id: uniqueId(readString(record.id), `b${index + 1}`, used),
        purpose: readPurpose(record.purpose),
        summary: readString(record.summary).slice(0, 300),
        emotion: readString(record.emotion).slice(0, 80),
      }
    })
    .filter((beat): beat is StoryBeat => beat !== null)
    .slice(0, MAX_PAGES)
}

function sanitizePagePlan(raw: unknown): PagePlanItem[] {
  if (!Array.isArray(raw)) return []
  const used = new Set<string>()
  return raw
    .map((item, index) => {
      const record = asRecord(item)
      if (!record) return null
      return {
        id: uniqueId(readString(record.id), `p${index + 1}`, used),
        beatIds: readStringArray(record.beatIds, MAX_PAGES),
        title: readString(record.title).slice(0, 120),
        goal: readString(record.goal).slice(0, 240),
      }
    })
    .filter((page): page is PagePlanItem => page !== null)
    .slice(0, MAX_PAGES)
}

function sanitizeStoryboard(raw: unknown, pagePlan: PagePlanItem[]): StoryboardPage[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item, index) => {
      const record = asRecord(item)
      if (!record) return null
      const panelsRaw = Array.isArray(record.panels) ? record.panels : []
      const panels = [0, 1].map((panelIndex) => {
        const panel = asRecord(panelsRaw[panelIndex])
        return {
          headline: readString(panel?.headline).slice(0, 200),
          action: readString(panel?.action).slice(0, 300),
          expression: readString(panel?.expression).slice(0, 200),
          scene: readString(panel?.scene).slice(0, 1200),
          shot: readString(panel?.shot).slice(0, 200),
          composition: readString(panel?.composition).slice(0, 300),
          props: readString(panel?.props).slice(0, 200),
        }
      })
      return {
        pageId: readString(record.pageId, pagePlan[index]?.id ?? `p${index + 1}`).slice(0, 80),
        panels: panels as [StoryboardPanel, StoryboardPanel],
      }
    })
    .filter((page): page is StoryboardPage => page !== null)
    .slice(0, MAX_PAGES)
}

function sanitizeScript(raw: unknown): ComicScript {
  const record = asRecord(raw)
  const pagePlan = sanitizePagePlan(record?.pagePlan)
  const rawStale = asRecord(record?.stale)
  const stale: ScriptReview = {}
  for (const [index, step] of SCRIPT_STAGES.entries()) {
    if (step === 'source') continue
    const reason = SCRIPT_STAGES.slice(0, index).find((stage) => stage === rawStale?.[step])
    if (reason) stale[step] = reason
  }
  return {
    ...(Object.keys(stale).length ? { stale } : {}),
    storyboardReviewedHash: readNullableString(record?.storyboardReviewedHash),
    source: readString(record?.source).slice(0, MAX_SCRIPT_SOURCE),
    brief: sanitizeBrief(record?.brief),
    beats: sanitizeBeats(record?.beats),
    pagePlan,
    storyboard: sanitizeStoryboard(record?.storyboard, pagePlan),
  }
}

function sanitizeTitleFont(raw: unknown): TitleFontConfig {
  const record = asRecord(raw)
  const family =
    record?.family === 'mashan' || record?.family === 'kalam' || record?.family === 'custom' ? record.family : 'zcool'
  const customName = readNullableString(record?.customName)
  const customFamily = readNullableString(record?.customFamily)
  const customDataUrl = readNullableString(record?.customDataUrl)

  return {
    family: family === 'custom' && (!customFamily || !customDataUrl) ? 'zcool' : family,
    customName,
    customFamily,
    customDataUrl,
  }
}

/** 项目封面：优先第一张已选图，迁移中的旧内联图不算。 */
export function firstSelectedImageId(draft: ComicDraft): string | null {
  for (const page of draft.pages) {
    for (const panel of page.panels) {
      if (panel.selectedImageId) return panel.selectedImageId
    }
  }
  return null
}

/** 用作流程完成与 QA 判定：只有落库后的 selectedImageId 才算已选图。 */
export function panelHasStoredImage(panel: ComicPanelDraft): boolean {
  return Boolean(panel.selectedImageId)
}

/** 批量生图统一拦截：场景为空时不发起请求，其余表演字段交给 QA 阻断。 */
export function panelGenerationBlocker(panel: ComicPanelDraft): string | null {
  return panel.scene.trim() ? null : '场景为空'
}

/** 按页顺序收集所有还没有落库选图的格子。 */
export function collectPanelTargets(draft: ComicDraft): ComicPanelTarget[] {
  return draft.pages.flatMap((page, pageIndex) =>
    page.panels
      .map((panel, slot) => ({ pageId: page.id, pageIndex, slot: slot as 0 | 1, panel }))
      .filter((target) => !panelHasStoredImage(target.panel)),
  )
}

/** 统一去掉 #、空白并去重；发布文案、QA 和节点完成判定共用。 */
export function normalizeNoteTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim().replace(/^#+/, '')).filter(Boolean))]
}

/** 发布文案节点何时算完成；与 publishQa 的 note-* 检查保持同一门槛。 */
export function publishMetaIssues(publish: XhsPublishMeta, language: ContentLanguage = 'zh'): string[] {
  const issues: string[] = []
  const title = publish.title.trim()
  const caption = publish.caption.trim()
  const tags = normalizeNoteTags(publish.tags)
  const limits = publishLimits(language)
  if (!title) issues.push('标题为空')
  else if (title.length > limits.title) issues.push(`标题超过 ${limits.title} ${language === 'en' ? '字符' : '字'}`)
  if (!caption) issues.push('正文为空')
  else if (caption.length > limits.caption)
    issues.push(`正文超过 ${limits.caption} ${language === 'en' ? '字符' : '字'}`)
  if (tags.length < MIN_NOTE_TAGS) issues.push(`标签少于 ${MIN_NOTE_TAGS} 个`)
  else if (tags.length > limits.tags) issues.push(`标签超过 ${limits.tags} 个`)
  return issues
}

/**
 * 内容版本指纹：只包含会改变导出结果的字段。
 * 不把 qaConfirmed 与 exported 字段算进去，否则写入确认状态会让它自己失效。
 */
export function comicContentHash(draft: ComicDraft): string {
  return JSON.stringify({
    title: draft.publish.title.trim(),
    caption: draft.publish.caption.trim(),
    tags: normalizeNoteTags(draft.publish.tags),
    coverImageId: draft.publish.coverImageId,
    pages: draft.pages,
    storyboard: draft.script.storyboard,
    titleFont: draft.titleFont,
  })
}

export function isQaConfirmed(draft: ComicDraft): boolean {
  return Boolean(draft.publish.qaConfirmedHash && draft.publish.qaConfirmedHash === comicContentHash(draft))
}

export function isExportCurrent(draft: ComicDraft): boolean {
  return Boolean(draft.publish.exportedHash && draft.publish.exportedHash === comicContentHash(draft))
}

/**
 * 重映射草稿里的项目图片 id。映射不到时置 null，绝不保留原 id，
 * 避免复制/导入项目后继续引用源项目图片。
 */
function remapPages(pages: ComicPageDraft[], map: (id: string) => string | null): ComicPageDraft[] {
  return pages.map((page) => ({
    ...page,
    panels: page.panels.map((panel) => ({
      ...panel,
      selectedImageId: panel.selectedImageId ? map(panel.selectedImageId) : null,
      referenceIds: panel.referenceIds.map(map).filter((id): id is string => Boolean(id)),
    })) as [ComicPanelDraft, ComicPanelDraft],
  }))
}

function remapPublish(publish: XhsPublishMeta, map: (id: string) => string | null): XhsPublishMeta {
  return {
    ...publish,
    coverImageId: publish.coverImageId ? map(publish.coverImageId) : null,
  }
}

export function remapComicDraftImageIds(draft: ComicDraft, map: (id: string) => string | null): ComicDraft {
  const localized: Partial<Record<ContentLanguage, ComicLocaleContent>> = {}
  for (const language of CONTENT_LANGUAGES) {
    const content = draft.localized[language]
    if (!content) continue
    localized[language] = {
      ...content,
      pages: remapPages(content.pages, map),
      publish: remapPublish(content.publish, map),
    }
  }

  return {
    ...draft,
    pages: remapPages(draft.pages, map),
    publish: remapPublish(draft.publish, map),
    localized,
  }
}

function readNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function sanitizeNote(raw: unknown): ComicNoteMeta | null {
  const record = asRecord(raw)
  if (!record) return null
  return {
    title: readString(record.title).slice(0, 200),
    desc: readString(record.desc).slice(0, 12_000),
    tags: readStringArray(record.tags, MAX_NOTE_TAGS * 2),
  }
}

function sanitizePublish(raw: unknown, language: ContentLanguage = 'zh'): XhsPublishMeta {
  const record = asRecord(raw)
  const generatedAt = readNumberOrNull(record?.generatedAt)
  const limits = publishLimits(language)
  const tags = readStringArray(record?.tags, limits.tags)
    .map((tag) => tag.replace(/^#+/, '').trim())
    .filter(Boolean)

  return {
    title: readString(record?.title).slice(0, limits.title),
    caption: readString(record?.caption).slice(0, limits.caption),
    tags: [...new Set(tags)],
    coverImageId: readNullableString(record?.coverImageId),
    generatedAt,
    qaConfirmedHash: readNullableString(record?.qaConfirmedHash),
    qaConfirmedAt: readNumberOrNull(record?.qaConfirmedAt),
    exportedHash: readNullableString(record?.exportedHash),
    exportedAt: readNumberOrNull(record?.exportedAt),
  }
}

function readContentLanguage(value: unknown): ContentLanguage {
  return value === 'en' ? 'en' : 'zh'
}

function emptyScript(source = ''): ComicScript {
  return {
    storyboardReviewedHash: null,
    source,
    brief: null,
    beats: [],
    pagePlan: [],
    storyboard: [],
  }
}

function sanitizeLocaleContent(raw: unknown, language: ContentLanguage): ComicLocaleContent {
  const record = asRecord(raw)
  const pagesRaw = Array.isArray(record?.pages) ? record.pages : []
  const pages = pagesRaw.map((page, index) => sanitizePage(page, index)).slice(0, MAX_PAGES)
  if (pages.length === 0) pages.push(createPageDraft('page-1'))
  return {
    script: sanitizeScript(record?.script),
    publish: sanitizePublish(record?.publish, language),
    pages,
  }
}

/** 只保留非活动语言；活动语言永远从 script/publish/pages 读取。 */
function sanitizeLocalized(
  raw: unknown,
  active: ContentLanguage,
): Partial<Record<ContentLanguage, ComicLocaleContent>> {
  const record = asRecord(raw)
  if (!record) return {}
  const localized: Partial<Record<ContentLanguage, ComicLocaleContent>> = {}
  for (const language of CONTENT_LANGUAGES) {
    if (language === active) continue
    const content = asRecord(record[language])
    if (content) localized[language] = sanitizeLocaleContent(content, language)
  }
  return localized
}

/** 切换编辑/生成语言：把当前内容存进快照，载入目标语言；原文始终沿用当前 source。 */
export function switchContentLanguage(draft: ComicDraft, target: ContentLanguage): ComicDraft {
  if (draft.contentLanguage === target) return draft
  const source = draft.script.source
  const localized = {
    ...draft.localized,
    [draft.contentLanguage]: {
      script: { ...draft.script, source },
      publish: draft.publish,
      pages: draft.pages,
    },
  }
  const targetContent = localized[target]
  const titleFont =
    draft.titleFont.family === defaultTitleFontFamily(draft.contentLanguage)
      ? { ...draft.titleFont, family: defaultTitleFontFamily(target) }
      : draft.titleFont

  if (targetContent) {
    const nextLocalized = { ...localized }
    delete nextLocalized[target]
    return {
      ...draft,
      titleFont,
      contentLanguage: target,
      localized: nextLocalized,
      script: { ...targetContent.script, source },
      publish: targetContent.publish,
      pages: targetContent.pages,
    }
  }

  return {
    ...draft,
    titleFont,
    contentLanguage: target,
    localized,
    script: emptyScript(source),
    publish: { ...EMPTY_PUBLISH, tags: [] },
    pages: [createPageDraft('page-1')],
  }
}

/** 把指定语言的内容装回一份草稿；用于导出/检查非当前语言。 */
export function comicDraftForLanguage(draft: ComicDraft, language: ContentLanguage): ComicDraft | null {
  if (draft.contentLanguage === language) return draft
  const content = draft.localized[language]
  if (!content) return null
  const titleFont =
    draft.titleFont.family === defaultTitleFontFamily(draft.contentLanguage)
      ? { ...draft.titleFont, family: defaultTitleFontFamily(language) }
      : draft.titleFont
  return {
    ...draft,
    titleFont,
    contentLanguage: language,
    script: { ...content.script, source: draft.script.source },
    publish: content.publish,
    pages: content.pages,
  }
}

/** 只更新指定语言的发布状态，不动另一套内容。 */
export function patchDraftPublish(
  draft: ComicDraft,
  language: ContentLanguage,
  patch: Partial<XhsPublishMeta>,
): ComicDraft {
  if (language === draft.contentLanguage) {
    return { ...draft, publish: { ...draft.publish, ...patch } }
  }
  const content = draft.localized[language]
  if (!content) return draft
  return {
    ...draft,
    localized: {
      ...draft.localized,
      [language]: { ...content, publish: { ...content.publish, ...patch } },
    },
  }
}

/** 读取草稿时做一次宽松收窄；v1 旧稿补齐角色组和图片字段，结构坏掉返回 null。 */
export function sanitizeComicDraft(raw: unknown): ComicDraft | null {
  const record = asRecord(raw)
  if (!record) return null
  if (record.version !== 1 && record.version !== 2 && record.version !== 3) return null

  const pagesRaw = Array.isArray(record.pages) ? record.pages : []
  const pages = pagesRaw.map((page, index) => sanitizePage(page, index)).slice(0, MAX_PAGES)
  if (pages.length === 0) pages.push(createPageDraft('page-1'))

  const character = sanitizeCharacter(record.character)
  const contentLanguage = readContentLanguage(record.contentLanguage)
  return {
    version: 3,
    character,
    style: readString(record.style, character.style).slice(0, 2000) || character.style,
    cast: sanitizeCast(record.cast, character),
    quality: readQuality(record.quality),
    candidateCount: readCandidateCount(record.candidateCount),
    imageOptions: sanitizeGenerationOptions(record.imageOptions),
    titleFont: sanitizeTitleFont(record.titleFont),
    distribution: sanitizeDistribution(record.distribution),
    contentLanguage,
    localized: sanitizeLocalized(record.localized, contentLanguage),
    script: sanitizeScript(record.script),
    publish: sanitizePublish(record.publish, contentLanguage),
    note: sanitizeNote(record.note),
    pages,
  }
}
