/** 领域类型定义 */
import type { IpTemplateId } from './ip-template'
import type { XiaoheiStructureName } from './illustration/xiaohei'

export type ImageStatus =
  | 'pending'      // 排队中
  | 'generating'   // 端点生成中（流式）
  | 'downloading'  // 下载图片字节中
  | 'done'
  | 'failed'
  | 'cancelled'

export type TaskStatus = 'running' | 'completed' | 'partial' | 'failed' | 'cancelled'

export interface GenParams {
  size: string          // 1024x1024 | 1024x1536 | 1536x1024 | auto
  quality: string       // low | medium | high | xhigh | max | auto
  background: string    // transparent | opaque | auto
  output_format: string // png | jpeg | webp
}

export interface UsageInfo {
  input_tokens: number
  output_tokens: number
  total_tokens: number
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error'

export interface LogLine {
  t: number
  level: LogLevel
  imageId?: string // 属于哪张图（可缺省=全局）
  text: string
}

export interface ImageRecord {
  id: string
  taskId: string
  prompt: string
  params: GenParams
  status: ImageStatus
  progress: number       // 0-100
  phase: string          // 展示用阶段文案
  model?: string         // 生成时使用的模型快照（用于预估与复现）
  isEdit?: boolean       // 图生图（带参考图）
  blob?: Blob
  thumbBlob?: Blob
  mime?: string
  width?: number
  height?: number
  revisedPrompt?: string
  remoteUrl?: string     // 端点返回的临时 URL（仅日志参考，不作为存储）
  error?: string
  usage?: UsageInfo
  durationMs?: number
  retryCount: number
  createdAt: number
  doneAt?: number
  logs: LogLine[]
}

export interface TaskRecord {
  id: string
  prompt: string
  params: GenParams
  count: number
  status: TaskStatus
  createdAt: number
  finishedAt?: number
  imageIds: string[]
  model?: string         // 提交时的模型快照，历史复现与耗时预估使用
  refImages?: Blob[]     // 图生图参考图（任务级共享，原图存 IndexedDB）
  /** 任务来源：反推重绘、正文配图等模块用来在历史里区分 */
  origin?: 'reverse' | 'illustration' | 'ip' | 'garment'
  reverseItemId?: string
  /** 个人 IP 工坊：任务归属的 IP 项目 */
  ipId?: string
  /** 正文配图项目与镜头映射 */
  illustrationProjectId?: string
  illustrationShotId?: string
  /** 服装拆解：任务归属的项目、部件与改款 */
  garmentProjectId?: string
  garmentPartId?: string
  garmentVariantId?: string
  /** 正文配图需要 16:9 输出；生成后在 runner 层补白 */
  outputAspect?: '16:9'
}

/** 提交任务时附带的来源与正文配图映射。 */
export interface TaskSubmissionMeta {
  origin?: TaskRecord['origin']
  reverseItemId?: string
  illustrationProjectId?: string
  illustrationShotId?: string
  outputAspect?: TaskRecord['outputAspect']
  ipId?: string
  garmentProjectId?: string
  garmentPartId?: string
  garmentVariantId?: string
}

export interface Settings {
  baseUrl: string
  apiKey: string
  model: string
  concurrency: number
  autoRetry: boolean
  defaultParams: GenParams
}

export interface StorageUsage {
  usage: number
  quota: number
}

/* ---------------- 输入草稿与耗时估算 ---------------- */

/** 左栏生成面板的草稿：文字/参数同步存 localStorage，参考图 Blob 存 IndexedDB */
export interface ComposerDraft {
  version: 1
  prompt: string
  params: GenParams
  count: number
  refImages: Blob[]
  source?: { templateId?: string; templateName?: string }
  updatedAt: number
}

export interface DurationEstimate {
  minSec: number
  maxSec: number
  label: string
}

/* ---------------- 提示词模板 ---------------- */

export type TemplateFieldType = 'text' | 'textarea' | 'select'

export interface TemplateField {
  key: string
  label: string
  type: TemplateFieldType
  placeholder?: string
  /** select 选项：纯字符串或 {value,label} 形态 */
  options?: string[] | { value: string; label: string }[]
  required?: boolean
}

/** 自定义模板（存 IndexedDB）：正文用 {{key}} 占位，按字段替换 */
export interface CustomTemplate {
  id: string
  name: string
  description: string
  fields: TemplateField[]
  body: string
  builtin: false
  createdAt: number
}

/** 内置模板（代码定义）：build 逻辑化组装 Prompt，并联动生成参数；fields 可按已填值动态变化 */
export interface BuiltinTemplate {
  id: string
  name: string
  description: string
  builtin: true
  /** 使用说明（显示在对话框底部，可按已填值动态变化） */
  note?: string | ((values: Record<string, string>) => string)
  fields: TemplateField[] | ((values: Record<string, string>) => TemplateField[])
  build: (values: Record<string, string>) => { prompt: string; params?: Partial<GenParams> }
}

export type AnyTemplate = BuiltinTemplate | CustomTemplate

export const DEFAULT_PARAMS: GenParams = {
  size: '1024x1024',
  quality: 'high',
  background: 'auto',
  output_format: 'png',
}

export const SIZE_OPTIONS = [
  { value: '1024x1024', label: '方形 1024×1024' },
  { value: '1024x1536', label: '竖版 1024×1536' },
  { value: '1536x1024', label: '横版 1536×1024' },
  { value: 'auto', label: '自动' },
]

export const QUALITY_OPTIONS = [
  { value: 'low', label: '低（快）' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'xhigh', label: '超高' },
  { value: 'max', label: '最高（慢）' },
  { value: 'auto', label: '自动' },
]

export const BACKGROUND_OPTIONS = [
  { value: 'auto', label: '自动' },
  { value: 'transparent', label: '透明（需 png/webp）' },
  { value: 'opaque', label: '不透明' },
]

export const FORMAT_OPTIONS = [
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WebP' },
  { value: 'jpeg', label: 'JPEG' },
]

/* ---------------- 反推重绘 ---------------- */

/** 反推提示词使用的视觉模型端点，与生图/漫画文本端点解耦 */
export interface VisionSettings {
  visionBaseUrl: string
  visionApiKey: string
  visionModel: string
}

export const DEFAULT_VISION_SETTINGS: VisionSettings = {
  visionBaseUrl: import.meta.env.VITE_VISION_BASE_URL || '/api/relay-vision/v1',
  visionApiKey: import.meta.env.DEV ? (import.meta.env.VITE_VISION_API_KEY ?? '') : '',
  visionModel: import.meta.env.VITE_VISION_MODEL || '',
}

/** 反推结果里的结构化分析；prompt 是最终可编辑的生图 Prompt */
export interface ReverseAnalysis {
  /** 3–5 个决定画面相似度的视觉锚点，按重要性排序 */
  anchors: string[]
  subject: string
  style: string
  composition: string
  /** 镜头语言：焦段、视角、景深 */
  lens: string
  /** 空间层次：前景/中景/背景与遮挡关系 */
  depth: string
  lighting: string
  color: string
  /** 材质与质感 */
  texture: string
  /** 情绪与氛围 */
  mood: string
  /** 后期与成片风格 */
  postprocess: string
  text: string
  negative: string
}

export type ReverseItemStatus = 'uploaded' | 'reversing' | 'ready' | 'failed'

export interface ReverseItem {
  id: string
  position: number
  sourceBlob: Blob
  sourceThumb: Blob
  prompt: string
  analysis?: ReverseAnalysis
  status: ReverseItemStatus
  error?: string
  warning?: string
  /** 最近一次重绘任务；结果仍在主 tasks/images 里 */
  taskId?: string
  resultImageIds?: string[]
  createdAt: number
  updatedAt: number
}

/** 原创 IP：只用 AI 生成角色设定表，不接收上传；作为组图画面主角 */
export type ReverseIpStatus = 'draft' | 'ready' | 'failed'

export interface ReverseIpCharacter {
  id: string
  name: string
  /** 一句话身份 / 物种 / 气质 */
  brief: string
  /** 脸、发型、体型、标志性特征 */
  appearance: string
  /** 服装、配饰 */
  outfit: string
  /** 主色与点缀色 */
  colors: string
  personality: string
  /** 生成设定表时参考的画风；可留空 */
  styleNote?: string
  /** 由内置模板创建时记录模板 id；身份与画风以模板锁为准 */
  templateId?: IpTemplateId
  /** AI 生成的角色设定表，作为组图角色一致性的参考图 */
  sheetBlob?: Blob
  sheetMime?: string
  /** 正在生成设定表的主 store 任务 */
  sheetTaskId?: string
  status: ReverseIpStatus
  error?: string
  createdAt: number
  updatedAt: number
}

export type ImageReverseStatus = 'uploaded' | 'reversing' | 'ready' | 'failed'

/** 独立「图片反推」模块的单张图片；不进入组图项目 */
export interface ImageReverseItem {
  id: string
  sourceBlob: Blob
  sourceThumb: Blob
  prompt: string
  analysis?: ReverseAnalysis
  status: ImageReverseStatus
  error?: string
  warning?: string
  createdAt: number
  updatedAt: number
}

/** 独立图片反推的本地草稿：只保留当前列表，刷新后恢复 */
export interface ImageReverseDraft {
  version: 1
  items: ImageReverseItem[]
  updatedAt: number
}

/** 组图策划里的一段正文，一段对应后续一张配图 */
export interface ReverseArticleSection {
  id: string
  title: string
  text: string
  /** 中文画面提示，给用户检查图文是否对应 */
  imageHint: string
  /** 图上中文短句，由模型直接画进图里；必须基于这一段正文 */
  imageText: string
  /** 英文单幅画面描述，直接进入生图 Prompt；必须基于这一段正文 */
  imagePrompt: string
  /** 最近一次组图生成任务；结果仍在主 tasks/images 里 */
  taskId?: string
}

/** 关键词改写后的完整方案；和原文风格总结分开保存，互不覆盖 */
export interface ReverseGroupPlan {
  keywords: string
  title: string
  article: string
  sections: ReverseArticleSection[]
  /** 生图时使用的纯风格 Prompt 快照（来自项目 sharedPrompt） */
  groupPrompt: string
  /** 图上系列标题，显示在每张图顶部；不带书名号 */
  imageSeriesTitle?: string
  /** 新链路版本：3 表示两阶段生成、含 imagePrompt 和图上文案 */
  promptVersion?: number
  /** 画面方案生成时选中的原创 IP */
  ipId?: string
  /** 正文/分段最近一次修改时间；晚于 visualsGeneratedAt 时画面方案过期 */
  articleUpdatedAt?: number
  /** 画面方案最近一次生成时间 */
  visualsGeneratedAt?: number
  /** 最近一次组图生成使用的参数 */
  generationParams?: GenParams
  /** xiaohei：生成文章后转到正文配图；缺省为旧版组图 */
  outputMode?: 'xiaohei'
  /** 已交接的正文配图项目 */
  illustrationProjectId?: string
  createdAt: number
  updatedAt: number
}

/** 小红书/本地导入的来源信息，用于项目命名和页头识别 */
export interface ReverseSourceNote {
  title: string
  author: string
  url: string
  /** 笔记正文；只做文案风格参考，不直接作为最终文章 */
  desc?: string
}

/** 单项目自动保存：一组原图 + 整组原文风格总结 + 关键词组图策划 + 重绘参数 */
export interface ReverseProject {
  version: 1
  id: string
  name: string
  items: ReverseItem[]
  params: GenParams
  /** 整组一起反推得到的纯视觉风格 Prompt；不写入每张图的 prompt */
  sharedPrompt?: string
  /** 2 表示新链路：sharedPrompt 只含画风，不含原角色/场景；旧项目需重新一起反推 */
  stylePromptVersion?: number
  sharedAnalysis?: ReverseAnalysis
  /** 当前项目选中的原创 IP；IP 库本身是全局的 */
  selectedIpId?: string
  /** 原文文案风格总结，用于关键词改写 */
  articleStyle?: string
  /** 从图中转录的原文，作为同风格文章的参考样本 */
  sourceText?: string
  /** 整组反推建议的配图数量 */
  suggestedSections?: number
  /** 原文风格最近一次更新时间，用于判断组图策划是否过期 */
  styleUpdatedAt?: number
  /** 关键词改写后的文章、分段和新组图 Prompt */
  groupPlan?: ReverseGroupPlan
  /** 来源笔记信息；从小红书导入时自动写入 */
  sourceNote?: ReverseSourceNote
  createdAt: number
  updatedAt: number
}

/* ---------------- 正文配图（严格复刻 ian-xiaohei-illustrations） ---------------- */

/** 上游 shot list 的 7 个字段；composition 不属于 shot list。 */
export interface IllustrationShot {
  id: string
  /** 放在第几段后；0 表示开头 */
  afterParagraph: number
  theme: string
  coreIdea: string
  structure: XiaoheiStructureName
  /** 小黑在图里做什么 */
  characterAction: string
  elements: string[]
  labels: string[]
  /** 第 3 步「发明构图」生成；可编辑 */
  composition?: string
  /** 本次提交时的最终 Prompt 快照 */
  promptSnapshot?: string
  taskId?: string
  generatedAt?: number
  updatedAt: number
  qa?: IllustrationQa
  /** 用户在第 4 步人工确认通过 */
  manualApproved?: boolean
  /** 成品模板；旧项目缺省 legacy，仍导出原图 */
  template?: 'caption-v1' | 'legacy'
}

export interface IllustrationQaIssue {
  code: 'must-pass' | 'failure-signal' | 'other'
  /** 原样引用 QA 清单条目 */
  item: string
  severity: 'blocker' | 'warn' | 'info'
  message: string
  evidence?: string
}

export interface IllustrationQaFix {
  type: 'edit-remove-title' | 'edit-strengthen-character' | 'regenerate' | 'none'
  instruction: string
}

export interface IllustrationQa {
  verdict: 'pass' | 'warn' | 'fail'
  issues: IllustrationQaIssue[]
  fix?: IllustrationQaFix
  checkedAt: number
  model: string
  /** taskId:imageId；换图后旧 QA 自动失效 */
  imageKey: string
}

/** 项目内的 IP 快照，保证备份/换浏览器后仍可复现。 */
export interface IllustrationIpSnapshot {
  mode: 'xiaohei' | 'custom'
  id?: string
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  /** 内置 IP 模板；有模板时 Prompt 直接注入模板锁 */
  templateId?: IpTemplateId
  sheetBlob?: Blob
  sheetMime?: string
}

/** 配图项目的来源信息；只做展示和风格参考，不进入最终 Prompt。 */
export interface IllustrationSource {
  kind: 'xhs' | 'reverse'
  title?: string
  author?: string
  url?: string
  /** 小红书笔记正文；只做文案风格参考 */
  caption?: string
  /** 原文文案风格总结 */
  articleStyle?: string
  /** 只影响 shot list 选题/结构，不进入最终生图 Prompt */
  styleBrief?: string
  /** 上游反推项目 id；用于检测上游文章是否已更新 */
  planId?: string
  /** 创建配图项目时的文章签名；与上游不一致时提示同步 */
  planSignature?: string
}

/** 参数化线稿零件；坐标为整页绝对坐标，y 表示落地点。 */
export interface DoodlePart {
  kind: string
  /** ground 等不进模型的零件可以省略 x */
  x?: number
  y: number
  s?: number
  eyes?: 'dot' | 'closed' | 'wide'
  arm?: 'down' | 'up' | 'front'
  tail?: 'curl' | 'down'
  mouth?: boolean
  scarf?: boolean
  mark?: boolean
  steam?: boolean
  dots?: number
  empty?: boolean
  cx?: number
  rx?: number
  w?: number
  /** kind=img 时使用；data URL 或 blob URL */
  src?: string
}

/** 双格页面的一格：图上文案 + 一张无字插画。古风双格使用。 */
export interface ComicCell {
  line: string
  /** 交给生图模型的画面描述 */
  visual: string
  /** AI 无字插画任务 */
  taskId?: string
  generatedAt?: number
  updatedAt: number
  /** 古风双格：这一页使用的句式 */
  captionMode?: 'contrast' | 'couplet'
  /** 古风双格：诗句出处或人物典故，仅用于展示和核对 */
  source?: string
}

/** 一页 = 上格 + 下格；默认 8 页正文。 */
export interface ComicPage {
  id: string
  top: ComicCell
  bottom: ComicCell
}

/** 发布层文案：标题、正文、3 大 + 3 小标签、封面页。 */
export interface IllustrationPublish {
  title: string
  body: string
  tags: string[]
  coverIndex: number
  generatedAt?: number
}

/** ADHD 卡片：一步一个动作，按 i-have-adhd 的输出规则排版。 */
export interface AdhdCard {
  id: string
  /** 下一步行动，动词开头，一句话只做一件事 */
  action: string
  /** 具体时间估计，如「约 15 分钟」 */
  timeEstimate: string
  /** 最多 5 条要点，每条一个动作或一个判断 */
  bullets: string[]
  /** 可见完成标志，如「本地能跑起来」 */
  done: string
  /** 可选无字插画的画面描述；为空时纯排版 */
  visual?: string
  taskId?: string
  generatedAt?: number
  updatedAt: number
}

/** 一组 ADHD 行动卡；默认 5 张。 */
export interface AdhdDeck {
  template: 'adhd-v1'
  cards: AdhdCard[]
  /** 整组标题 */
  title?: string
  /** 整组的一句话下一步 */
  nextAction?: string
  scriptGeneratedAt?: number
}

/** 古风双格大字模板：复用 ComicPage 的 line/visual/taskId。 */
export type ClassicCopySource = 'imitate' | 'extract'
export type ClassicCopyMode = 'mixed' | 'contrast' | 'couplet'
export type ClassicTone = 'wry' | 'gentle' | 'sharp'

export interface ClassicComic {
  template: 'classic-v1'
  pages: ComicPage[]
  publish?: IllustrationPublish
  scriptGeneratedAt?: number
  /** imitate：仿写链接句式；extract：保留原文，只拆分和配画面 */
  copySource?: ClassicCopySource
  /** imitate 模式下的句式：混合 / 古今对照 / 诗句拆句 */
  copyMode?: ClassicCopyMode
  /** 文案口吻 */
  tone?: ClassicTone
  /** 用户指定的人物，用于古今对照 */
  figures?: string[]
  /** 参考文案样本，只学句式和节奏 */
  referenceCopy?: string
  /** 场景年代：现代服装/场景、古风、或按画面描述自动判断 */
  sceneEra?: 'auto' | 'modern' | 'ancient'
}

export interface IllustrationProject {
  id: string
  title: string
  article: string
  articleUpdatedAt: number
  planGeneratedAt?: number
  shots: IllustrationShot[]
  ip: IllustrationIpSnapshot
  /** 从小红书/反推交接时的来源信息 */
  source?: IllustrationSource
  /** 古风双格大字模板；与单张/ADHD 独立，互不覆盖 */
  classic?: ClassicComic
  /** ADHD 行动卡；与单张/古风双格独立，互不覆盖 */
  adhd?: AdhdDeck
  /** 单张成品模板；旧项目缺省 legacy，仍按原图导出 */
  template?: 'single-caption-v1' | 'legacy'
  /** 发布层文案；单张和双格共用 */
  publish?: IllustrationPublish
  /** 自定义 IP 是否把设定表作为参考图；默认小黑不需要 */
  useIpReference: boolean
  autoQa: boolean
  createdAt: number
  updatedAt: number
}

/** 正文配图的文本端点；图像仍走主设置。 */
export interface IllustrationSettings {
  textBaseUrl: string
  textApiKey: string
  textModel: string
  /** 成品字体族；留空时用内置系统黑体栈 */
  fontFamily?: string
}

export const DEFAULT_ILLUSTRATION_SETTINGS: IllustrationSettings = {
  textBaseUrl: import.meta.env.VITE_TEXT_BASE_URL || '/api/relay/v1',
  textApiKey: import.meta.env.DEV ? (import.meta.env.VITE_TEXT_API_KEY ?? '') : '',
  textModel: import.meta.env.VITE_TEXT_MODEL || 'gpt-4o-mini',
}
