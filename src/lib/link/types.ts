/** 链接拆解的数据契约：服务端只返回标准化数据，客户端负责展示、分析和预览复制。 */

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

export interface LinkCommentFlags {
  emojiOnly: boolean
  empty: boolean
  mentionOnly: boolean
  ad: boolean
}

export interface LinkComment {
  id: string
  parentId: string | null
  author: string
  userId: string
  content: string
  likeCount: number
  ipLocation: string
  createdAt: string
  isSub: boolean
  replyCount: number
  flags: LinkCommentFlags
}

export type LinkRawComment = Omit<LinkComment, 'flags'> & { flags?: LinkCommentFlags }

export type LinkCategoryKey =
  | 'ask'
  | 'remix'
  | 'debate'
  | 'chain'
  | 'summary'
  | 'negative'
  | 'positive'
  | 'ad'
  | 'other'

export interface LinkCategory {
  key: LinkCategoryKey
  label: string
  count: number
  examples: string[]
}

export interface LinkStats {
  visibleTotal: number
  platformTotal: number | null
  missing: number | null
  topLevel: number
  replies: number
  topIps: Array<{ name: string; count: number }>
  dateBuckets: Array<{ date: string; count: number }>
  topComments: LinkComment[]
  emojiOnly: number
  empty: number
  mentionOnly: number
  adCount: number
}

export interface LinkJokePair {
  setup: string
  punchline: string
  mechanism: string
  source: 'image' | 'caption' | 'comment'
}

export interface LinkAnalysis {
  summary: string
  jokePairs: LinkJokePair[]
  categories: LinkCategory[]
  insights: string[]
  source: 'rules' | 'llm'
  model: string
  createdAt: string
}

export interface LinkDraft {
  id: string
  platform: LinkPlatform | null
  url: string
  source: LinkSource | null
  comments: LinkComment[]
  stats: LinkStats | null
  analysis: LinkAnalysis | null
  warnings: string[]
  contentVersion: string
  analysisVersion: string
  confirmedVersion: string
  /** 最近一次打开结果预览的时间；重新分析/换内容时清空 */
  previewedAt: string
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
  comments: LinkRawComment[]
  platformTotal: number | null
  visibleTotal: number
  warnings: string[]
  fetchedAt: string
  /** 视觉分析用的 data URL，只在内存里用，不写 IndexedDB */
  imageData: string[]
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
  maxComments?: number
  includeReplies?: boolean
  /** true 时跳过后端 10 分钟结果缓存，强制重新抓取 */
  force?: boolean
}

export function platformLabel(platform: LinkPlatform | null): string {
  if (platform === 'xhs') return '小红书'
  if (platform === 'douyin') return '抖音'
  return '未知平台'
}
