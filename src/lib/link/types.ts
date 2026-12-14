/** 链接拆解的数据契约：服务端只返回标准化数据，客户端负责展示、分析和预览复制。 */
import type { ParsedNoteContent } from '../noteContent.ts'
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

/** 英文翻译结果：文案与每图文字行。 */
export interface LinkTranslation {
  title: string
  /** segment.id → 英文段落 */
  paragraphs: Array<{ id: string; text: string }>
  tags: string[]
  summary: string
  insights: string[]
  /** plan.index → 英文文字行 */
  imageLines: Record<number, string[]>
  /** plan.index → 英文画面描述 */
  imageIllustrations: Record<number, string>
}

export type LinkImagePlanStatus = 'idle' | 'sample' | 'generating' | 'done' | 'error'

export interface GenerationConfig {
  /** 画风补充，例如「手绘插画、牛皮纸底色」 */
  styleNote: string
  /** 是否把对应原图作为参考图传给生图模型 */
  useReference: boolean
  /** 封面是否默认带原封面做参考图；内容页仍看 useReference */
  coverUseReference: boolean
  /** 生图尺寸，默认竖版 */
  size: string
  /** 图右下角固定绘制的署名；空字符串表示不署名 */
  signature: string
}

export const DEFAULT_GENERATION_CONFIG: GenerationConfig = {
  styleNote: '',
  useReference: false,
  coverUseReference: true,
  size: '1024x1536',
  signature: '@嗨 momo',
}

/** 一张原图对应一条生成计划；index 与原图顺序一致。 */
export interface LinkImagePlan {
  index: number
  /** 原图 URL（远程），用于预览和参考图下载 */
  sourceUrl: string
  /** 文本模型整理出的画面描述 */
  illustration: string
  /** 要求画进图里的文字行 */
  textLines: string[]
  /** 生成结果，linkImages.id */
  imageId: string | null
  status: LinkImagePlanStatus
}

export type LinkCoverLineRole = 'title' | 'subtitle' | 'series' | 'badge' | 'other'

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
  /** 发布用标签：2 个泛词 + 3 个长尾 */
  tags: string[]
  /** 当前选中的标题下标 */
  selectedTitle: number
}

export interface LinkDraft {
  id: string
  /** 用户可编辑的项目名；空时回退作品标题 */
  projectName: string
  /** 生图配置跟随项目保存，样图版本会把它算进 hash */
  generationConfig: GenerationConfig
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
    /** 单独 OCR 用的封面 URL */
    ocrSourceUrl?: string
  } | null
  /** OCR 完成时对应的 contentVersion */
  noteVisionVersion: string
  /** 逐图生成计划，与 source.imageUrls 一一对应 */
  imagePlan: LinkImagePlan[]
  /** 英文生成计划，与 imagePlan 并行的一套 */
  enImagePlan: LinkImagePlan[]
  /** 英文翻译结果 */
  translation: LinkTranslation | null
  /** 翻译完成时对应的 contentVersion */
  translationVersion: string
  /** 样图生成配置版本，配置变化会让确认失效 */
  sampleVersion: string
  confirmedSampleVersion: string
  /** 英文样图版本链 */
  enSampleVersion: string
  confirmedEnSampleVersion: string
  /** 样图的文字校对结果 */
  sampleCheck: TextVerifyResult | null
  /** 英文样图的文字校对结果 */
  enSampleCheck: TextVerifyResult | null
  warnings: string[]
  contentVersion: string
  analysisVersion: string
  confirmedVersion: string
  /** 最近一次打开结果预览的时间；重新分析/换内容时清空 */
  previewedAt: string
  /** 最近一次打开英文结果预览的时间 */
  enPreviewedAt: string
  createdAt: string
  updatedAt: string
}

export interface LinkJobProgress {
  done: number
  total: number
}

export type LinkJobStatus = 'queued' | 'running' | 'need_login' | 'done' | 'error' | 'canceled'

export interface LinkJobResult {
  platform: LinkPlatform
  url: string
  resolvedUrl: string
  contentId: string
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
  progress: LinkJobProgress | null
  message: string
  warnings: string[]
  error: string | null
  result: LinkJobResult | null
  createdAt: number
  updatedAt: number
}

export interface LinkHealth {
  ego: boolean
  platforms: LinkPlatform[]
}

export interface LinkJobOptions {
  /** true 时跳过后端 10 分钟结果缓存，强制重新抓取 */
  force?: boolean
}

export function platformLabel(platform: LinkPlatform | null): string {
  if (platform === 'xhs') return '小红书'
  if (platform === 'douyin') return '抖音'
  return '未知平台'
}
