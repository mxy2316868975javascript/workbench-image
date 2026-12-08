/** IndexedDB 记录类型：项目、草稿、项目图片、生成历史、任务、用量与图文内容。 */

import type { ComicDraft } from '../comic'
import type { AssetRef, ContentPost, ExportPackage, Template, WorkflowDefinition, WorkflowRun } from '../content/types'
import type { DrawParams } from '../draw/types'
import type { PerlerConfig, PerlerProjectSummary } from '../perler/types'

export type { QARecord } from '../content/types'

export interface ComicPosition {
  tab: 'flow' | 'script' | 'canvas' | 'publish'
  pageId: string
}

export interface ProjectRecord {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  coverImageId: string | null
  archived: 0 | 1
  schemaVersion: number
}

export interface ProjectDraftRecord {
  projectId: string
  draft: ComicDraft
  position: ComicPosition
  updatedAt: number
}

export type ComicImageKind = 'selected' | 'candidate' | 'reference' | 'mask' | 'export' | 'cover'

export interface ComicImageRecord {
  id: string
  projectId: string
  pageId: string | null
  /** 0/1 为分格，null 表示项目级图片（封面、参考等） */
  slot: 0 | 1 | null
  kind: ComicImageKind
  blob: Blob
  mime: string
  width: number
  height: number
  createdAt: number
  /** 生成这张图时用的参数，便于历史回放 */
  prompt?: string
  negativePrompt?: string
  seed?: number | null
  score?: number | null
}

export type GenerationSurface = 'comic' | 'character'
export type GenerationStatus = 'running' | 'done' | 'error' | 'aborted'

export interface GenerationRecord {
  id: string
  projectId: string | null
  characterId: string | null
  surface: GenerationSurface
  /** 漫画为 `${pageId}:${slot}`，角色为 shotId */
  targetId: string
  prompt: string
  negativePrompt: string
  seed: number | null
  params: Record<string, unknown>
  status: GenerationStatus
  imageIds: string[]
  score: number | null
  error: string | null
  createdAt: number
  elapsedMs: number | null
}

export type JobKind = 'character-shots' | 'comic-panels' | 'inpaint'
export type JobStatus = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'canceled'

export interface JobRecord {
  id: string
  projectId: string | null
  kind: JobKind
  payload: Record<string, unknown>
  status: JobStatus
  attempts: number
  maxAttempts: number
  createdAt: number
  updatedAt: number
  error: string | null
}

export interface UsageBucket {
  calls: number
  imageCount: number
  chatPromptTokens: number
  chatCompletionTokens: number
  /** completion 中用于 reasoning 的部分；旧记录没有该字段 */
  chatReasoningTokens: number
  imageInputTokens: number
  imageOutputTokens: number
  elapsedMs: number
}

export interface UsageDailyRecord extends UsageBucket {
  /** YYYY-MM-DD */
  date: string
  byModel: Record<string, UsageBucket>
}

/** 创作台当前会话的小 JSON 快照；原帖图片单独存 Blob，避免 base64 重复膨胀。 */
export interface LabSessionRecord {
  id: string
  schemaVersion: number
  updatedAt: number
  snapshot: unknown
}

export interface LabSessionImage {
  /** 与 note-image-${index + 1} 对齐 */
  id: string
  index: number
  blob: Blob
  mime: string
}

export interface LabSessionImageRecord {
  sessionId: string
  images: LabSessionImage[]
  updatedAt: number
}

/** 图文成品直接复用 content/types 的实体；时间戳均为 number，布尔字段用 0|1。 */
export type ContentPostRecord = ContentPost
export type ContentTemplateRecord = Template
export type ContentAssetRecord = AssetRef
export type WorkflowDefinitionRecord = WorkflowDefinition
export type WorkflowRunRecord = WorkflowRun
export type ExportPackageRecord = ExportPackage

export type ContentImageKind = 'panel' | 'candidate' | 'composed' | 'reference' | 'export'

/** 内容图片只存 Blob 和元数据；data URL 不落库。 */
export interface ContentImageRecord {
  id: string
  postId: string
  pageId: string | null
  panelId: string | null
  kind: ContentImageKind
  blob: Blob
  mime: string
  width: number
  height: number
  createdAt: number
  prompt?: string
  negativePrompt?: string
  seed?: number | null
}

/** 拼豆作品：参数和缩略图进列表，原图 Blob 单独存，避免列表查询拖大图。 */
export interface PerlerProjectRecord {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  schemaVersion: number
  config: PerlerConfig
  /** 320px 左右的小图，列表直接显示 */
  thumbDataUrl: string | null
  summary: PerlerProjectSummary | null
}

export interface PerlerSourceRecord {
  projectId: string
  /** 上传时归一化到最长边 2048 的 WebP/PNG */
  blob: Blob
  mime: string
  width: number
  height: number
  fileName: string
  updatedAt: number
}

export type DrawImageKind = 'result' | 'reference'

/** 独立生图的一次生成：参数、封面缩略图和图片 id 进列表，原图 Blob 单独存。 */
export interface DrawGenerationRecord {
  id: string
  model: string
  prompt: string
  negativePrompt: string
  seed: number | null
  params: DrawParams
  /** 360px 左右的 JPEG data URL，历史列表直接显示 */
  coverThumb: string | null
  imageIds: string[]
  referenceIds: string[]
  elapsedMs: number | null
  createdAt: number
}

/** 独立生图的图片 Blob：结果图和参考图共用一张表，用 kind 区分。 */
export interface DrawImageRecord {
  id: string
  generationId: string
  kind: DrawImageKind
  blob: Blob
  mime: string
  width: number
  height: number
  createdAt: number
}
