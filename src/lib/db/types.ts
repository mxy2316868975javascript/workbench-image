/** IndexedDB 记录类型：用量与链接拆解。 */

import type { LinkDraft } from '../link/types'
import type { NailDraft, NailImageKind, NailImageSlot, NailMode } from '../nail/types'
import type { RedrawHistoryRecord } from '../redraw/history.ts'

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

export type LinkImageKind = 'source' | 'sample' | 'generated'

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

/** 美甲工作台项目：草稿里放规格、文案和槽位计划；图片在 nailImages。 */
export interface NailProjectRecord {
  id: string
  mode: NailMode
  name: string
  createdAt: number
  updatedAt: number
  schemaVersion: number
  draft: NailDraft
}

export interface NailImageRecord {
  id: string
  projectId: string
  slot: NailImageSlot
  kind: NailImageKind
  blob: Blob
  mime: string
  width?: number
  height?: number
}

/** 美甲款式历史账本：记录已用配方指纹，项目删除后仍保留防重。 */
export interface NailRecipeHistoryRecord {
  code: string
  batchId: string
  projectId: string
  createdAt: number
}

/** 双格重绘历史记录：任务完整草稿 + 图片所属 imageDraftId（图片仍在 linkImages）。 */
export type RedrawProjectRecord = RedrawHistoryRecord
