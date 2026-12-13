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
  /** 生图尺寸，默认竖版 */
  size: string
}

export const DEFAULT_GENERATION_CONFIG: GenerationConfig = {
  styleNote: '',
  useReference: false,
  size: '1024x1536',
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
