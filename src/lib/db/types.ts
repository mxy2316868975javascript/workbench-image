/** IndexedDB 记录类型：生成历史、用量与链接拆解。 */

import type { LinkDraft } from '../link/types'

export type GenerationSurface = 'comic' | 'character'
export type GenerationStatus = 'running' | 'done' | 'error' | 'aborted'

export interface GenerationRecord {
  id: string
  projectId: string | null
  characterId: string | null
  surface: GenerationSurface
  /** 角色为 shotId；旧版漫画记录使用 `${pageId}:${slot}` */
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
