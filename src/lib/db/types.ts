/** IndexedDB 记录类型：用量、链接拆解与内容增长。 */

import type { GrowthDraft } from '../growth/types'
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

/** 链接拆解重新生成图：source 按原图序号，sample/generated 按计划输出槽位（封面固定 0）。 */
export interface LinkImageRecord {
  id: string
  draftId: string
  /** source 是原图序号；sample/generated 是计划输出槽位，从 0 开始 */
  index: number
  kind: LinkImageKind
  blob: Blob
  mime: string
}

/** 内容增长项目：整条草稿存在 record 里，读取时按 growth 模块规则清洗。 */
export interface GrowthProjectRecord {
  id: string
  title: string
  language: 'en' | 'zh'
  createdAt: number
  updatedAt: number
  schemaVersion: number
  draft: GrowthDraft
}

export type GrowthImageKind = 'logo' | 'post'

/** 内容增长生成图：logo 的 postId 为 null，帖子配图按 postId 覆盖。 */
export interface GrowthImageRecord {
  id: string
  projectId: string
  kind: GrowthImageKind
  postId: string | null
  blob: Blob
  mime: string
}
