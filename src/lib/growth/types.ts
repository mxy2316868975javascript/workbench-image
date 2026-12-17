/** 内容增长工作流的数据契约：draft 是唯一业务数据源，节点状态由模型推导。 */
import type { TextVerifyResult } from '../link/text-compare.ts'

export type GrowthLanguage = 'en' | 'zh'

export interface GrowthNicheBrief {
  niche: string
  audience: string
  /** 3-5 个内容支柱 */
  pillars: string[]
  /** 搜索与标签关键词 */
  keywords: string[]
  positioning: string
}

export interface GrowthAccountPlan {
  displayName: string
  username: string
  bio: string
  logoPrompt: string
}

export interface GrowthReferenceAnalysis {
  hook: string
  painPoint: string
  structure: string[]
  cta: string
  whyViral: string[]
}

/** 一条手动录入的对标爆款：只存用户粘贴的文本和备注，不抓取平台。 */
export interface GrowthReference {
  id: string
  text: string
  url: string
  note: string
  analysis: GrowthReferenceAnalysis | null
}

export type GrowthImageStatus = 'idle' | 'generating' | 'done' | 'error'

export interface GrowthPost {
  id: string
  referenceId: string | null
  hook: string
  caption: string
  tags: string[]
  cta: string
  /** 画面/插画方向，最终提示词会叠加图上文案和知识卡版式 */
  imagePrompt: string
  /** 图上主标题 */
  imageTitle: string
  /** 图上副标题 */
  imageSubtitle: string
  /** 图上知识要点（3-5 条） */
  imagePoints: string[]
  imageId: string | null
  imageStatus: GrowthImageStatus
  imageError: string | null
  /** 生成图文字校对结果；null 表示未校对或校对请求失败 */
  imageCheck: TextVerifyResult | null
  /** 生成时对应的内容版本；和当前版本不一致表示已过期 */
  contentVersion: string
}

export interface GrowthScheduleItem {
  postId: string
  /** 第几天，从 1 开始 */
  day: number
  /** HH:mm */
  time: string
}

export interface GrowthMaintenanceReply {
  scenario: string
  reply: string
}

export interface GrowthMaintenancePlan {
  replies: GrowthMaintenanceReply[]
  checklist: string[]
}

export type GrowthMonetizationKind = 'digital' | 'affiliate' | 'brand'

export const GROWTH_MONETIZATION_KINDS: readonly GrowthMonetizationKind[] = ['digital', 'affiliate', 'brand']

export interface GrowthMonetizationOption {
  kind: GrowthMonetizationKind
  title: string
  firstStep: string
  notes: string
}

export interface GrowthMonetizationPlan {
  options: GrowthMonetizationOption[]
  selectedKind: GrowthMonetizationKind | null
}

export interface GrowthDraft {
  id: string
  title: string
  schemaVersion: number
  createdAt: number
  updatedAt: number
  language: GrowthLanguage
  nicheInput: string
  nicheBrief: GrowthNicheBrief | null
  /** 生成 nicheBrief 时对应的输入版本 */
  nicheVersion: string
  nicheConfirmedVersion: string
  account: GrowthAccountPlan | null
  /** 生成 account 时对应的上游版本 */
  accountVersion: string
  accountConfirmedVersion: string
  logoImageId: string | null
  logoStatus: GrowthImageStatus
  logoError: string | null
  references: GrowthReference[]
  researchSummary: string[]
  /** 生成 researchSummary 时对应的对标版本 */
  researchVersion: string
  researchConfirmedVersion: string
  /** 目标生成条数 */
  postCount: number
  posts: GrowthPost[]
  /** 已确认的内容版本 */
  confirmedContentVersion: string
  startDate: string
  schedule: GrowthScheduleItem[]
  maintenance: GrowthMaintenancePlan | null
  maintenanceVersion: string
  monetization: GrowthMonetizationPlan | null
  monetizationVersion: string
}

export const GROWTH_SCHEMA_VERSION = 1

export function growthKindLabel(kind: GrowthMonetizationKind): string {
  if (kind === 'digital') return '数字产品'
  if (kind === 'affiliate') return '联盟佣金'
  return '品牌喊话'
}

export function growthLanguageLabel(language: GrowthLanguage): string {
  return language === 'en' ? 'English' : '中文'
}

/** 本地日期 YYYY-MM-DD，避免 toISOString 的时区偏移。 */
export function localDateIso(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 新项目默认草稿：默认英文，排期起始日为今天。 */
export function createGrowthDraft(): GrowthDraft {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    title: '',
    schemaVersion: GROWTH_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    language: 'en',
    nicheInput: '',
    nicheBrief: null,
    nicheVersion: '',
    nicheConfirmedVersion: '',
    account: null,
    accountVersion: '',
    accountConfirmedVersion: '',
    logoImageId: null,
    logoStatus: 'idle',
    logoError: null,
    references: [],
    researchSummary: [],
    researchVersion: '',
    researchConfirmedVersion: '',
    postCount: 7,
    posts: [],
    confirmedContentVersion: '',
    startDate: localDateIso(),
    schedule: [],
    maintenance: null,
    maintenanceVersion: '',
    monetization: null,
    monetizationVersion: '',
  }
}
