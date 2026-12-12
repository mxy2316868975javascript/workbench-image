/** IndexedDB 记录类型：项目、草稿、项目图片、生成历史、任务、用量与链接拆解。 */

import type { ComicDraft } from '../comic'
import type { LinkDraft } from '../link/types'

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

/** 链接拆解：一条笔记/视频一条记录，草稿里带作品信息和分析；原图只存 URL。 */
export interface LinkProjectRecord {
  id: string
  platform: 'xhs' | 'douyin' | null
  url: string
  title: string
  author: string
  createdAt: number
  updatedAt: number
  schemaVersion: number
  draft: LinkDraft
}

export type LinkImageKind = 'source' | 'sample' | 'generated' | 'sample-en' | 'generated-en'

/** 链接拆解重新生成图：一张原图对应一条，草稿只留 id。 */
export interface LinkImageRecord {
  id: string
  draftId: string
  /** 对应原图序号，从 0 开始 */
  index: number
  kind: LinkImageKind
  blob: Blob
  mime: string
  width: number
  height: number
  prompt?: string
  seed?: number | null
  createdAt: number
}
