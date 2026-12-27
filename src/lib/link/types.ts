/** 链接拆解的数据契约：服务端只返回标准化数据，客户端负责展示、分析和预览复制。 */
import type { ParsedNoteContent } from '../noteContent.ts'
import type { CoverSpec } from './cover-spec.ts'
import type { TextVerifyResult } from './text-compare.ts'

export type LinkPlatform = 'xhs' | 'douyin'

export interface LinkSourceStats {
  likes: number | null
  collects: number | null
  comments: number | null
  shares: number | null
}

export interface LinkSource {
  platform: LinkPlatform
  url: string
  resolvedUrl: string
  contentId: string
  title: string
  author: string
  authorId: string
  publishedAt: string
  stats: LinkSourceStats
  tags: string[]
  caption: string
  imageUrls: string[]
  coverUrl: string
  videoUrl: string
}

export interface LinkAnalysis {
  summary: string
  insights: string[]
  source: 'rules' | 'llm'
  model: string
  createdAt: string
}

export type LinkImagePlanStatus = 'idle' | 'sample' | 'generating' | 'done' | 'error'

export interface GenerationConfig {
  /** 画风补充，例如「手绘插画、牛皮纸底色」 */
  styleNote: string
  /** 是否把对应原图作为参考图传给生图模型 */
  useReference: boolean
  /** 封面是否默认带原封面做参考图；内容页仍看 useReference */
  coverUseReference: boolean
  /** 交付图尺寸：默认小红书 3:4（1080x1440），生成后完整适配不裁切 */
  size: string
  /** 内容页落款账号；成图右下角显示为「原创作者：{signature}」，封面不显示落款，空字符串不显示 */
  signature: string
  /** 封面 3 秒钩子：默认关闭；开启后仅封面建议使用反常识/冲突/利益点开场规则 */
  coverHook: boolean
}

export const DEFAULT_GENERATION_CONFIG: GenerationConfig = {
  styleNote: '',
  useReference: false,
  coverUseReference: true,
  size: '1080x1440',
  signature: '@豚啵啵',
  coverHook: false,
}

/** 角色替换配置：启用后用原帖图片逐张替换角色，跳过封面/金句卡/样图/批量生成。 */
export interface RoleReplaceConfig {
  enabled: boolean
  /** 角色资产库里的角色卡 id */
  characterId: string | null
  /** 选中的参考图 id，来自角色卡的封面/参考图，最多 3 张 */
  referenceImageIds: string[]
  /** 用户自定义提示词；空字符串表示使用默认模板 */
  prompt: string
}

export const DEFAULT_ROLE_REPLACE_CONFIG: RoleReplaceConfig = {
  enabled: false,
  characterId: null,
  referenceImageIds: [],
  prompt: '',
}

/** 交付配置：只影响交付/预览/导出，不参与生图计划和样图版本。 */
export interface LinkDeliveryConfig {
  /** 是否在交付图片最后追加一张固定收尾图；默认关闭 */
  appendOutro: boolean
}

export const DEFAULT_DELIVERY_CONFIG: LinkDeliveryConfig = {
  appendOutro: false,
}

export function roleReplaceReferenceIds(config: RoleReplaceConfig): string[] {
  return [...new Set(config.referenceImageIds.map((id) => id.trim()).filter(Boolean))].slice(0, 3)
}

export function isRoleReplaceReady(config: RoleReplaceConfig): boolean {
  return config.enabled && Boolean(config.characterId) && roleReplaceReferenceIds(config).length > 0
}

/** 内容页版式骨架：生成时必须保持分格、文字位置和阅读顺序不变。 */
export interface LinkPanelSource {
  imageIndexes: number[]
  segmentIds: string[]
  factId?: string
}

export interface LinkPageStructure {
  layout: string
  panelCount: number
  panels: Array<{
    position: string
    content: string
    textLineIndexes: number[]
    source?: LinkPanelSource
  }>
  textPlacement: string
}

export type LinkCoverLayout = 'independent' | 'two-panel'

export const DEFAULT_COVER_LAYOUT: LinkCoverLayout = 'independent'

/** 内容金句卡全局版式：默认严格跟随解析结果，可选强制只用单格或上下双格。 */
export type LinkContentLayout = 'follow' | 'single' | 'double'

export const DEFAULT_CONTENT_LAYOUT: LinkContentLayout = 'follow'

export type LinkImageRole = 'cover' | 'page'

/** 封面布局：首图就是独立封面时沿用替换首张；否则保留全部原图并额外生成封面。 */
export type LinkCoverMode = 'first-image-cover' | 'extra-cover'

export interface LinkCoverDetection {
  mode: LinkCoverMode
  source: 'auto' | 'manual'
  reason: string
  confidence?: number
  /** 判定时对应的内容版本，内容变化后重新自动判定 */
  contentVersion: string
}

/** 一张生成计划；index 是输出槽位序号（封面固定 0），sourceIndex 才是原图下标。 */
export interface LinkImagePlan {
  index: number
  role: LinkImageRole
  /** 对应 source.imageUrls 下标；没有原图对应的合成封面为 null */
  sourceIndex: number | null
  /** 原图 URL（远程）或平台独立封面 URL，用于预览和参考图下载 */
  sourceUrl: string
  /** 文本模型整理出的画面描述 */
  illustration: string
  /** 要求画进图里的文字行 */
  textLines: string[]
  /** 内容页必须保持的版式结构；旧计划可能没有 */
  structure?: LinkPageStructure
  /** 是否参与最终交付/导出；undefined 按 true 处理，封面始终参与 */
  deliverySelected?: boolean
  /** 生成结果，linkImages.id */
  imageId: string | null
  status: LinkImagePlanStatus
  /** 最近一次生成失败原因；成功或停止生成后清空 */
  error?: string | null
  /** 用户主动停止后保留在待生成状态，便于继续生成 */
  stopped?: boolean
}

