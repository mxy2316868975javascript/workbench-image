/** IndexedDB 记录类型：用量与链接拆解。 */

import type { LinkDraft } from '../link/types'

export interface UsageBucket {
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
}