export type LinkCoverLineRole = 'title' | 'series' | 'badge' | 'other'

/** 封面实际绘制的一行文字；顺序就是从上到下的版式顺序。 */
export interface LinkCoverLine {
  role: LinkCoverLineRole
  text: string
  /** 来自原封面，默认保留，用户可删改 */
  fromSource: boolean
}

/** 封面节点产出：标题候选、封面文案和正文首尾句。 */
export interface LinkCoverBrief {
  /** 3 条标题候选 */
  titles: string[]
  /** 封面主文案，尽量不超过 14 字 */
  coverLine: string
  /** 实际画进封面的多行文字，按版式顺序 */
  coverLines: LinkCoverLine[]
  /** 封面主视觉：保留原封面的多个主体和构图 */
  coverVisual: string
  /** 正文首句钩子 */
  hook: string
  /** 发布用正文段落；为空时交付物回退到 OCR 段落 */
  caption: string[]
  /** 结尾引导 */
  cta: string
  /** 最核心的 4 个发布标签，按核心度排序：系列词 / 泛词 / 2 个长尾或场景词 */
  tags: string[]
  /** 当前选中的标题下标；null 表示不选标题、沿用原标题 */
  selectedTitle: number | null
  /** 是否显示期数（badge 行）；默认关闭，关闭时 badge 仍保留在 coverLines 里作为备份 */
  includeIssue: boolean
}

export interface LinkDraft {
  id: string
  /** 用户可编辑的项目名；空时回退作品标题 */
  projectName: string
  /** 生图配置跟随项目保存，样图版本会把它算进 hash */
  generationConfig: GenerationConfig
  /** 可选的角色替换配置；启用后替代封面/金句卡生成链路 */
  roleReplace: RoleReplaceConfig
  /** 替换完成时对应的内容/配置版本，变化后旧替换结果失效 */
  roleReplaceVersion: string
  /** 交付层可选配置（固定收尾图等），不影响生成结果 */
  deliveryConfig: LinkDeliveryConfig
  platform: LinkPlatform | null
  url: string
  source: LinkSource | null
  analysis: LinkAnalysis | null
  /** 逐图 OCR 和结构化结果，持久化时剥离 dataUrl */
  noteContent: ParsedNoteContent | null
  /** 源笔记里识别到的作者名和账号，用于过滤第三方署名 */
  authorTerms: string[]
  /** 封面文案建议，由封面节点产出 */
  coverBrief: LinkCoverBrief | null
  /** 封面建议的版本；重新生成或切换标题都会变化 */
  coverVersion: string
  /** 已确认的封面版本 */
  confirmedCoverVersion: string
  /** confirmCover 覆盖前的原封面快照，用于合并和恢复 */
  coverSource: {
    lines: string[]
    illustration: string
    /** 封面单独 OCR 成功时对应的 contentVersion，用于跳过重复调用 */
    ocrVersion?: string
  } | null
  /** OCR 完成时对应的 contentVersion */
  noteVisionVersion: string
  /** 封面自动/手动判定结果；旧项目为 null，会按新规则补判定 */
  coverDetection: LinkCoverDetection | null
  /** 封面内部版式：默认独立封面，可选上下双格；与首图/额外封面来源模式正交 */
  coverLayout?: LinkCoverLayout
  /** 内容卡全局版式：默认跟随解析，可选只用单格或上下双格 */
  contentLayout?: LinkContentLayout
  /** 封面生图提示词版本；升级后仅让旧封面样图失效并按需重置封面计划 */
  coverPromptRevision?: string
  /** 通用封面拆解规格：有原图时提取的版式/文字/人物/元素/画风清单，封面按它重绘 */
  coverSpec?: CoverSpec | null
  /** 封面人物随机种子；同 seed 复现同一组新人，换 seed 整组重排 */
  coverCastSeed?: number
  /** 计划格式版本：1=旧版一原图一页，2=旧版上下双格事实卡，3=旧版金句卡，4=清洗后一格一标题金句卡 */
  planVersion?: number
  /** 逐图生成计划，按输出槽位排序，封面固定 index 0 */
  imagePlan: LinkImagePlan[]
  /** 样图生成配置版本，配置变化会让确认失效 */
  sampleVersion: string
  confirmedSampleVersion: string
  /** 样图的文字校对结果 */
  sampleCheck: TextVerifyResult | null
  warnings: string[]
  contentVersion: string
  analysisVersion: string
  confirmedVersion: string
  /** 最近一次打开结果预览的时间；重新分析/换内容时清空 */
  previewedAt: string
  createdAt: string
  updatedAt: string
}

export type LinkJobStatus = 'queued' | 'running' | 'need_login' | 'done' | 'error' | 'canceled'

export interface LinkJobResult {
  source: LinkSource
  warnings: string[]
  fetchedAt: string
}

export interface LinkJobSnapshot {
  id: string
  platform: LinkPlatform
  url: string
  status: LinkJobStatus
  phase: string
  message: string
  error: string | null
  result: LinkJobResult | null
  createdAt: number
  updatedAt: number
}

export interface LinkHealth {
  ego: boolean
  platforms: LinkPlatform[]
}

export function platformLabel(platform: LinkPlatform | null): string {
  if (platform === 'xhs') return '小红书'
  if (platform === 'douyin') return '抖音'
  return '未知平台'
}
