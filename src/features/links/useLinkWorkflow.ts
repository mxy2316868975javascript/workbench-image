import { create } from 'zustand'
import { getCharacterImage, listCharacters } from '@/lib/characters'
import { upsertLinkHistory } from '@/lib/db/linkHistory'
import {
  deleteLegacyEnglishLinkImages,
  deleteLinkImagesByDraft,
  deleteLinkImagesByDrafts,
  deleteLinkImagesByIndexes,
  deleteLinkImagesByKinds,
  listLinkImages,
  putLinkImageDataUrl,
  replaceLinkImage,
} from '@/lib/db/linkImages'
import {
  deleteLinkProjects,
  getLinkProject,
  listLinkProjects,
  renameLinkProject,
  sanitizeLinkProject,
  saveLinkProject,
} from '@/lib/db/linkRepo'
import type { LinkProjectRecord } from '@/lib/db/types'
import { AppError, messageOf } from '@/lib/errors'
import { blobToDataUrl } from '@/lib/image-data'
import { analyzeLink, type LinkLlmInsight } from '@/lib/link/analyze'
import { cancelLinkJob, checkLinkHealth, createLinkJob, fetchLinkImage, pollLinkJob } from '@/lib/link/api'
import { collectAuthorTerms, findForeignAuthorHits, scrubAuthorText, stripAuthorLines } from '@/lib/link/author-filter'
import {
  countEpisodeFacts,
  coverLineTitleOf,
  coverTitleOf,
  editCoverLine,
  extractFacts,
  groundCoverTitles,
  isNoiseCoverLine,
  mergeCoverLines,
  preferredOriginalCoverTitle,
  sanitizeCandidateTitles,
  visibleCoverLines,
} from '@/lib/link/cover-brief'
import { deconstructCoverSpec } from '@/lib/link/cover-deconstruct'
import { classifyCoverMode, hasExternalCover } from '@/lib/link/cover-detect'
import { generateCoverFromSpec } from '@/lib/link/cover-generate'
import { type CoverSpec, resolveCoverSpecOnRun } from '@/lib/link/cover-spec'
import { buildFactCards, type FactCardDraft } from '@/lib/link/fact-cards'
import {
  buildCoverBrief,
  buildImagePlans,
  drawableImageLines,
  generateLinkImage,
  type ImagePlanDraft,
  optimizeLinkImagePrompt,
} from '@/lib/link/generate'
import { classifyImageRetryFailure } from '@/lib/link/image-retry'
import { applyImageSignature, findSignatureMentions } from '@/lib/link/image-signature'
import { analyzeLinkText, isLinkLlmConfigured } from '@/lib/link/llm'
import { outroEnabled } from '@/lib/link/outro'
import { coverStructureOf, isCardStructure, isQuoteCardStructure, quoteCardPanelCount } from '@/lib/link/page-structure'
import {
  applyAllDeliverySelection,
  coverPlanOf,
  isDeliverySelected,
  layoutCardPlans,
  layoutPlansForCoverMode,
  type PlanSeed,
  pagePlansOf,
  planRoleLabel,
  planSourceIndexes,
} from '@/lib/link/plan-layout'
import {
  isPlanComplete,
  resetPlanOutputs,
  resetPlanOutputsForRole,
  selectPlanImageRecords,
} from '@/lib/link/plan-state'
import { generateWithPolicyRetry, type LinkPromptOverrides } from '@/lib/link/policy-retry'
import {
  type LinkProjectTarget,
  linkProjectKey,
  normalizeLinkUrl,
  pickProjectWinners,
  projectKeyOfRecord,
  resolveLinkProjectTarget,
} from '@/lib/link/project-key'
import {
  cleanLinkSource,
  stripHashtags,
  XHS_DEFAULT_CONTENT_CARDS,
  XHS_PUBLISH_SPEC,
  xhsContentCardMax,
} from '@/lib/link/publish-spec'
import { generateRoleReplaceImage } from '@/lib/link/role-replace'
import { buildRoleReplacePlans, effectiveRoleReplacePrompt } from '@/lib/link/role-replace-prompt'
import {
  isRoleReplaceRetry,
  rewriteRoleReplacePrompt,
  roleReplaceFailureSummary,
} from '@/lib/link/role-replace-rewrite'
import {
  DEFAULT_CONTENT_LAYOUT,
  DEFAULT_COVER_LAYOUT,
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_GENERATION_CONFIG,
  DEFAULT_ROLE_REPLACE_CONFIG,
  type GenerationConfig,
  isRoleReplaceReady,
  type LinkContentLayout,
  type LinkCoverDetection,
  type LinkCoverLayout,
  type LinkCoverMode,
  type LinkDeliveryConfig,
  type LinkDraft,
  type LinkHealth,
  type LinkImagePlan,
  type LinkJobResult,
  type LinkJobSnapshot,
  type LinkSource,
  type RoleReplaceConfig,
  roleReplaceReferenceIds,
} from '@/lib/link/types'
import { parseLinkInput } from '@/lib/link/url'
import { findUnexpectedText, type TextVerifyResult, verifyImageText } from '@/lib/link/verify'
import {
  COVER_PROMPT_REVISION,
  computeSampleVersion,
  coverVersionOf,
  isSampleVersionStale,
  roleReplaceVersionOf,
  sampleVersionOf,
} from '@/lib/link/version'
import { parseLinkCoverImage, runLinkVision } from '@/lib/link/vision'
import type { ParsedNoteContent } from '@/lib/noteContent'
import type { ChatJsonProgress } from '@/lib/openai/json'
import { createProgressThrottle, withProgress } from '@/lib/progress-throttle'
import {
  applyDeliveryFactSelection,
  batchReadiness,
  canGenerateSingleImage,
  defaultSelectedNodeId,
  deriveLinkNodes,
  hasSampleImage,
  hasStaleAnalysis,
  hasValidSampleConfirmation,
  isConfirmed,
  isCoverConfirmed,
  isRoleReplaceComplete,
  isRoleReplaceMode,
  type LinkNodeId,
  type LinkNodeRun,
  type LinkNodeRunStatus,
  type LinkRunMap,
  missingSourceImageIndexes,
  needsCoverOcr,
  nextAutoLinkStep,
  selectedFactIdsOf,
  selectedGenerationTargets,
} from './workflow/model'

function nowIso(): string {
  return new Date().toISOString()
}

function formatSeconds(ms: number): string {
  return `${Math.max(1, Math.round(ms / 1000))}s`
}

function plansFor(draft: LinkDraft): LinkImagePlan[] {
  return draft.imagePlan
}

const CURRENT_KEY = 'workbench-link-current'

function rememberCurrent(id: string): void {
  try {
    localStorage.setItem(CURRENT_KEY, id)
  } catch {
    /* 隐私模式等场景写不了 localStorage，不阻塞流程 */
  }
}

function forgetCurrent(): void {
  try {
    localStorage.removeItem(CURRENT_KEY)
  } catch {
    /* 同上 */
  }
}

export function currentLinkDraftId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

function stripNoteContent(content: ParsedNoteContent): ParsedNoteContent {
  return { ...content, images: content.images.map((image) => ({ ...image, dataUrl: '' })) }
}

function applyPlanDraftsToSeeds(pages: PlanSeed[], drafts: ImagePlanDraft[]): PlanSeed[] {
  const bySource = new Map(drafts.map((draft) => [draft.index, draft]))
  return pages.map((page) => {
    if (page.sourceIndex === null) return page
    const draft = bySource.get(page.sourceIndex)
    return draft
      ? { ...page, illustration: draft.illustration, textLines: draft.textLines, structure: draft.structure }
      : page
  })
}

function sourcePlanSeeds(draft: LinkDraft): PlanSeed[] {
  return (draft.noteContent?.images ?? []).map((image) => ({
    sourceIndex: image.index,
    sourceUrl: draft.source?.imageUrls[image.index] ?? '',
    illustration: '',
    textLines: [],
  }))
}

function coverModeOf(draft: LinkDraft): LinkCoverMode {
  return draft.coverDetection?.mode ?? 'extra-cover'
}

function coverLayoutOf(draft: LinkDraft): LinkCoverLayout {
  return draft.coverLayout === 'two-panel' ? 'two-panel' : DEFAULT_COVER_LAYOUT
}

function contentLayoutOf(draft: LinkDraft): LinkContentLayout {
  return draft.contentLayout === 'single' || draft.contentLayout === 'double'
    ? draft.contentLayout
    : DEFAULT_CONTENT_LAYOUT
}

function originalCoverTitleOf(source: Pick<LinkSource, 'title' | 'caption' | 'tags'> | null | undefined): string {
  if (!source) return ''
  const cleaned = cleanLinkSource({
    title: source.title ?? '',
    caption: source.caption ?? '',
    tags: source.tags,
  }).title
  return Array.from(cleaned).slice(0, XHS_PUBLISH_SPEC.titleMax).join('')
}

function isQuoteCardDraft(draft: LinkDraft): boolean {
  return (draft.planVersion ?? 1) >= 4
}

function isLegacyCardDraft(draft: LinkDraft): boolean {
  if (isQuoteCardDraft(draft)) return false
  const version = draft.planVersion ?? 1
  return (
    version === 2 ||
    version === 3 ||
    draft.imagePlan.some((plan) => isQuoteCardStructure(plan.structure) || isCardStructure(plan.structure))
  )
}

function isCardDraft(draft: LinkDraft): boolean {
  return isQuoteCardDraft(draft) || isLegacyCardDraft(draft)
}

function cardSeedOfDraft(draft: LinkDraft, card: FactCardDraft, position = 0): PlanSeed {
  return {
    sourceIndex: card.sourceIndex,
    sourceUrl: card.sourceIndex === null ? '' : (draft.source?.imageUrls[card.sourceIndex] ?? ''),
    illustration: card.illustration,
    textLines: card.textLines,
    structure: card.structure,
    // 默认只勾选前 3 张内容卡片看效果；其余卡片可在批量节点勾选，最多 17 张。
    deliverySelected: position < XHS_DEFAULT_CONTENT_CARDS,
  }
}

function cardSeedsOfDraft(draft: LinkDraft, cards: FactCardDraft[]): PlanSeed[] {
  return cards.map((card, position) => cardSeedOfDraft(draft, card, position))
}

function externalCoverUrl(draft: LinkDraft): string {
  return draft.source && hasExternalCover(draft.source) ? draft.source.coverUrl : ''
}

function nextCoverCastSeed(previous?: number): number {
  let next = Math.floor(Math.random() * 0x7ffffffe) + 1
  if (next === previous) next = next >= 0x7ffffffe ? 1 : next + 1
  return next
}

function coverSourceIndexFallback(draft: LinkDraft): number | null {
  return coverModeOf(draft) === 'first-image-cover' ? 0 : null
}

/** 读取原封面 data URL，仅用于封面拆解；生成阶段不会使用原图。 */
async function loadOriginalCoverDataUrl(
  draft: LinkDraft,
  images: Array<string | undefined>,
  signal?: AbortSignal,
): Promise<string | null> {
  const coverPlan = coverPlanOf(draft.imagePlan)
  const sourceIndex = coverPlan?.sourceIndex ?? coverSourceIndexFallback(draft)
  if (sourceIndex !== null && sourceIndex !== undefined) {
    const cached = images[sourceIndex]
    if (cached) return cached
    const url = draft.source?.imageUrls[sourceIndex]
    if (url) {
      try {
        return await blobToDataUrl(await fetchLinkImage(url, signal))
      } catch {
        /* 失败时继续尝试平台独立封面 */
      }
    }
  }
  const coverUrl = externalCoverUrl(draft)
  if (!coverUrl) return null
  try {
    return await blobToDataUrl(await fetchLinkImage(coverUrl, signal))
  } catch {
    return null
  }
}

function planCoverSeed(draft: LinkDraft, cover?: Partial<PlanSeed> | null): Partial<PlanSeed> {
  return {
    sourceUrl: externalCoverUrl(draft),
    illustration: '',
    textLines: [],
    ...cover,
  }
}

function layoutDraftPlans(draft: LinkDraft, pages: PlanSeed[], cover?: Partial<PlanSeed> | null): LinkImagePlan[] {
  const mode = coverModeOf(draft)
  return layoutPlansForCoverMode({
    mode,
    pages,
    cover: mode === 'extra-cover' ? planCoverSeed(draft, cover) : cover,
  })
}

/** 旧数据或解析异常导致 imagePlan 丢失时，用已解析的图片补回基础计划，避免出图只剩 0 张。 */
function plansFromNoteContent(draft: LinkDraft): LinkImagePlan[] {
  return layoutDraftPlans(draft, sourcePlanSeeds(draft))
}

/** 金句卡草稿计划丢失时只补封面槽位，内容页交给 ensureImagePlans 重新规划，避免留下没有版式结构的旧式内容页。 */
function quoteCardCoverPlans(draft: LinkDraft): LinkImagePlan[] {
  const mode = coverModeOf(draft)
  return layoutCardPlans({
    mode,
    cards: [],
    cover: {
      sourceUrl: mode === 'first-image-cover' ? (draft.source?.imageUrls[0] ?? '') : externalCoverUrl(draft),
      illustration: '',
      textLines: [],
    },
  })
}

function fallbackPlansFor(draft: LinkDraft): LinkImagePlan[] {
  return isQuoteCardDraft(draft) ? quoteCardCoverPlans(draft) : plansFromNoteContent(draft)
}

function sameStructure(left: LinkImagePlan['structure'], right: LinkImagePlan['structure']): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
}

function coverReferenceUrlOf(draft: LinkDraft): string {
  return externalCoverUrl(draft)
}

function seedOfPlan(plan: LinkImagePlan): PlanSeed {
  return {
    sourceIndex: plan.sourceIndex,
    sourceUrl: plan.sourceUrl,
    illustration: plan.illustration,
    textLines: plan.textLines.slice(),
    structure: plan.structure,
    deliverySelected: plan.deliverySelected,
    imageId: plan.imageId,
    status: plan.status,
  }
}

async function rebuildContentSeedsFromNote(
  draft: LinkDraft,
  signal?: AbortSignal,
): Promise<{ seeds: PlanSeed[]; warning: string | null }> {
  const base = sourcePlanSeeds(draft)
  if (!draft.source || !draft.noteContent || draft.noteContent.images.length === 0) {
    return { seeds: base, warning: null }
  }
  try {
    const drafts = await buildImagePlans({
      source: draft.source,
      images: draft.noteContent.images,
      authorTerms: draft.authorTerms,
      signal,
    })
    return { seeds: applyPlanDraftsToSeeds(base, drafts), warning: null }
  } catch (error) {
    if (isAbort(error) || signal?.aborted) throw error
    const fallback = draft.noteContent.images.map((image) => ({
      sourceIndex: image.index,
      sourceUrl: draft.source?.imageUrls[image.index] ?? '',
      illustration: image.description || '',
      textLines: image.textBlocks.map((block) => block.text).filter(Boolean),
    }))
    return {
      seeds: fallback,
      warning: `内容页结构重建失败，稍后生成时会自动重试：${messageOf(error)}`,
    }
  }
}

function planSeedsBySource(plans: LinkImagePlan[]): PlanSeed[] {
  const bySource = new Map<number, PlanSeed>()
  for (const plan of plans) {
    if (plan.sourceIndex === null) continue
    bySource.set(plan.sourceIndex, seedOfPlan(plan))
  }
  return [...bySource.values()].sort((left, right) => (left.sourceIndex ?? 0) - (right.sourceIndex ?? 0))
}

function normalizePlanList(plans: LinkImagePlan[], mode: LinkCoverMode): LinkImagePlan[] {
  if (plans.length === 0) return plans
  if (mode === 'first-image-cover') {
    const pages = planSeedsBySource(plans)
    if (pages.length === 0) return plans
    return layoutPlansForCoverMode({ mode, pages })
  }
  const pages = pagePlansOf(plans)
    .filter((plan) => plan.sourceIndex !== null)
    .map(seedOfPlan)
  const cover = coverPlanOf(plans)
  return layoutPlansForCoverMode({
    mode,
    pages,
    cover: cover ? seedOfPlan(cover) : null,
  })
}

function normalizeExistingCoverLayout(draft: LinkDraft): LinkDraft {
  if (isCardDraft(draft)) return draft
  const mode = coverModeOf(draft)
  const normalizedPlans = normalizePlanList(draft.imagePlan, mode)
  if (JSON.stringify(normalizedPlans) === JSON.stringify(draft.imagePlan)) return draft
  return { ...draft, imagePlan: normalizedPlans }
}

async function migrateCoverDraft(raw: LinkDraft): Promise<{
  draft: LinkDraft
  changed: boolean
  notice: string | null
}> {
  if (isCardDraft(raw)) return { draft: raw, changed: false, notice: null }
  if (raw.coverDetection && raw.coverDetection.contentVersion === raw.contentVersion) {
    const normalized = normalizeExistingCoverLayout(raw)
    return { draft: normalized, changed: normalized !== raw, notice: null }
  }
  if (!raw.source || !raw.noteContent || raw.noteContent.images.length === 0) {
    return { draft: raw, changed: false, notice: null }
  }
  const detected = await classifyCoverMode({
    source: raw.source,
    images: raw.noteContent.images,
  })
  const coverDetection: LinkCoverDetection = {
    mode: detected.mode,
    source: 'auto',
    reason: detected.reason,
    ...(detected.confidence > 0 ? { confidence: detected.confidence } : {}),
    contentVersion: raw.contentVersion,
  }
  if (detected.mode === 'first-image-cover') {
    let draft: LinkDraft = { ...raw, coverDetection }
    if (draft.imagePlan.length === 0) {
      const rebuilt = await rebuildContentSeedsFromNote(raw)
      draft = {
        ...draft,
        imagePlan: layoutPlansForCoverMode({ mode: 'first-image-cover', pages: rebuilt.seeds }),
      }
    }
    const normalized = normalizeExistingCoverLayout(draft)
    const warnings = detected.warning
      ? [...new Set([...normalized.warnings, detected.warning])].slice(0, 20)
      : normalized.warnings
    return {
      draft: { ...normalized, warnings },
      changed: true,
      notice: null,
    }
  }
  const rebuilt = await rebuildContentSeedsFromNote(raw)
  const external = externalCoverUrl(raw)
  const plans = layoutPlansForCoverMode({
    mode: 'extra-cover',
    pages: rebuilt.seeds,
    cover: { sourceUrl: external, illustration: '', textLines: [] },
  })
  const keepPlatformCoverSource =
    hasExternalCover(raw.source) && raw.coverSource?.ocrVersion === raw.contentVersion ? raw.coverSource : null
  const warnings = [
    ...new Set([
      ...raw.warnings,
      ...(detected.warning ? [detected.warning] : []),
      ...(rebuilt.warning ? [rebuilt.warning] : []),
    ]),
  ].slice(0, 20)
  const next: LinkDraft = {
    ...raw,
    coverDetection,
    coverBrief: null,
    coverVersion: '',
    confirmedCoverVersion: '',
    coverSource: keepPlatformCoverSource,
    coverSpec: null,
    imagePlan: plans,
    sampleVersion: '',
    confirmedSampleVersion: '',
    sampleCheck: null,
    previewedAt: '',
    warnings,
  }
  await deleteLinkImagesByKinds(raw.id, ['sample', 'generated'])
  await deleteLegacyEnglishLinkImages(raw.id)
  return {
    draft: next,
    changed: true,
    notice: '已自动检测：首图是内容页，已保留全部原图并新增封面，请重新确认封面和样图',
  }
}

/**
 * 修复旧版确认封面留下的分格结构：封面文字行已替换但 structure 还是原封面分格，
 * 刷新清洗后样图版本哈希变化，导致重生成/批量误报“样图与当前配置不一致”。
 */
function normalizeCoverPlanStructures(draft: LinkDraft): LinkDraft {
  if (isRoleReplaceMode(draft) || !isCoverConfirmed(draft)) return draft
  const legacy = !isQuoteCardDraft(draft)
  let changed = false
  const imagePlan = draft.imagePlan.map((plan) => {
    if (plan.role !== 'cover') return plan
    const structure = coverStructureOf(plan.textLines, coverLayoutOf(draft), legacy)
    if (sameStructure(plan.structure, structure)) return plan
    changed = true
    return { ...plan, structure }
  })
  if (!changed) return draft
  let next: LinkDraft = { ...draft, imagePlan }
  if (draft.sampleVersion) {
    const version = computeSampleVersion(next)
    if (version) {
      if (draft.confirmedSampleVersion === draft.sampleVersion) next = { ...next, confirmedSampleVersion: version }
      next = { ...next, sampleVersion: version }
    }
  }
  return next
}

export function createEmptyLinkDraft(): LinkDraft {
  const now = nowIso()
  return {
    id: crypto.randomUUID(),
    projectName: '',
    generationConfig: { ...DEFAULT_GENERATION_CONFIG },
    roleReplace: { ...DEFAULT_ROLE_REPLACE_CONFIG },
    roleReplaceVersion: '',
    deliveryConfig: { ...DEFAULT_DELIVERY_CONFIG },
    platform: null,
    url: '',
    source: null,
    analysis: null,
    noteContent: null,
    authorTerms: [],
    coverBrief: null,
    coverVersion: '',
    confirmedCoverVersion: '',
    coverSource: null,
    coverSpec: null,
    coverDetection: null,
    coverLayout: DEFAULT_COVER_LAYOUT,
    contentLayout: DEFAULT_CONTENT_LAYOUT,
    coverPromptRevision: COVER_PROMPT_REVISION,
    planVersion: 4,
    noteVisionVersion: '',
    imagePlan: [],
    sampleVersion: '',
    confirmedSampleVersion: '',
    sampleCheck: null,
    warnings: [],
    contentVersion: '',
    analysisVersion: '',
    confirmedVersion: '',
    previewedAt: '',
    createdAt: now,
    updatedAt: now,
  }
}

function draftForFetch(
  target: { id: string; createdAt: string; projectName: string },
  parsed: { url: string; platform: LinkDraft['platform'] },
): LinkDraft {
  const base = createEmptyLinkDraft()
  return {
    ...base,
    id: target.id,
    projectName: target.projectName,
    url: parsed.url,
    platform: parsed.platform,
    createdAt: target.createdAt,
    updatedAt: nowIso(),
  }
}

function runEntry(status: LinkNodeRunStatus, substep: string | null, extra: Partial<LinkNodeRun> = {}): LinkNodeRun {
  return {
    status,
    substep,
    done: extra.done ?? null,
    total: extra.total ?? null,
    detail: extra.detail ?? null,
    error: extra.error ?? null,
    startedAt: extra.startedAt ?? Date.now(),
  }
}

function doneRun(substep: string | null): LinkNodeRun {
  return runEntry('done', substep, { startedAt: null })
}

function isAbort(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

function phaseNode(phase: string): LinkNodeId {
  if (phase === 'login') return 'login'
  if (phase === 'content') return 'content'
  if (phase === 'clean') return 'clean'
  return 'link'
}

let activePoll: AbortController | null = null
let jobAbort: AbortController | null = null
let runEpoch = 0
/** 中文链路被停止时递增，用于打断自动推进循环 */
let stopSeq = 0
let projectLoadSeq = 0
let autoDriving = false
let skipNextStopPersist = false
let activeSampleIndex: number | null = null
let analyzeAbort: AbortController | null = null
let coverAbort: AbortController | null = null
let visionAbort: AbortController | null = null
let generateZhAbort: AbortController | null = null
let downloadAbort: AbortController | null = null

interface ActiveImageTask {
  controller: AbortController
  previousStatus: LinkImagePlan['status']
  previousImageId: string | null
  previousError: string | null
}

interface PlanRebuildContext {
  controller: AbortController
  signal: AbortSignal
  seq: number
  epoch: number
  draftId: string
}

/** 每张图独立的任务控制器：同一张图同时只跑一个任务，不同图互不影响。 */
const activeImageTasks = new Map<number, ActiveImageTask>()
let batchRunController: AbortController | null = null
let roleReplaceController: AbortController | null = null
/** 封面模式切换 / 卡片计划重建的取消信号 */
let planAbort: AbortController | null = null

function withoutKey<T>(record: Record<number, T>, index: number): Record<number, T> {
  const next = { ...record }
  delete next[index]
  return next
}

function resetPlanOutput(plan: LinkImagePlan): LinkImagePlan {
  return { ...plan, imageId: null, status: 'idle', error: null, stopped: false }
}

function withoutKeys<T>(record: Record<number, T>, indexes: Set<number>): Record<number, T> {
  const next = { ...record }
  for (const index of indexes) delete next[index]
  return next
}

function hasActiveImageTasks(): boolean {
  return activeImageTasks.size > 0
}

export interface LinkBatchRunOptions {
  mode?: 'continue' | 'regenerate'
  /** 重新生成时按快照索引执行（即使样图重置把计划改回 idle）。 */
  planIndexes?: number[]
}

export interface LinkBatchRunResult {
  aborted: boolean
  targets: number
  done: number
  failed: number
  stopped: number
}

export interface LinkWorkflowState {
  draft: LinkDraft
  run: LinkRunMap
  selected: LinkNodeId
  /** 用户手动点选节点后，自动流程不再覆盖当前选中 */
  selectionManual: boolean
  /** 公共流程与中文生图链路 */
  runningZh: boolean
  /** 一键自动生成循环运行中 */
  autoRunning: boolean
  /** 批量生成任务运行中（不含单张生成） */
  batchRunning: boolean
  /** finishJob 的抓取 → 下载 → OCR 全流程 */
  pipelineRunning: boolean
  /** 打开历史项目后恢复图片的短窗口 */
  restoring: boolean
  statusMessage: string
  error: string | null
  jobId: string | null
  images: string[]
  /** index → 生成图 data URL / object URL */
  generated: Record<number, string>
  /** 生成中的流式 partial 图，按原图序号存放 */
  generatedPartial: Record<number, string>
  history: LinkProjectRecord[]
  health: LinkHealth | null
  setUrl: (value: string) => void
  select: (id: LinkNodeId) => void
  start: (inputUrl?: string) => Promise<void>
  /** 清空当前项目的解析/封面/样图/生成结果，从当前链接重新抓取并自动推进 */
  restart: () => Promise<void>
  continueRun: () => Promise<void>
  stop: () => void
  /** 停止单张图片生成，不影响其他图片 */
  stopImage: (index: number) => void
  retry: (id: LinkNodeId) => void
  runClean: (options?: { force?: boolean }) => Promise<void>
  downloadSourceImages: () => Promise<void>
  loadSourceImages: () => Promise<void>
  runVision: () => Promise<void>
  runAnalyze: () => Promise<void>
  runCover: () => Promise<void>
  selectCoverTitle: (index: number | null) => void
  updateCoverLine: (index: number, text: string) => void
  addCoverLine: (role: 'series' | 'badge') => void
  removeCoverLine: (index: number) => void
  resetCoverLinesFromSource: () => void
  restoreOriginalCover: () => void
  /** 切换是否显示期数（badge 行）；关闭时 badge 仍保留在 coverLines 里 */
  setCoverIncludeIssue: (enabled: boolean) => void
  /** 手动切换“首图是封面 / 额外生成封面”，会重置需要重建的计划与样图状态 */
  applyCoverMode: (mode: LinkCoverMode) => Promise<void>
  /** 从现有 noteContent 重新规划单/双格金句卡 */
  rebuildCardPlans: () => Promise<void>
  /** 切换封面内部版式：默认独立 / 可选上下双格 */
  setCoverLayout: (layout: LinkCoverLayout) => void
  /** 切换内容卡全局版式：默认跟随解析 / 只用单格 / 上下双格 */
  setContentLayout: (layout: LinkContentLayout) => void
  /** 勾选/取消某张内容卡片是否参与最终交付和导出 */
  setCardDeliverySelected: (index: number, selected: boolean) => void
  /** 全选/取消全选全部内容卡片参与交付 */
  setAllCardDeliverySelected: (selected: boolean) => void
  /** 重新随机封面人物（同版式/元素清单不变） */
  rerollCoverCast: () => void
  confirmCover: () => void
  confirmAnalysis: () => Promise<void>
  updateGenerationConfig: (patch: Partial<GenerationConfig>) => void
  /** 修改角色替换开关/角色卡/参考图/提示词，并清理旧替换结果 */
  updateRoleReplaceConfig: (patch: Partial<RoleReplaceConfig>) => void
  /** 修改交付层配置（固定收尾图等），不影响已生成图片 */
  updateDeliveryConfig: (patch: Partial<LinkDeliveryConfig>) => void
  /** 按原帖图片逐张执行角色替换 */
  runRoleReplace: () => Promise<LinkBatchRunResult>
  generateSample: () => Promise<void>
  confirmSample: () => void
  runBatch: (options?: LinkBatchRunOptions) => Promise<LinkBatchRunResult>
  regenerateSelected: () => Promise<void>
  regenerateImage: (index: number) => Promise<void>
  refreshGeneratedImages: () => Promise<void>
  previewOpen: boolean
  openPreview: () => Promise<void>
  closePreview: () => void
  loadHistory: () => Promise<void>
  loadProject: (id: string) => Promise<void>
  deleteProject: (id: string) => Promise<void>
  deleteProjects: (ids: string[]) => Promise<void>
  dedupeProjects: () => Promise<number>
  renameProject: (id: string, name: string) => Promise<void>
  newDraft: () => void
  checkHealth: () => Promise<void>
  saveCurrent: () => Promise<void>
}

export const useLinkWorkflow = create<LinkWorkflowState>((set, get) => {
  const persistDraft = async (): Promise<boolean> => {
    try {
      const draft = get().draft
      const saved = await saveLinkProject(draft)
      const item = sanitizeLinkProject(saved)
      rememberCurrent(draft.id)
      // 只并入刚保存的这一条，避免每次保存都全量读表并深清洗所有项目。
      set((state) => ({
        history: item
          ? upsertLinkHistory(state.history, item)
          : state.history.filter((record) => record.id !== draft.id),
      }))
      return true
    } catch (error) {
      set({ error: `保存失败：${messageOf(error)}` })
      return false
    }
  }

  // 配置输入框每敲一个字都会更新，落库做一次短 debounce。
  let configPersistTimer: number | null = null
  const schedulePersist = (): void => {
    if (configPersistTimer !== null) window.clearTimeout(configPersistTimer)
    configPersistTimer = window.setTimeout(() => {
      configPersistTimer = null
      void persistDraft()
    }, 400)
  }

  const abortAll = (): void => {
    activePoll?.abort()
    activePoll = null
    jobAbort?.abort()
    jobAbort = null
    analyzeAbort?.abort()
    analyzeAbort = null
    coverAbort?.abort()
    coverAbort = null
    visionAbort?.abort()
    visionAbort = null
    generateZhAbort?.abort()
    generateZhAbort = null
    downloadAbort?.abort()
    downloadAbort = null
    batchRunController?.abort()
    batchRunController = null
    roleReplaceController?.abort()
    roleReplaceController = null
    planAbort?.abort()
    planAbort = null
    for (const task of activeImageTasks.values()) task.controller.abort()
    activeImageTasks.clear()
    activeSampleIndex = null
  }

  const revokeGeneratedUrls = (): void => {
    for (const url of Object.values(get().generated)) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
    }
  }

  const nextEpoch = (): number => {
    runEpoch += 1
    return runEpoch
  }

  const isCurrentRun = (epoch: number, draftId: string): boolean => runEpoch === epoch && get().draft.id === draftId

  const beginPlanRebuild = (): PlanRebuildContext => {
    planAbort?.abort()
    const controller = new AbortController()
    planAbort = controller
    return { controller, signal: controller.signal, seq: stopSeq, epoch: runEpoch, draftId: get().draft.id }
  }
  const isPlanRebuildCurrent = (ctx: PlanRebuildContext): boolean =>
    !ctx.signal.aborted && ctx.seq === stopSeq && ctx.epoch === runEpoch && isCurrentRun(ctx.epoch, ctx.draftId)
  const finishPlanRebuild = (controller: AbortController): void => {
    if (planAbort === controller) planAbort = null
  }

  /** 自动推进期间不覆盖用户手动选择的节点。 */
  const selectionPatch = (state: LinkWorkflowState, id: LinkNodeId): { selected?: LinkNodeId } =>
    autoDriving && state.selectionManual ? {} : { selected: id }

  /** 开始/继续/重试共用的抓取准备：作废旧任务、决定项目 id、必要时先落库。 */
  const prepareFetch = async (
    target: LinkProjectTarget,
    parsed: { url: string; platform: LinkDraft['platform'] },
  ): Promise<{ draft: LinkDraft; epoch: number } | null> => {
    projectLoadSeq += 1
    const loadSeq = projectLoadSeq
    const seq = stopSeq
    const epoch = nextEpoch()
    abortAll()
    let draft = draftForFetch(target, parsed)
    let historyId: string | null = null
    if (target.fromHistory) {
      try {
        const record = await getLinkProject(target.id)
        if (loadSeq !== projectLoadSeq || seq !== stopSeq || epoch !== runEpoch) return null
        if (record) {
          // 命中历史项目时沿用原草稿，抓取中途停止/失败也不会把已有内容覆盖成空壳。
          draft = {
            ...record.draft,
            id: target.id,
            projectName: record.draft.projectName || target.projectName,
            url: record.draft.url || parsed.url,
            platform: record.draft.platform ?? parsed.platform,
            createdAt: record.draft.createdAt || target.createdAt,
            updatedAt: nowIso(),
          }
          historyId = record.id
        }
      } catch (error) {
        if (loadSeq === projectLoadSeq && seq === stopSeq && epoch === runEpoch) {
          set({ error: `读取历史记录失败：${messageOf(error)}` })
        }
        return null
      }
    }
    if (loadSeq !== projectLoadSeq || seq !== stopSeq || epoch !== runEpoch) return null
    let restoredImages: string[] = []
    let restoredGenerated: Record<number, string> = {}
    const createdUrls: string[] = []
    if (historyId) {
      try {
        const rows = await listLinkImages(historyId)
        if (loadSeq !== projectLoadSeq || seq !== stopSeq || epoch !== runEpoch) return null
        const sourceUrls = draft.source?.imageUrls ?? []
        const images = sourceUrls.slice()
        for (const row of rows) {
          if (row.kind !== 'source') continue
          try {
            images[row.index] = await blobToDataUrl(row.blob)
          } catch {
            /* 单个 Blob 损坏时保留远程兜底 */
          }
        }
        for (const [index, row] of selectPlanImageRecords(rows, draft.imagePlan)) {
          const url = URL.createObjectURL(row.blob)
          createdUrls.push(url)
          restoredGenerated[index] = url
        }
        if (loadSeq !== projectLoadSeq || seq !== stopSeq || epoch !== runEpoch) {
          for (const url of createdUrls) URL.revokeObjectURL(url)
          return null
        }
        restoredImages = images
      } catch {
        for (const url of createdUrls) URL.revokeObjectURL(url)
        createdUrls.length = 0
        restoredImages = draft.source?.imageUrls ?? []
        restoredGenerated = {}
      }
    }
    if (loadSeq !== projectLoadSeq || seq !== stopSeq || epoch !== runEpoch) return null
    if (target.fromHistory) revokeGeneratedUrls()
    set({
      draft,
      run: {},
      selected: 'link',
      selectionManual: false,
      error: null,
      statusMessage: '',
      jobId: null,
      images: restoredImages,
      generated: restoredGenerated,
      generatedPartial: {},
      autoRunning: false,
      batchRunning: false,
      previewOpen: false,
      pipelineRunning: false,
      restoring: false,
    })
    if (!target.fromHistory) {
      const saved = await persistDraft()
      if (!saved) return null
    }
    if (loadSeq !== projectLoadSeq || seq !== stopSeq || !isCurrentRun(epoch, draft.id)) return null
    return { draft, epoch }
  }

  /**
   * 旧数据或 vision 阶段整理失败时，补建一次画面计划。
   * 样图和封面都从这里取同一份 illustration / textLines。
   */
  const ensureImagePlans = async (input: {
    draftId: string
    signal?: AbortSignal
    onProgress?: (progress: ChatJsonProgress) => void
  }): Promise<LinkImagePlan[]> => {
    const draft = get().draft
    if (draft.id !== input.draftId) return []
    if (isLegacyCardDraft(draft)) {
      throw new AppError({
        kind: 'validation',
        message: '当前是旧版卡片计划，请先点击「重新整理为金句卡」生成新版金句卡',
      })
    }
    if (isQuoteCardDraft(draft)) {
      const existing = draft.imagePlan.slice()
      const existingPages = pagePlansOf(existing)
      // 旧数据可能只带内容页但缺 structure，必须重新规划，否则批量生成会被版式校验拦住。
      if (existingPages.length > 0 && existingPages.every((plan) => Boolean(plan.structure))) return existing
      if (!draft.source || !draft.noteContent) return existing
      const mode = coverModeOf(draft)
      const cards = await buildFactCards({
        source: draft.source,
        noteContent: draft.noteContent,
        authorTerms: draft.authorTerms,
        excludeImageIndexes: mode === 'first-image-cover' ? [0] : [],
        contentLayout: contentLayoutOf(draft),
        signal: input.signal,
        onProgress: input.onProgress,
      })
      const existingCover = coverPlanOf(existing)
      const plans = layoutCardPlans({
        mode,
        cards: cardSeedsOfDraft(draft, cards),
        cover: existingCover
          ? {
              sourceUrl: existingCover.sourceUrl,
              illustration: existingCover.illustration,
              textLines: existingCover.textLines.slice(),
              structure: existingCover.structure,
            }
          : {
              sourceUrl: mode === 'first-image-cover' ? (draft.source.imageUrls[0] ?? '') : externalCoverUrl(draft),
              illustration: '',
              textLines: [],
            },
      })
      if (get().draft.id !== input.draftId) return plans
      set((state) => ({
        draft: { ...state.draft, planVersion: 4, imagePlan: plans, updatedAt: nowIso() },
      }))
      return plans
    }
    if ((draft.planVersion ?? 1) < 2 && draft.imagePlan.length > 0 && draft.noteContent) {
      throw new AppError({
        kind: 'validation',
        message: '当前是旧版单页计划，请先点击「重新整理为金句卡」生成金句卡',
      })
    }
    const base = draft.imagePlan.length > 0 ? draft.imagePlan.slice() : plansFromNoteContent(draft)
    if (base.length === 0) return []
    const pagesBase = pagePlansOf(base)
    const mode = coverModeOf(draft)
    const imageCount = draft.noteContent?.images.length ?? 0
    const expectedPages = mode === 'first-image-cover' ? Math.max(imageCount - 1, 0) : imageCount
    const hasContent = base.some((plan) => plan.illustration.trim() || plan.textLines.length > 0)
    const missingStructure =
      expectedPages > 0 &&
      (pagesBase.length !== expectedPages || pagesBase.some((plan) => !plan.structure || plan.sourceIndex === null))
    if (hasContent && !missingStructure) return base
    if (!draft.source || !draft.noteContent) return base
    const drafts = await buildImagePlans({
      source: draft.source,
      images: draft.noteContent.images,
      authorTerms: draft.authorTerms,
      signal: input.signal,
      onProgress: input.onProgress,
    })
    const seeded = applyPlanDraftsToSeeds(sourcePlanSeeds(draft), drafts)
    let plans = layoutDraftPlans(draft, seeded)
    const existingCover = coverPlanOf(base)
    if (isCoverConfirmed(draft) && existingCover) {
      // 封面已经人工确认过：重建内容页结构时不要把封面画面/文字覆盖回 OCR 计划。
      const coverTextLines = existingCover.textLines.slice()
      plans = plans.map((plan) =>
        plan.role === 'cover'
          ? {
              ...plan,
              illustration: existingCover.illustration || plan.illustration,
              textLines: coverTextLines,
              structure: coverStructureOf(coverTextLines, coverLayoutOf(draft), !isQuoteCardDraft(draft)),
            }
          : plan,
      )
    }
    const rebuiltOldPlans = hasContent && missingStructure
    if (rebuiltOldPlans) {
      plans = plans.map((plan) => ({ ...plan, imageId: null, status: 'idle' as const }))
    }
    if (get().draft.id !== input.draftId) return plans
    set((state) => ({
      draft: {
        ...state.draft,
        imagePlan: plans,
        ...(rebuiltOldPlans
          ? {
              sampleVersion: '',
              confirmedSampleVersion: '',
              sampleCheck: null,
              previewedAt: '',
            }
          : {}),
        updatedAt: nowIso(),
      },
      ...(rebuiltOldPlans ? { generated: {}, generatedPartial: {} } : {}),
    }))
    return plans
  }

  const checkGeneratedImage = async (input: {
    dataUrl: string
    source: LinkSource
    plan: LinkImagePlan
    authorTerms: string[]
    signature: string
    signal?: AbortSignal
  }): Promise<{
    check: TextVerifyResult | null
    hits: string[]
    unexpected: string[]
    drawnSignature: string[]
    warning: string | null
  }> => {
    try {
      const expected = drawableImageLines(
        stripAuthorLines(input.plan.textLines, input.source.author, input.authorTerms),
        { preserveFirst: input.plan.role === 'cover' },
      )
      const check = await verifyImageText({
        dataUrl: input.dataUrl,
        expectedLines: expected,
        allowedLines: [],
        signal: input.signal,
      })
      const hits = findForeignAuthorHits(check.extra, [], input.authorTerms)
      const unexpected = findUnexpectedText(check.extra, [])
      const drawnSignature = findSignatureMentions(check.extra, input.signature)
      return { check, hits, unexpected, drawnSignature, warning: null }
    } catch (error) {
      if (isAbort(error)) throw error
      // 校对不可用时保持放行，只记一条警告。
      return {
        check: null,
        hits: [],
        unexpected: [],
        drawnSignature: [],
        warning: `生成图文字校对失败：${messageOf(error)}`,
      }
    }
  }

  /** 生成一张图并校验署名；内容政策 400 自动 AI 优化提示词重试，署名/文字校验失败自动重试并去掉参考图。 */
  const generateCheckedImage = async (input: {
    source: LinkSource
    plan: LinkImagePlan
    config: GenerationConfig
    title?: string
    authorTerms?: string[]
    variant?: 'page' | 'cover'
    useReference?: boolean
    referenceDataUrl?: string
    referenceDataUrls?: string[]
    signal?: AbortSignal
    onPartial?: (dataUrl: string) => void
  }): Promise<{
    result: Awaited<ReturnType<typeof generateLinkImage>>
    check: TextVerifyResult | null
    warning: string | null
  }> => {
    const variant = input.variant ?? 'page'
    const setRetryStatus = (message: string) => {
      set({ statusMessage: message })
    }
    const coverSpec = variant === 'cover' ? get().draft.coverSpec : null
    if (coverSpec) {
      // 通用封面链路：结构拆解规格 + 人物随机 + 程序骨架 + 元素审核 + 文字合成，全程不引用原图。
      return generateCoverFromSpec({
        source: input.source,
        spec: coverSpec,
        castSeed: get().draft.coverCastSeed ?? 1,
        config: input.config,
        brief: get().draft.coverBrief,
        title: input.title,
        signal: input.signal,
        onPartial: input.onPartial,
        onStatus: setRetryStatus,
      })
    }
    const terms = input.authorTerms ?? []
    const referenceUrls = (input.referenceDataUrls ?? (input.referenceDataUrl ? [input.referenceDataUrl] : []))
      .filter(Boolean)
      .slice(0, 2)
    let warning: string | null = null
    let attempt = 0
    let promptOverrides: LinkPromptOverrides | undefined
    let lastPrompt = ''
    const cover = variant === 'cover'
    const forbiddenTerms = [...terms, input.config.signature.trim(), ...(cover ? input.plan.textLines : [])].filter(
      Boolean,
    )
    const optimizeCurrent = (
      purpose: 'policy' | 'retry',
      failure?: { message?: string; missing?: string[]; mismatched?: string[]; extra?: string[]; signature?: string[] },
      previousPrompt?: string,
    ) =>
      optimizeLinkImagePrompt({
        sourceTitle: input.source.title,
        planRole: input.plan.role,
        purpose,
        topic:
          promptOverrides?.topic ||
          input.title?.trim() ||
          (input.plan.role === 'cover' ? input.plan.textLines[0]?.trim() || '' : input.source.title || ''),
        illustration: promptOverrides?.illustration || input.plan.illustration,
        styleNote: promptOverrides?.styleNote ?? input.config.styleNote,
        panels: isCardStructure(input.plan.structure)
          ? input.plan.structure?.panels.map((panel, index) => ({
              position: panel.position,
              illustration: promptOverrides?.panelIllustrations?.[index] ?? panel.content,
            }))
          : undefined,
        textLines: input.plan.textLines,
        ...(failure ? { failure } : {}),
        forbiddenTerms,
        ...(previousPrompt ? { previousPrompt } : {}),
        signal: input.signal,
      })
    for (;;) {
      const referenceEnabled =
        attempt === 0 && (input.useReference ?? input.config.useReference) && referenceUrls.length > 0
      const result = await generateWithPolicyRetry({
        hasReference: referenceEnabled,
        initialOverrides: promptOverrides,
        signal: input.signal,
        onOptimized: (overrides) => {
          promptOverrides = overrides
        },
        onStatus: setRetryStatus,
        optimize: (failure) => optimizeCurrent('policy', { message: failure.message }, lastPrompt || undefined),
        generate: (overrides, useReference) =>
          generateLinkImage({
            source: input.source,
            plan: input.plan,
            config: input.config,
            title: input.title,
            authorTerms: terms,
            variant,
            useReference,
            // 重试时去掉参考图，避免继续复刻原图上的署名和水印。
            referenceDataUrls: attempt === 0 && useReference ? referenceUrls : undefined,
            promptOverrides: overrides,
            signal: input.signal,
            onPartial: input.onPartial,
          }),
      })
      lastPrompt = result.prompt
      const checked = await checkGeneratedImage({
        dataUrl: result.dataUrl,
        source: input.source,
        plan: input.plan,
        authorTerms: terms,
        signature: input.config.signature,
        signal: input.signal,
      })
      if (checked.warning) warning = checked.warning
      if (!cover && checked.unexpected.length > 0) {
        warning = `${planRoleLabel(input.plan)}出现多余文字：${checked.unexpected.slice(0, 3).join('、')}`
      }
      const retryDecision = classifyImageRetryFailure({
        cover,
        drawnSignature: checked.drawnSignature,
        hits: checked.hits,
        unexpected: checked.unexpected,
        check: checked.check,
      })
      if (retryDecision) {
        if (attempt === 0) {
          setRetryStatus(retryDecision.statusMessage)
          promptOverrides = await optimizeCurrent('retry', retryDecision.failure, result.prompt)
          attempt += 1
          continue
        }
        if (retryDecision.exhaustedMessage) {
          throw new AppError({ kind: 'validation', message: retryDecision.exhaustedMessage })
        }
      }
      // 封面不显示落款；内容页校验通过后再统一叠加底部落款，金句卡边框已铺好底带，避免二次填充擦掉角花。
      const finalDataUrl = cover
        ? result.dataUrl
        : await applyImageSignature(result.dataUrl, input.config.signature, undefined, {
            paintFooter: quoteCardPanelCount(input.plan.structure) === null,
          })
      return { result: { ...result, dataUrl: finalDataUrl }, check: checked.check, warning }
    }
  }

  /** 执行单张图任务：每张图独立 controller、独立状态和 partial，互不影响。 */
  const runImageTask = async (input: {
    index: number
  }): Promise<{ ok: true; dataUrl: string } | { ok: false; aborted: boolean; error?: string }> => {
    if (activeImageTasks.has(input.index)) {
      return { ok: false, aborted: false, error: '这张图正在生成中，先停止这张再重试' }
    }
    const draft = get().draft
    const plan = draft.imagePlan.find((item) => item.index === input.index)
    if (!plan) return { ok: false, aborted: false, error: '找不到这张图' }
    if (!draft.source) return { ok: false, aborted: false, error: '还没有作品信息，先抓取链接' }
    const controller = new AbortController()
    const task: ActiveImageTask = {
      controller,
      previousStatus: plan.status === 'generating' ? 'idle' : plan.status,
      previousImageId: plan.imageId,
      previousError: plan.error ?? null,
    }
    activeImageTasks.set(input.index, task)
    const draftId = draft.id
    const epoch = runEpoch
    const source = draft.source
    const config = draft.generationConfig
    set((state) => {
      const updatedPlans = state.draft.imagePlan.map((item) =>
        item.index === input.index ? { ...item, status: 'generating' as const, error: null, stopped: false } : item,
      )
      return {
        draft: { ...state.draft, imagePlan: updatedPlans, updatedAt: nowIso() },
        generatedPartial: withoutKey(state.generatedPartial, input.index),
      }
    })
    const partialThrottle = createProgressThrottle<string>((dataUrl) => {
      set((state) => ({ generatedPartial: { ...state.generatedPartial, [input.index]: dataUrl } }))
    }, 150)
    try {
      const checked = await withProgress(partialThrottle, () =>
        generateCheckedImage({
          source,
          plan,
          config,
          title:
            plan.role === 'cover'
              ? coverLineTitleOf(draft.coverBrief, source.title) || undefined
              : coverTitleOf(draft.coverBrief) || undefined,
          authorTerms: draft.authorTerms,
          variant: plan.role === 'cover' ? 'cover' : 'page',
          useReference: plan.role === 'cover' ? config.coverUseReference : config.useReference,
          referenceDataUrls:
            plan.role === 'cover' && draft.coverSpec
              ? undefined
              : planSourceIndexes(plan)
                  .map((sourceIndex) => get().images[sourceIndex])
                  .filter((url): url is string => Boolean(url)),
          signal: controller.signal,
          onPartial: (dataUrl) => partialThrottle.push(dataUrl),
        }),
      )
      const result = checked.result
      if (!isCurrentRun(epoch, draftId) || activeImageTasks.get(input.index) !== task) {
        return { ok: false, aborted: true }
      }
      if (controller.signal.aborted) return { ok: false, aborted: true }
      const saved = await putLinkImageDataUrl({
        draftId,
        index: input.index,
        kind: 'generated',
        dataUrl: result.dataUrl,
      })
      if (!isCurrentRun(epoch, draftId) || activeImageTasks.get(input.index) !== task) {
        return { ok: false, aborted: true }
      }
      activeImageTasks.delete(input.index)
      set((state) => {
        const updatedPlans = state.draft.imagePlan.map((item) =>
          item.index === input.index
            ? { ...item, imageId: saved.id, status: 'done' as const, error: null, stopped: false }
            : item,
        )
        return {
          draft: { ...state.draft, imagePlan: updatedPlans, updatedAt: nowIso() },
          generated: { ...state.generated, [input.index]: result.dataUrl },
          generatedPartial: withoutKey(state.generatedPartial, input.index),
        }
      })
      await persistDraft()
      return { ok: true, dataUrl: result.dataUrl }
    } catch (error) {
      const aborted = isAbort(error) || controller.signal.aborted
      if (!isCurrentRun(epoch, draftId) || activeImageTasks.get(input.index) !== task) {
        return { ok: false, aborted: true }
      }
      activeImageTasks.delete(input.index)
      const message = messageOf(error)
      set((state) => {
        const currentPlans = state.draft.imagePlan
        if (!currentPlans.some((item) => item.index === input.index)) return {}
        const updatedPlans = currentPlans.map((item) => {
          if (item.index !== input.index) return item
          return aborted
            ? {
                ...item,
                status: task.previousStatus,
                imageId: task.previousImageId,
                error: task.previousError,
                stopped: true,
              }
            : { ...item, status: 'error' as const, error: message, stopped: false }
        })
        return {
          draft: { ...state.draft, imagePlan: updatedPlans, updatedAt: nowIso() },
          generatedPartial: withoutKey(state.generatedPartial, input.index),
        }
      })
      await persistDraft()
      return aborted ? { ok: false, aborted: true } : { ok: false, aborted: false, error: message }
    }
  }

  const applySnapshot = (snapshot: LinkJobSnapshot): void => {
    if (snapshot.status === 'queued') {
      set({ statusMessage: snapshot.message || '排队中', runningZh: true })
      return
    }

    if (snapshot.status === 'need_login') {
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run.link = doneRun('platform')
        run.login = runEntry('waiting', 'scan')
        return {
          run,
          error: null,
          statusMessage: snapshot.message || '等待登录',
          selected: state.selected === 'link' ? 'login' : state.selected,
        }
      })
      return
    }

    if (snapshot.status === 'running') {
      const run: LinkRunMap = { ...get().run }
      if (snapshot.phase === 'link') {
        run.link = runEntry('running', 'parse')
      } else if (snapshot.phase === 'login') {
        run.link = doneRun('platform')
        run.login = runEntry('running', 'scan')
      } else if (snapshot.phase === 'content') {
        run.link = doneRun('platform')
        run.login = doneRun('scan')
        run.content = runEntry('running', 'metadata')
      } else if (snapshot.phase === 'clean') {
        run.link = doneRun('platform')
        run.login = doneRun('scan')
        run.content = doneRun('media')
        run.clean = runEntry('running', 'stats')
      }
      set({ run, error: null, statusMessage: snapshot.message || '抓取中' })
      return
    }

    if (snapshot.status === 'done' && snapshot.result) {
      void finishJob(snapshot.result)
      return
    }

    if (snapshot.status === 'error') {
      const node = phaseNode(snapshot.phase)
      const message = snapshot.error ?? snapshot.message ?? '抓取失败'
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run[node] = runEntry('error', null, { error: message })
        return { runningZh: false, error: message, statusMessage: message, run }
      })
      return
    }

    if (snapshot.status === 'canceled') {
      const node = phaseNode(snapshot.phase)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run[node] = runEntry('aborted', null)
        return { runningZh: false, run, statusMessage: '已取消' }
      })
    }
  }

  const finishJob = async (result: LinkJobResult): Promise<void> => {
    // beginJob 设的 runningZh 会挡住 downloadSourceImages 末尾的 runVision；
    // 抓取完成后改由 pipelineRunning 表达运行态，让下载 → OCR → 分析连续跑。
    set({ pipelineRunning: true, runningZh: false })
    const epoch = runEpoch
    const seq = stopSeq
    let projectId = get().draft.id
    let stage: 'content' | 'clean' = 'content'
    const active = (): boolean => seq === stopSeq && epoch === runEpoch && get().draft.id === projectId
    try {
      const source = result.source
      const contentVersion = result.fetchedAt || nowIso()
      const current = get().draft
      if (!isCurrentRun(epoch, current.id)) return
      const key = linkProjectKey({
        platform: source.platform,
        contentId: source.contentId,
        resolvedUrl: source.resolvedUrl,
        url: source.url,
      })
      const hit = get()
        .history.filter((record) => record.id !== current.id)
        .find((record) => projectKeyOfRecord(record) === key)
      projectId = hit?.id ?? current.id
      const createdAt = hit?.draft.createdAt ?? current.createdAt
      const projectName = hit?.draft.projectName || current.projectName
      const initialTerms = collectAuthorTerms({
        author: source.author,
        authorId: source.authorId,
        texts: [source.title, source.caption, ...source.tags],
      })
      const cleanedSource = cleanLinkSource({
        title: scrubAuthorText(source.title, initialTerms),
        caption: scrubAuthorText(source.caption, initialTerms),
        tags: source.tags.map((tag) => scrubAuthorText(tag, initialTerms)).filter(Boolean),
      })
      const cleanSource: LinkSource = {
        ...source,
        title: cleanedSource.title,
        caption: cleanedSource.caption,
        tags: cleanedSource.tags,
      }
      revokeGeneratedUrls()
      set((state) => ({
        draft: {
          ...state.draft,
          id: projectId,
          projectName,
          platform: source.platform,
          createdAt,
          source: cleanSource,
          authorTerms: initialTerms,
          warnings: result.warnings.slice(),
          contentVersion,
          analysis: null,
          noteContent: null,
          coverBrief: null,
          coverVersion: '',
          confirmedCoverVersion: '',
          coverSource: null,
          coverSpec: null,
          coverDetection: null,
          noteVisionVersion: '',
          imagePlan: [],
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          analysisVersion: '',
          confirmedVersion: '',
          previewedAt: '',
          updatedAt: nowIso(),
        },
        images: [],
        generated: {},
        generatedPartial: {},
        run: {
          link: doneRun('platform'),
          login: doneRun('scan'),
          content: runEntry('running', 'media', { done: 0, total: source.imageUrls.length }),
        },
        ...selectionPatch(state, 'clean'),
        previewOpen: false,
        statusMessage: hit ? '已存在同链接项目，已更新该项目' : '抓取完成，开始下载配图',
        error: null,
      }))
      const saved = await persistDraft()
      if (!saved) {
        set({ runningZh: false, statusMessage: '保存失败，已停止后续下载' })
        return
      }
      if (!active()) return
      await deleteLinkImagesByDraft(projectId)
      if (!active()) return
      stage = 'clean'
      await get().runClean({ force: true })
      if (!active()) return
      stage = 'content'
      await get().downloadSourceImages()
    } catch (error) {
      if (!active()) return
      const message = messageOf(error)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run[stage] = runEntry('error', stage === 'clean' ? 'stats' : 'media', { error: message })
        return { runningZh: false, error: message, statusMessage: message, run }
      })
    } finally {
      if (seq === stopSeq && epoch === runEpoch) set({ pipelineRunning: false, runningZh: false })
    }
  }

  const beginJob = async (target: LinkDraft): Promise<void> => {
    if (get().runningZh || get().autoRunning || get().pipelineRunning) {
      set({ error: '当前任务还在运行，先点「停止」再开始' })
      return
    }
    set({
      runningZh: true,
      statusMessage: '准备打开页面',
      error: null,
      jobId: null,
      run: { link: runEntry('running', 'parse') },
      selected: 'link',
      selectionManual: false,
    })
    try {
      jobAbort?.abort()
      jobAbort = new AbortController()
      activePoll = jobAbort
      const { jobId } = await createLinkJob(target.url, jobAbort.signal)
      set({ jobId })
      await pollLinkJob(jobId, { onSnapshot: applySnapshot, signal: jobAbort.signal })
    } catch (error) {
      if (isAbort(error)) {
        set({ runningZh: false, statusMessage: '已停止' })
        return
      }
      const message = messageOf(error)
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        run.link = runEntry('error', 'parse', { error: message })
        return { runningZh: false, error: message, statusMessage: message, run }
      })
    }
  }

  /** finishJob 是 fire-and-forget，没有 promise 可等；这里轮询到下载、OCR、分析流水线结束再继续。 */
  const waitUntilPipelineIdle = async (): Promise<boolean> => {
    const epoch = runEpoch
    const controller = jobAbort
    const deadline = Date.now() + 10 * 60_000
    while (get().pipelineRunning || get().runningZh) {
      if (epoch !== runEpoch) return false
      if (controller?.signal.aborted) return false
      if (Date.now() > deadline) return false
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    return !controller?.signal.aborted
  }

  /** 状态指纹用于判断自动循环是否卡住，避免同一状态无限重试。 */
  const autoFingerprint = (draft: LinkDraft): string =>
    [
      draft.updatedAt,
      draft.planVersion ?? 1,
      draft.analysisVersion,
      draft.coverVersion,
      draft.sampleVersion,
      draft.roleReplaceVersion,
      draft.confirmedVersion,
      draft.confirmedCoverVersion,
      draft.confirmedSampleVersion,
      draft.previewedAt,
      draft.sampleCheck?.matched ?? '',
      draft.imagePlan.map((plan) => `${plan.index}:${plan.status}`).join(','),
    ].join('|')

  /**
   * 一键全自动：自动完成封面生成/确认、分析确认、样图生成/确认、批量生成和预览。
   * 每个循环只执行一个动作；接口失败、样图校对不通过、旧计划重建失败时停止并保留现场。
   */
  const autoAdvance = async (): Promise<void> => {
    const seq = stopSeq
    const epoch = runEpoch
    autoDriving = true
    set({ autoRunning: true })
    let lastFingerprint = ''
    try {
      for (let guard = 0; guard < 80; guard += 1) {
        const current = get().draft
        if (seq !== stopSeq || epoch !== runEpoch) return
        if (get().error) return
        if (get().restoring) return
        if (get().pipelineRunning || get().runningZh) return
        if (current.noteContent && (current.planVersion ?? 1) < 4 && !isRoleReplaceMode(current)) {
          await get().rebuildCardPlans()
          if (get().error) return
          continue
        }
        const step = nextAutoLinkStep(current)
        if (step.kind !== 'action') {
          if (step.kind === 'wait') {
            set({ ...selectionPatch(get(), step.node), statusMessage: step.message })
          } else {
            set({ ...selectionPatch(get(), 'preview'), statusMessage: '全部步骤已完成，已打开预览' })
          }
          return
        }
        const fingerprint = autoFingerprint(current)
        if (fingerprint === lastFingerprint) {
          set({ statusMessage: '没有可推进的步骤，检查节点状态' })
          return
        }
        lastFingerprint = fingerprint
        switch (step.action) {
          case 'vision':
            if (missingSourceImageIndexes(current, get().images).length > 0) {
              set({ pipelineRunning: true })
              try {
                await get().downloadSourceImages()
              } finally {
                set({ pipelineRunning: false })
              }
            } else {
              await get().runVision()
            }
            break
          case 'analyze':
            await get().runAnalyze()
            break
          case 'cover':
            await get().runCover()
            break
          case 'confirm-analysis':
            await get().confirmAnalysis()
            break
          case 'confirm-cover':
            get().confirmCover()
            break
          case 'sample':
            await get().generateSample()
            break
          case 'batch':
            await get().runBatch()
            break
          case 'replace':
            await get().runRoleReplace()
            break
          case 'preview':
            await get().openPreview()
            break
        }
        if (get().error) return
        if (get().runningZh && !get().pipelineRunning) set({ runningZh: false })
      }
      set({ statusMessage: '自动生成步骤过多，已暂停，可点「继续生成」再试' })
    } catch (error) {
      if (seq === stopSeq) {
        const message = messageOf(error)
        set({ error: message, statusMessage: message })
      }
    } finally {
      autoDriving = false
      if (seq === stopSeq) set({ autoRunning: false })
    }
  }

  /** 抓取 → 等待后台流水线 → 条件满足时自动推进，供开始/继续/重试共用。 */
  const fetchAndAdvance = async (input: { draft: LinkDraft; epoch: number; seq: number }): Promise<void> => {
    await beginJob(input.draft)
    if (input.seq !== stopSeq || input.epoch !== runEpoch) return
    const idle = await waitUntilPipelineIdle()
    if (input.seq !== stopSeq || input.epoch !== runEpoch || !idle) return
    await autoAdvance()
  }

  return {
    draft: createEmptyLinkDraft(),
    run: {},
    selected: 'link',
    selectionManual: false,
    runningZh: false,
    autoRunning: false,
    batchRunning: false,
    pipelineRunning: false,
    restoring: false,
    statusMessage: '',
    error: null,
    jobId: null,
    images: [],
    generated: {},
    generatedPartial: {},
    history: [],
    health: null,
    previewOpen: false,

    setUrl: (value) => {
      const parsed = parseLinkInput(value)
      set((state) => {
        const nextUrl = normalizeLinkUrl(parsed.url)
        const sourceUrl = normalizeLinkUrl(state.draft.source?.resolvedUrl || state.draft.source?.url || '')
        return {
          draft: {
            ...state.draft,
            url: parsed.url || value,
            platform: parsed.url ? parsed.platform : null,
            updatedAt: nowIso(),
          },
          error: parsed.error,
          statusMessage:
            state.draft.source && nextUrl && sourceUrl && nextUrl !== sourceUrl ? '链接已修改，点「开始」重新抓取' : '',
        }
      })
    },

    select: (id) => set({ selected: id, selectionManual: true }),

    start: async (inputUrl) => {
      if (get().runningZh || get().autoRunning || get().pipelineRunning || get().restoring) {
        set({ error: '当前任务还在运行，先点「停止」再开始', statusMessage: '任务运行中' })
        return
      }
      if (hasActiveImageTasks()) {
        set({ error: '图片还在生成中，先停止或等待完成', statusMessage: '图片生成中' })
        return
      }
      const parsed = parseLinkInput(inputUrl ?? get().draft.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      const current = get().draft
      const target = resolveLinkProjectTarget({
        draft: current,
        url: parsed.url,
        history: get().history,
      })
      const seq = stopSeq
      const prepared = await prepareFetch(target, parsed)
      if (!prepared || seq !== stopSeq) return
      set({ error: null })
      await fetchAndAdvance({ ...prepared, seq })
    },

    restart: async () => {
      if (get().runningZh || get().autoRunning || get().pipelineRunning || get().restoring) {
        set({ error: '当前任务还在运行，先点「停止」再重新开始', statusMessage: '任务运行中' })
        return
      }
      if (hasActiveImageTasks()) {
        set({ error: '图片还在生成中，先停止或等待完成', statusMessage: '图片生成中' })
        return
      }
      const current = get().draft
      const parsed = parseLinkInput(current.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      projectLoadSeq += 1
      const epoch = nextEpoch()
      abortAll()
      revokeGeneratedUrls()
      const draft: LinkDraft = {
        ...createEmptyLinkDraft(),
        id: current.id,
        projectName: current.projectName,
        generationConfig: { ...current.generationConfig },
        roleReplace: { ...current.roleReplace },
        deliveryConfig: { ...current.deliveryConfig },
        coverLayout: current.coverLayout,
        contentLayout: current.contentLayout,
        platform: parsed.platform,
        url: parsed.url || current.url,
        createdAt: current.createdAt,
        updatedAt: nowIso(),
      }
      set({
        draft,
        run: {},
        selected: 'link',
        selectionManual: false,
        images: [],
        generated: {},
        generatedPartial: {},
        jobId: null,
        runningZh: false,
        autoRunning: false,
        batchRunning: false,
        pipelineRunning: false,
        restoring: false,
        previewOpen: false,
        statusMessage: '',
        error: null,
      })
      const seq = stopSeq
      await deleteLinkImagesByDraft(current.id)
      const saved = await persistDraft()
      if (!saved || seq !== stopSeq || epoch !== runEpoch) return
      await fetchAndAdvance({ draft, epoch, seq })
    },

    continueRun: async () => {
      if (get().runningZh || get().autoRunning || get().pipelineRunning || get().restoring) {
        set({ error: '当前任务还在运行，先点「停止」再继续', statusMessage: '任务运行中' })
        return
      }
      if (get().batchRunning || hasActiveImageTasks()) {
        set({ error: '图片还在生成中，先停止或等待完成', statusMessage: '图片生成中' })
        return
      }
      const current = get().draft
      if (!current.url) {
        set({ error: '先粘贴链接', selected: 'link' })
        return
      }
      const parsed = parseLinkInput(current.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      const target = resolveLinkProjectTarget({
        draft: current,
        url: parsed.url,
        history: get().history,
      })
      set({ error: null, selectionManual: false })
      const seq = stopSeq
      const epoch = runEpoch
      // URL 变了，或还没有作品信息：按抓取流程重新准备项目。
      if (!current.source || target.id !== current.id) {
        const prepared = await prepareFetch(target, parsed)
        if (!prepared || seq !== stopSeq) return
        await fetchAndAdvance({ ...prepared, seq })
        return
      }
      if (batchReadiness(current).ready) {
        const result = await get().runBatch()
        if (stopSeq !== seq || epoch !== runEpoch || result.aborted) return
        if (!get().error) await autoAdvance()
        return
      }
      await autoAdvance()
      if (stopSeq !== seq || epoch !== runEpoch || get().error) return
      const after = get().draft
      // 上游补完后再补跑一轮未完成卡片；仍失败或已停止就保留现场。
      if (stopSeq === seq && epoch === runEpoch && batchReadiness(after).ready && !get().autoRunning) {
        const result = await get().runBatch()
        if (stopSeq !== seq || epoch !== runEpoch || result.aborted) return
        if (!get().error) await autoAdvance()
      }
    },

    stop: () => {
      stopSeq += 1
      projectLoadSeq += 1
      activePoll?.abort()
      activePoll = null
      jobAbort?.abort()
      jobAbort = null
      analyzeAbort?.abort()
      analyzeAbort = null
      coverAbort?.abort()
      coverAbort = null
      visionAbort?.abort()
      visionAbort = null
      generateZhAbort?.abort()
      generateZhAbort = null
      downloadAbort?.abort()
      downloadAbort = null
      const jobId = get().jobId
      if (jobId) void cancelLinkJob(jobId)
      batchRunController?.abort()
      batchRunController = null
      roleReplaceController?.abort()
      roleReplaceController = null
      planAbort?.abort()
      planAbort = null
      for (const task of activeImageTasks.values()) task.controller.abort()
      set((state) => {
        const run: LinkRunMap = { ...state.run }
        for (const key of Object.keys(run) as LinkNodeId[]) {
          const entry = run[key]
          if (!entry || (entry.status !== 'running' && entry.status !== 'waiting')) continue
          run[key] = { ...entry, status: 'aborted' }
        }
        const imagePlan = state.draft.imagePlan.map((plan) =>
          plan.status === 'generating' && !activeImageTasks.has(plan.index)
            ? { ...plan, status: 'idle' as const, error: null, stopped: true }
            : plan,
        )
        return {
          draft: { ...state.draft, imagePlan, updatedAt: nowIso() },
          runningZh: false,
          autoRunning: false,
          batchRunning: false,
          pipelineRunning: false,
          restoring: false,
          jobId: null,
          error: null,
          statusMessage: '已停止',
          run,
        }
      })
      if (!skipNextStopPersist) void persistDraft()
      skipNextStopPersist = false
    },

    stopImage: (index) => {
      // 用户主动停单张视为一次停止点：打断自动续跑，下次由用户点「继续生成剩余」接着生。
      stopSeq += 1
      if (activeSampleIndex === index && generateZhAbort) {
        generateZhAbort.abort()
        set({ statusMessage: `第 ${index + 1} 张已停止` })
        return
      }
      const task = activeImageTasks.get(index)
      if (task) {
        task.controller.abort()
        set({ statusMessage: `第 ${index + 1} 张已停止` })
        return
      }
      let changed = false
      set((state) => {
        const updatedPlans = state.draft.imagePlan.map((plan) => {
          if (plan.index !== index || plan.status !== 'generating') return plan
          changed = true
          return { ...plan, status: 'idle' as const, error: null, stopped: true }
        })
        if (!changed) return {}
        return {
          draft: { ...state.draft, imagePlan: updatedPlans, updatedAt: nowIso() },
          generatedPartial: withoutKey(state.generatedPartial, index),
          statusMessage: `第 ${index + 1} 张已停止`,
        }
      })
      if (changed) void persistDraft()
    },

    retry: (id) => {
      if (get().pipelineRunning || get().restoring || get().autoRunning || get().batchRunning) {
        set({ statusMessage: '当前任务还在运行，先点「停止」再重试' })
        return
      }
      const sharedNode =
        id === 'link' ||
        id === 'login' ||
        id === 'content' ||
        id === 'clean' ||
        id === 'vision' ||
        id === 'analyze' ||
        id === 'cover'
      const busy = sharedNode ? get().runningZh : get().runningZh || activeImageTasks.size > 0
      if (busy) {
        set({ statusMessage: '当前任务还在运行，先点「停止」再重试' })
        return
      }
      set({ selectionManual: false })
      if (id === 'clean') {
        void get().runClean()
        return
      }
      if (id === 'vision') {
        void get().runVision()
        return
      }
      if (id === 'analyze') {
        void get().runAnalyze()
        return
      }
      if (id === 'cover') {
        if (hasStaleAnalysis(get().draft)) void get().runAnalyze()
        else void get().runCover()
        return
      }
      if (id === 'sample') {
        void get().generateSample()
        return
      }
      if (id === 'batch') {
        void get().continueRun()
        return
      }
      if (id === 'replace') {
        void get().runRoleReplace()
        return
      }
      if (id === 'preview') {
        void get().openPreview()
        return
      }
      if (!get().draft.url) return
      const current = get().draft
      const parsed = parseLinkInput(current.url)
      if (parsed.error) {
        set({ error: parsed.error, selected: 'link' })
        return
      }
      const target = resolveLinkProjectTarget({ draft: current, url: parsed.url, history: get().history })
      const seq = stopSeq
      if (current.source && target.id === current.id) {
        void fetchAndAdvance({ draft: current, epoch: runEpoch, seq })
        return
      }
      void (async () => {
        const prepared = await prepareFetch(target, parsed)
        if (!prepared || seq !== stopSeq) return
        await fetchAndAdvance({ ...prepared, seq })
      })()
    },

    runClean: async (options) => {
      const current = get().draft
      if (!current.source) return
      if (!options?.force && (get().runningZh || get().autoRunning || get().pipelineRunning || get().restoring)) {
        set({ error: '当前任务还在运行，先点「停止」再清洗' })
        return
      }
      const draftId = current.id
      const epoch = runEpoch
      const seq = stopSeq
      set((state) => ({
        runningZh: true,
        statusMessage: '清洗内容',
        error: null,
        ...selectionPatch(state, 'clean'),
        run: { ...state.run, clean: runEntry('running', 'dedupe'), analyze: undefined },
      }))
      // 已经解析过内容时不再去重 imageUrls，避免打乱 noteContent / imagePlan 的 index。
      const hasDerived = Boolean(current.noteContent) || current.imagePlan.length > 0
      const imageUrls = hasDerived ? current.source.imageUrls.slice() : [...new Set(current.source.imageUrls)]
      const cleaned = cleanLinkSource({
        title: current.source.title,
        caption: current.source.caption,
        tags: current.source.tags,
      })
      const source = {
        ...current.source,
        title: cleaned.title,
        caption: cleaned.caption,
        tags: cleaned.tags,
        imageUrls,
        coverUrl: current.source.coverUrl || imageUrls[0] || '',
      }
      if (!isCurrentRun(epoch, draftId)) return
      set((state) => ({
        draft: { ...state.draft, source, updatedAt: nowIso() },
        run: { ...state.run, clean: doneRun('stats'), analyze: undefined },
      }))
      const saved = await persistDraft()
      if (seq !== stopSeq || !isCurrentRun(epoch, draftId)) return
      set({
        runningZh: false,
        statusMessage: saved
          ? hasDerived
            ? '清洗完成（已有解析结果，跳过配图去重）'
            : '清洗完成'
          : '清洗结果保存失败',
      })
    },

    downloadSourceImages: async () => {
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      const seq = stopSeq
      const urls = current.source?.imageUrls ?? []
      if (!current.source || urls.length === 0) {
        set((state) => ({ run: { ...state.run, content: doneRun('media') } }))
        await get().runAnalyze()
        return
      }
      downloadAbort?.abort()
      downloadAbort = new AbortController()
      const signal = downloadAbort.signal
      const cached = get().images
      const images: string[] = urls.map((_, index) => (typeof cached[index] === 'string' ? cached[index] : ''))
      const failures: string[] = []
      let done = images.filter(Boolean).length
      const queue = urls.map((url, index) => ({ url, index })).filter((item) => !images[item.index])

      const worker = async (): Promise<void> => {
        for (;;) {
          const item = queue.shift()
          if (!item || signal.aborted) return
          try {
            const blob = await fetchLinkImage(item.url, signal)
            images[item.index] = await blobToDataUrl(blob)
            try {
              await replaceLinkImage({
                id: crypto.randomUUID(),
                draftId,
                index: item.index,
                kind: 'source',
                blob,
                mime: blob.type || 'image/webp',
              })
            } catch (error) {
              if (signal.aborted) return
              failures.push(`第 ${item.index + 1} 张配图保存失败：${messageOf(error)}`)
            }
          } catch (error) {
            if (signal.aborted) return
            failures.push(`第 ${item.index + 1} 张配图下载失败：${messageOf(error)}`)
            // 兜底用远程地址，保证序号对齐；视觉模型侧仍可能访问成功。
            images[item.index] = item.url
          } finally {
            done += 1
            if (!signal.aborted && seq === stopSeq && isCurrentRun(epoch, draftId)) {
              set((state) => ({
                images: [...images],
                statusMessage: `下载配图 ${done}/${urls.length}`,
                run: {
                  ...state.run,
                  content: runEntry('running', 'media', {
                    done,
                    total: urls.length,
                    startedAt: state.run.content?.startedAt ?? Date.now(),
                  }),
                },
              }))
            }
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(4, queue.length) }, () => worker()))
      if (!isCurrentRun(epoch, draftId)) return
      if (signal.aborted || seq !== stopSeq) {
        set((state) => ({
          runningZh: false,
          run: { ...state.run, content: runEntry('aborted', 'media') },
          statusMessage: '已停止',
        }))
        return
      }
      set((state) => ({
        images: [...images],
        draft: {
          ...state.draft,
          warnings: [...new Set([...state.draft.warnings, ...failures])].slice(0, 20),
          updatedAt: nowIso(),
        },
        run: { ...state.run, content: doneRun('media') },
        statusMessage: failures.length > 0 ? `配图下载完成，${failures.length} 张失败` : '配图下载完成',
        error: null,
      }))
      await persistDraft()
      if (signal.aborted || seq !== stopSeq || !isCurrentRun(epoch, draftId)) return
      if (images.filter(Boolean).length > 0) {
        await get().runVision()
      } else {
        await get().runAnalyze()
      }
    },

    loadSourceImages: async () => {
      const current = get().draft
      const epoch = runEpoch
      const urls = current.source?.imageUrls ?? []
      try {
        const rows = await listLinkImages(current.id)
        if (!isCurrentRun(epoch, current.id)) return
        const sources = rows.filter((row) => row.kind === 'source')
        if (sources.length === 0) {
          set({ images: urls })
          return
        }
        const images: string[] = urls.slice()
        for (const row of sources) {
          try {
            images[row.index] = await blobToDataUrl(row.blob)
          } catch {
            /* 单个 Blob 损坏时保留远程兜底 */
          }
        }
        set({ images })
      } catch {
        if (isCurrentRun(epoch, current.id)) set({ images: urls })
      }
    },

    runVision: async () => {
      const current = get().draft
      if (!current.source) return
      if (hasActiveImageTasks()) {
        set({ error: '图片还在生成中，先停止或等待完成' })
        return
      }
      const draftId = current.id
      const epoch = runEpoch
      const seq = stopSeq
      if (get().runningZh) {
        set({ error: '当前任务还在运行，先点「停止」再开始' })
        return
      }
      if (get().images.filter(Boolean).length === 0) {
        set({ error: '没有可解析的配图；抖音链接请重新抓取' })
        return
      }
      if (missingSourceImageIndexes(current, get().images).length > 0) {
        set({ error: '还有配图未下载，请点「继续生成」补全配图后再解析' })
        return
      }
      visionAbort?.abort()
      visionAbort = new AbortController()
      const signal = visionAbort.signal
      set((state) => ({
        runningZh: true,
        statusMessage: '逐图解析中',
        error: null,
        ...selectionPatch(state, 'vision'),
        run: { ...state.run, vision: runEntry('running', 'ocr') },
      }))
      try {
        const source = current.source
        const structureProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
          set((state) => ({
            run: {
              ...state.run,
              vision: runEntry('running', 'structure', {
                detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                startedAt: state.run.vision?.startedAt ?? Date.now(),
              }),
            },
            statusMessage: `整理文案 · 已接收 ${progress.contentChars} 字`,
          }))
        })
        const result = await withProgress(structureProgress, () =>
          runLinkVision({
            source,
            images: get().images,
            signal,
            onPhase: (phase) => {
              set((state) => ({
                run: {
                  ...state.run,
                  vision: runEntry('running', phase, {
                    startedAt: state.run.vision?.startedAt ?? Date.now(),
                  }),
                },
                statusMessage: phase === 'ocr' ? '逐图解析中' : '整理文案中',
              }))
            },
            onProgress: (done, total) => {
              set((state) => ({
                run: {
                  ...state.run,
                  vision: runEntry('running', 'ocr', {
                    done,
                    total,
                    startedAt: state.run.vision?.startedAt ?? Date.now(),
                  }),
                },
                statusMessage: `逐图解析 ${done}/${total}`,
              }))
            },
            onStructureProgress: structureProgress.push,
          }),
        )
        if (!isCurrentRun(epoch, draftId)) return
        const content = stripNoteContent(result.content)
        const warnings = [...result.warnings]
        const replaceMode = isRoleReplaceMode(current)
        let cardDrafts: FactCardDraft[] = []
        let planError: string | null = null
        let coverDetection: LinkCoverDetection = {
          mode: 'extra-cover',
          source: 'auto',
          reason: '封面自动判断失败，已按保护内容页处理',
          contentVersion: current.contentVersion,
        }
        if (!replaceMode) {
          set((state) => ({
            run: {
              ...state.run,
              vision: runEntry('running', 'plan', {
                startedAt: state.run.vision?.startedAt ?? Date.now(),
              }),
            },
            statusMessage: '整理画面计划与封面判断',
          }))
          try {
            const source = current.source
            const planProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
              set((state) => ({
                run: {
                  ...state.run,
                  vision: runEntry('running', 'plan', {
                    detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                    startedAt: state.run.vision?.startedAt ?? Date.now(),
                  }),
                },
                statusMessage: `整理画面 · 已接收 ${progress.contentChars} 字`,
              }))
            })
            const detected = await classifyCoverMode({
              source,
              images: result.images,
              signal,
            })
            if (detected.warning) warnings.push(detected.warning)
            coverDetection = {
              mode: detected.mode,
              source: 'auto',
              reason: detected.reason,
              ...(detected.confidence > 0 ? { confidence: detected.confidence } : {}),
              contentVersion: current.contentVersion,
            }
            try {
              cardDrafts = await withProgress(planProgress, () =>
                buildFactCards({
                  source,
                  noteContent: content,
                  authorTerms: result.authorTerms,
                  excludeImageIndexes: detected.mode === 'first-image-cover' ? [0] : [],
                  contentLayout: contentLayoutOf(current),
                  signal,
                  onProgress: planProgress.push,
                }),
              )
            } catch (cardError) {
              if (isAbort(cardError) || signal.aborted) throw cardError
              planError = messageOf(cardError)
            }
          } catch (error) {
            if (isAbort(error) || signal.aborted) throw error
            planError = `画面计划整理失败：${messageOf(error)}`
          }
        }
        if (!isCurrentRun(epoch, draftId)) return
        const mode = coverDetection.mode
        const externalCover = current.source && hasExternalCover(current.source) ? current.source.coverUrl : ''
        const plans =
          cardDrafts.length > 0
            ? layoutCardPlans({
                mode,
                cards: cardSeedsOfDraft(current, cardDrafts),
                cover: {
                  sourceUrl: mode === 'first-image-cover' ? (current.source?.imageUrls[0] ?? '') : externalCover,
                  illustration: '',
                  textLines: [],
                },
              })
            : []
        set((state) => ({
          draft: {
            ...state.draft,
            noteContent: content,
            authorTerms: result.authorTerms,
            coverBrief: null,
            coverVersion: '',
            confirmedCoverVersion: '',
            coverSource: null,
            coverSpec: null,
            coverDetection: replaceMode ? (state.draft.coverDetection ?? coverDetection) : coverDetection,
            planVersion: 4,
            noteVisionVersion: state.draft.contentVersion,
            imagePlan: plans,
            roleReplaceVersion: '',
            previewedAt: '',
            sampleVersion: '',
            confirmedSampleVersion: '',
            sampleCheck: null,
            warnings: [...new Set([...state.draft.warnings, ...warnings])].slice(0, 20),
            updatedAt: nowIso(),
          },
          generated: {},
          generatedPartial: {},
          run: {
            ...state.run,
            vision: doneRun('plan'),
            analyze: undefined,
            sample: undefined,
            batch: undefined,
            preview: undefined,
          },
          statusMessage: planError ?? '图片解析完成',
          error: planError,
          runningZh: false,
        }))
        await deleteLinkImagesByKinds(draftId, ['sample', 'generated'])
        await persistDraft()
        if (signal.aborted || seq !== stopSeq || !isCurrentRun(epoch, draftId)) return
        if (!planError && !replaceMode) await get().runAnalyze()
      } catch (error) {
        if (isAbort(error)) {
          set((state) => ({
            runningZh: false,
            run: { ...state.run, vision: runEntry('aborted', 'ocr') },
            statusMessage: '已停止',
          }))
          return
        }
        const message = messageOf(error)
        set((state) => ({
          runningZh: false,
          statusMessage: message,
          error: message,
          run: { ...state.run, vision: runEntry('error', 'ocr', { error: message }) },
        }))
      }
    },

    runAnalyze: async () => {
      const current = get().draft
      if (!current.source) return
      if (isRoleReplaceMode(current)) {
        set({ error: '当前为角色替换模式，内容拆解已跳过' })
        return
      }
      if (hasActiveImageTasks()) {
        set({ error: '图片还在生成中，先停止或等待完成' })
        return
      }
      const draftId = current.id
      const epoch = runEpoch
      const contentVersion = current.contentVersion || nowIso()
      analyzeAbort?.abort()
      analyzeAbort = new AbortController()
      const signal = analyzeAbort.signal
      set((state) => ({
        runningZh: true,
        statusMessage: '分析中',
        error: null,
        ...selectionPatch(state, 'analyze'),
        run: { ...state.run, analyze: runEntry('running', 'rules') },
      }))

      const warnings = [...current.warnings]
      let llm: LinkLlmInsight | undefined

      if (isLinkLlmConfigured()) {
        set((state) => ({
          run: {
            ...state.run,
            analyze: runEntry('running', 'llm', { startedAt: state.run.analyze?.startedAt ?? Date.now() }),
          },
        }))
        try {
          const source = current.source
          const analyzeProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
            set((state) => ({
              run: {
                ...state.run,
                analyze: runEntry('running', 'llm', {
                  detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                  startedAt: state.run.analyze?.startedAt ?? Date.now(),
                }),
              },
              statusMessage: `内容分析 · 已接收 ${progress.contentChars} 字`,
            }))
          })
          const text = await withProgress(analyzeProgress, () =>
            analyzeLinkText({
              source,
              platform: source.platform,
              signal,
              onProgress: analyzeProgress.push,
            }),
          )
          llm = {
            summary: text.summary,
            insights: text.insights,
            model: text.model,
          }
        } catch (error) {
          if (isAbort(error)) {
            set((state) => ({ runningZh: false, run: { ...state.run, analyze: runEntry('aborted', 'llm') } }))
            return
          }
          warnings.push(`模型洞察失败，已用规则分析：${messageOf(error)}`)
        }
      } else {
        warnings.push('未配置文本模型，使用规则分析')
      }

      if (!isCurrentRun(epoch, draftId)) return
      const analysis = analyzeLink(current.source, llm)
      set((state) => ({
        draft: {
          ...state.draft,
          analysis,
          contentVersion,
          analysisVersion: contentVersion,
          coverBrief: null,
          coverVersion: '',
          confirmedCoverVersion: '',
          coverSource: null,
          coverSpec: null,
          sampleCheck: null,
          imagePlan:
            state.draft.imagePlan.length > 0 ? resetPlanOutputs(state.draft.imagePlan) : fallbackPlansFor(state.draft),
          sampleVersion: '',
          confirmedSampleVersion: '',
          confirmedVersion: '',
          previewedAt: '',
          warnings: [...new Set(warnings)].slice(0, 20),
          updatedAt: nowIso(),
        },
        generated: {},
        generatedPartial: {},
        run: {
          ...state.run,
          analyze: doneRun(llm ? 'llm' : 'rules'),
          sample: undefined,
          batch: undefined,
          preview: undefined,
        },
        ...selectionPatch(state, 'cover'),
        runningZh: false,
        previewOpen: false,
        statusMessage: '分析完成',
        error: null,
      }))
      await deleteLinkImagesByKinds(draftId, ['sample', 'generated'])
      await persistDraft()
    },

    runCover: async () => {
      const current = get().draft
      if (!current.source) {
        set({ error: '还没有作品信息' })
        return
      }
      if (isRoleReplaceMode(current)) {
        set({ error: '当前为角色替换模式，封面文案已跳过' })
        return
      }
      if (hasActiveImageTasks()) {
        set({ error: '图片还在生成中，先停止或等待完成' })
        return
      }
      if (get().runningZh) {
        set({ error: '当前任务还在运行，先点「停止」再开始' })
        return
      }
      coverAbort?.abort()
      coverAbort = new AbortController()
      const signal = coverAbort.signal
      const draftId = current.id
      const epoch = runEpoch
      // 只有首图独立封面模式才把原图 0 当封面来源；额外封面没有原封面时保持为空。
      const mode = coverModeOf(current)
      const originalCoverPlan = coverPlanOf(current.imagePlan)
      const hasOriginalCover = mode === 'first-image-cover' || hasExternalCover(current.source)
      const rawSourceLines = current.coverSource?.lines.length
        ? current.coverSource.lines
        : mode === 'first-image-cover'
          ? originalCoverPlan?.textLines.length
            ? originalCoverPlan.textLines
            : (current.noteContent?.images[0]?.textBlocks.map((block) => block.text) ?? [])
          : []
      let sourceLines = rawSourceLines.map((line) => stripHashtags(line)).filter(Boolean)
      let sourceDescription =
        current.coverSource?.illustration ||
        (mode === 'first-image-cover'
          ? originalCoverPlan?.illustration || current.noteContent?.images[0]?.description || ''
          : '')
      const ocrWarnings: string[] = []
      set((state) => ({
        runningZh: true,
        statusMessage: '生成封面建议',
        error: null,
        ...selectionPatch(state, 'cover'),
        run: { ...state.run, cover: runEntry('running', 'brief') },
      }))
      try {
        // 抖音这类封面不在 imageUrls 里：单独下载封面做一次 OCR，并按 contentVersion 缓存。
        if (needsCoverOcr(current) && current.source.coverUrl) {
          set((state) => ({
            run: { ...state.run, cover: runEntry('running', 'ocr') },
            statusMessage: '识别原封面',
          }))
          try {
            const blob = await fetchLinkImage(current.source.coverUrl, signal)
            const dataUrl = await blobToDataUrl(blob)
            const ocr = await parseLinkCoverImage({ source: current.source, image: dataUrl, signal })
            ocrWarnings.push(...ocr.warnings)
            if (ocr.lines.length > 0 || ocr.description) {
              sourceLines = ocr.lines.length > 0 ? ocr.lines : sourceLines
              sourceDescription = ocr.description || sourceDescription
              const coverSource = {
                lines: sourceLines,
                illustration: sourceDescription,
                ocrVersion: current.contentVersion,
              }
              set((state) => ({
                draft: { ...state.draft, coverSource, updatedAt: nowIso() },
                run: { ...state.run, cover: runEntry('running', 'brief') },
                statusMessage: '生成封面建议',
              }))
              // OCR 成功立刻落库，brief 失败或刷新后不会重复识别。
              await persistDraft()
            } else {
              ocrWarnings.push('原封面没有识别出文字，沿用现有封面文案')
            }
          } catch (error) {
            if (isAbort(error)) throw error
            ocrWarnings.push(`原封面识别失败，沿用现有封面文案：${messageOf(error)}`)
          }
          if (!isCurrentRun(epoch, draftId)) return
        } else if (hasOriginalCover && !current.coverSource && (sourceLines.length > 0 || sourceDescription)) {
          // 小红书等封面已在逐图 OCR 里：留一份快照，方便后续恢复。
          set((state) => ({
            draft: {
              ...state.draft,
              coverSource: { lines: sourceLines, illustration: sourceDescription },
              updatedAt: nowIso(),
            },
          }))
        }
        // 通用封面拆解：原图只在这里识图，提取完整版式、文字、角色、元素与画风清单。
        let coverSpec: CoverSpec | null = current.coverSpec ?? null
        let coverSpecProduced = false
        if (!coverSpec) {
          set((state) => ({
            run: {
              ...state.run,
              cover: runEntry('running', 'brief', {
                detail: '拆解封面版式与元素',
                startedAt: state.run.cover?.startedAt ?? Date.now(),
              }),
            },
            statusMessage: '拆解原封面版式与元素',
          }))
          const coverImage = await loadOriginalCoverDataUrl(get().draft, get().images, signal)
          if (coverImage) {
            try {
              const produced = await deconstructCoverSpec({
                dataUrl: coverImage,
                authorTerms: current.authorTerms,
                signal,
              })
              coverSpec = resolveCoverSpecOnRun(coverSpec, produced)
              coverSpecProduced = Boolean(produced)
            } catch (error) {
              if (isAbort(error)) throw error
              ocrWarnings.push(`原封面拆解失败，沿用旧版封面生成：${messageOf(error)}`)
            }
          } else {
            ocrWarnings.push('没有取得原封面图，沿用旧版封面生成')
          }
        }
        if (!isCurrentRun(epoch, draftId)) return
        const paragraphs = (current.noteContent?.segments ?? [])
          .filter((segment) => segment.selected)
          .map((segment) => segment.text)
        // 条数和标题都只认正文里的真实文字：数不出来就不给数字，标题必须引用事实现。
        const sourceTexts = [
          ...(current.noteContent?.segments.map((segment) => segment.text) ?? []),
          ...(current.noteContent?.images.flatMap((image) => image.textBlocks.map((block) => block.text)) ?? []),
          ...current.imagePlan.flatMap((plan) => plan.textLines),
        ]
        const episodeCount = countEpisodeFacts(sourceTexts)
        const facts = extractFacts(sourceTexts)
        const source = current.source
        const coverProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
          set((state) => ({
            run: {
              ...state.run,
              cover: runEntry('running', 'brief', {
                detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                startedAt: state.run.cover?.startedAt ?? Date.now(),
              }),
            },
            statusMessage: `封面建议 · 已接收 ${progress.contentChars} 字`,
          }))
        })
        const brief = await withProgress(coverProgress, () =>
          buildCoverBrief({
            source,
            summary: current.analysis?.summary,
            paragraphs,
            coverText: sourceLines,
            coverDescription: sourceDescription,
            episodeCount,
            facts,
            coverHook: current.generationConfig.coverHook === true,
            signal,
            onProgress: coverProgress.push,
          }),
        )
        if (!isCurrentRun(epoch, draftId)) return
        // 候选标题里的「6个」「第5条」也要过一遍校验，模型编的会被删掉；剩下的必须能对上真实素材。
        const titles = groundCoverTitles(sanitizeCandidateTitles(brief.titles, episodeCount), facts)
        const effectiveTitles = titles.length > 0 ? titles : brief.titles
        const selectedIndex =
          brief.selectedTitle === null ? null : Math.min(Math.max(0, brief.selectedTitle), effectiveTitles.length - 1)
        const specTitleLines = (coverSpec?.texts ?? [])
          .filter((text) => text.role === 'title' && text.text.trim())
          .slice()
          .sort((left, right) => left.box.y - right.box.y || left.box.x - right.box.x)
          .flatMap((text) =>
            text.text
              .split(/\r?\n+/)
              .map((line) => line.trim())
              .filter(Boolean),
          )
        const specTitle = specTitleLines.join('\n')
        const preferredTitle = specTitle || preferredOriginalCoverTitle(sourceLines)
        const selectedTitle =
          selectedIndex === null
            ? preferredTitle || originalCoverTitleOf(source)
            : (effectiveTitles[selectedIndex] ?? '')
        const mergedCoverLines = mergeCoverLines(brief.coverLines, sourceLines, selectedTitle, {
          preserveTitleCount: selectedIndex === null && Boolean(preferredTitle),
        })
        const merged = {
          ...brief,
          // 重新生成时沿用当前项目的期数显示开关，避免用户设置被重置。
          includeIssue: current.coverBrief?.includeIssue === true,
          titles: effectiveTitles,
          selectedTitle: selectedIndex,
          coverLines: mergedCoverLines,
          coverLine: mergedCoverLines[0]?.text || brief.coverLine,
        }
        const coverVersion = coverVersionOf(merged, coverLayoutOf(current))
        const coverCastSeed = coverSpecProduced ? nextCoverCastSeed(current.coverCastSeed) : current.coverCastSeed
        set((state) => ({
          draft: {
            ...state.draft,
            coverBrief: merged,
            coverVersion,
            confirmedCoverVersion: '',
            coverSpec,
            ...(coverCastSeed !== undefined ? { coverCastSeed } : {}),
            // 重新生成封面会改写交付正文和标题，旧的预览结果失效；
            // 文案确认只跟分析版本走，换封面不强制重新确认，否则单张和批量会被一起打断。
            previewedAt: '',
            warnings: [...new Set([...state.draft.warnings, ...ocrWarnings])].slice(0, 20),
            updatedAt: nowIso(),
          },
          run: { ...state.run, cover: runEntry('waiting', 'select') },
          statusMessage: coverSpec
            ? '封面版式已拆解，封面标题已生成，选一条或沿用原标题确认'
            : '封面标题已生成，选一条或沿用原标题确认',
          runningZh: false,
          error: null,
        }))
        await persistDraft()
      } catch (error) {
        if (!isCurrentRun(epoch, draftId)) return
        if (isAbort(error)) {
          set((state) => ({
            runningZh: false,
            statusMessage: '已停止',
            run: { ...state.run, cover: runEntry('aborted', 'brief') },
          }))
          return
        }
        const message = messageOf(error)
        set((state) => ({
          runningZh: false,
          statusMessage: message,
          error: message,
          run: { ...state.run, cover: runEntry('error', 'brief', { error: message }) },
        }))
      }
    },

    selectCoverTitle: (index) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief) return
      const selectedTitle = index === null ? null : Math.min(Math.max(0, Math.trunc(index)), brief.titles.length - 1)
      const title =
        selectedTitle === null
          ? preferredOriginalCoverTitle(current.coverSource?.lines ?? []) || originalCoverTitleOf(current.source)
          : stripHashtags(brief.titles[selectedTitle] ?? brief.titles[0] ?? '').trim()
      const lines = brief.coverLines.slice()
      const titleIndex = lines.findIndex((line) => line.role === 'title')
      const currentTitleLine = titleIndex >= 0 ? lines[titleIndex] : undefined
      if (title) {
        if (currentTitleLine) lines[titleIndex] = { ...currentTitleLine, text: title }
        else lines.unshift({ role: 'title', text: title, fromSource: false })
      } else if (titleIndex >= 0) {
        lines.splice(titleIndex, 1)
      }
      const next = { ...brief, selectedTitle, coverLines: lines.slice(0, 4), coverLine: title || brief.coverLine }
      const coverVersion = coverVersionOf(next, coverLayoutOf(current))
      if (current.confirmedCoverVersion) {
        if (current.coverBrief?.selectedTitle === selectedTitle && current.coverVersion === coverVersion) return
        const restored = coverVersion === current.confirmedCoverVersion
        set({
          draft: {
            ...current,
            coverBrief: next,
            coverVersion,
            updatedAt: nowIso(),
          },
          error: null,
          statusMessage: restored ? '已切回已确认的封面标题' : '已换标题，点「确认封面」后生效',
        })
        return
      }
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion,
          confirmedCoverVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          imagePlan: state.draft.imagePlan.map((plan) => (plan.role === 'cover' ? resetPlanOutput(plan) : plan)),
          updatedAt: nowIso(),
        },
        ...(coverIndex !== undefined
          ? {
              generated: withoutKey(state.generated, coverIndex),
              generatedPartial: withoutKey(state.generatedPartial, coverIndex),
            }
          : {}),
        run: { ...state.run, sample: undefined, batch: undefined, preview: undefined },
        error: null,
      }))
      // 首次点选直接确认；已经确认过封面时，换标题只更新选择，需要再点「确认封面」才生效。
      if (coverVersion) get().confirmCover()
    },

    updateCoverLine: (index, text) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief) return
      const next = editCoverLine(brief, index, text)
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next, coverLayoutOf(current)),
          confirmedCoverVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          imagePlan: state.draft.imagePlan.map((plan) => (plan.role === 'cover' ? resetPlanOutput(plan) : plan)),
          updatedAt: nowIso(),
        },
        ...(coverIndex !== undefined
          ? {
              generated: withoutKey(state.generated, coverIndex),
              generatedPartial: withoutKey(state.generatedPartial, coverIndex),
            }
          : {}),
        run: { ...state.run, sample: undefined, batch: undefined, preview: undefined },
        error: null,
      }))
    },

    setCoverIncludeIssue: (enabled) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief) return
      const nextIncludeIssue = enabled === true
      if ((brief.includeIssue === true) === nextIncludeIssue) return
      const next = { ...brief, includeIssue: nextIncludeIssue }
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next, coverLayoutOf(current)),
          confirmedCoverVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          imagePlan: state.draft.imagePlan.map((plan) => (plan.role === 'cover' ? resetPlanOutput(plan) : plan)),
          updatedAt: nowIso(),
        },
        ...(coverIndex !== undefined
          ? {
              generated: withoutKey(state.generated, coverIndex),
              generatedPartial: withoutKey(state.generatedPartial, coverIndex),
            }
          : {}),
        run: { ...state.run, sample: undefined, batch: undefined, preview: undefined },
        error: null,
        statusMessage: '期数显示已切换，请确认封面并重新生成样图',
      }))
      void persistDraft()
    },

    addCoverLine: (role) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief || brief.coverLines.length >= 4) return
      const next = {
        ...brief,
        coverLines: [...brief.coverLines, { role, text: '', fromSource: false }],
      }
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next, coverLayoutOf(current)),
          confirmedCoverVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          imagePlan: state.draft.imagePlan.map((plan) => (plan.role === 'cover' ? resetPlanOutput(plan) : plan)),
          updatedAt: nowIso(),
        },
        ...(coverIndex !== undefined
          ? {
              generated: withoutKey(state.generated, coverIndex),
              generatedPartial: withoutKey(state.generatedPartial, coverIndex),
            }
          : {}),
        run: { ...state.run, sample: undefined, batch: undefined, preview: undefined },
        error: null,
      }))
    },

    removeCoverLine: (index) => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief || brief.coverLines.length <= 1) return
      // 主标题行必须保留，否则封面图有正文没标题，交付标题也对不上。
      if (brief.coverLines[index]?.role === 'title') return
      const lines = brief.coverLines.filter((_, itemIndex) => itemIndex !== index)
      const next = { ...brief, coverLines: lines, coverLine: lines[0]?.text ?? brief.coverLine }
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next, coverLayoutOf(current)),
          confirmedCoverVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          imagePlan: state.draft.imagePlan.map((plan) => (plan.role === 'cover' ? resetPlanOutput(plan) : plan)),
          updatedAt: nowIso(),
        },
        ...(coverIndex !== undefined
          ? {
              generated: withoutKey(state.generated, coverIndex),
              generatedPartial: withoutKey(state.generatedPartial, coverIndex),
            }
          : {}),
        run: { ...state.run, sample: undefined, batch: undefined, preview: undefined },
        error: null,
      }))
    },

    resetCoverLinesFromSource: () => {
      const current = get().draft
      const brief = current.coverBrief
      const source = current.coverSource
      if (!brief || !source) return
      const preferredTitle = preferredOriginalCoverTitle(source.lines)
      const title = preferredTitle || coverLineTitleOf(brief, current.source?.title ?? '')
      const lines = mergeCoverLines([], source.lines, title, {
        preserveTitleCount: Boolean(preferredTitle),
      })
      const next = { ...brief, coverLines: lines, coverLine: lines[0]?.text ?? brief.coverLine }
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: next,
          coverVersion: coverVersionOf(next, coverLayoutOf(current)),
          confirmedCoverVersion: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          imagePlan: state.draft.imagePlan.map((plan) => (plan.role === 'cover' ? resetPlanOutput(plan) : plan)),
          updatedAt: nowIso(),
        },
        ...(coverIndex !== undefined
          ? {
              generated: withoutKey(state.generated, coverIndex),
              generatedPartial: withoutKey(state.generatedPartial, coverIndex),
            }
          : {}),
        run: { ...state.run, sample: undefined, batch: undefined, preview: undefined },
        error: null,
      }))
    },

    restoreOriginalCover: () => {
      const current = get().draft
      const source = current.coverSource
      if (!source) {
        set({ error: '还没有原封面快照' })
        return
      }
      const brief = current.coverBrief
      const preferredTitle = preferredOriginalCoverTitle(source.lines)
      const title =
        preferredTitle ||
        (brief ? coverLineTitleOf(brief, current.source?.title ?? '') : originalCoverTitleOf(current.source))
      const lines = mergeCoverLines([], source.lines, title, {
        preserveTitleCount: Boolean(preferredTitle),
      })
      const nextBrief = brief
        ? {
            ...brief,
            selectedTitle: null,
            coverLines: lines,
            coverLine: lines[0]?.text ?? brief.coverLine,
          }
        : brief
      const textLines = lines.map((line) => line.text).filter(Boolean)
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      const plans = current.imagePlan.map((plan) =>
        plan.role === 'cover'
          ? {
              ...resetPlanOutput(plan),
              textLines,
              illustration: source.illustration,
              structure: coverStructureOf(textLines, coverLayoutOf(current), !isQuoteCardDraft(current)),
            }
          : plan,
      )
      set({
        draft: {
          ...current,
          coverBrief: nextBrief,
          coverVersion: nextBrief ? coverVersionOf(nextBrief, coverLayoutOf(current)) : current.coverVersion,
          confirmedCoverVersion: '',
          imagePlan: plans,
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        generated: coverIndex !== undefined ? withoutKey(get().generated, coverIndex) : get().generated,
        generatedPartial:
          coverIndex !== undefined ? withoutKey(get().generatedPartial, coverIndex) : get().generatedPartial,
        run: { ...get().run, cover: undefined, sample: undefined, batch: undefined, preview: undefined },
        error: null,
        statusMessage: '已恢复原封面文案，请重新确认封面并生成样图',
      })
      void persistDraft()
    },

    applyCoverMode: async (mode) => {
      const current = get().draft
      if (!current.source || !current.noteContent) {
        set({ error: '还没有解析结果，先完成图片解析' })
        return
      }
      if (hasActiveImageTasks() || get().runningZh || get().autoRunning || get().pipelineRunning || get().restoring) {
        set({ error: '当前任务还在运行，先停止或等待完成' })
        return
      }
      if (coverModeOf(current) === mode) {
        if (current.coverDetection?.source === 'manual') return
        set((state) => ({
          draft: {
            ...state.draft,
            coverDetection: {
              mode,
              source: 'manual',
              reason: mode === 'first-image-cover' ? '首图是独立封面' : '首图是内容页，额外生成封面',
              contentVersion: state.draft.contentVersion,
            },
            updatedAt: nowIso(),
          },
        }))
        void persistDraft()
        return
      }
      const ctx = beginPlanRebuild()
      if (isCardDraft(current)) {
        set({ restoring: true, statusMessage: '正在切换封面来源并重排卡片', error: null })
        try {
          const modeSource = current.source
          const selectedFactIds = selectedFactIdsOf(current.imagePlan)
          const cards = await buildFactCards({
            source: modeSource,
            noteContent: current.noteContent,
            authorTerms: current.authorTerms,
            excludeImageIndexes: mode === 'first-image-cover' ? [0] : [],
            contentLayout: contentLayoutOf(current),
            signal: ctx.signal,
          })
          if (!isPlanRebuildCurrent(ctx)) return
          const plans = applyDeliveryFactSelection(
            layoutCardPlans({
              mode,
              cards: cardSeedsOfDraft(current, cards),
              cover: {
                sourceUrl: mode === 'first-image-cover' ? (modeSource.imageUrls[0] ?? '') : externalCoverUrl(current),
                illustration: '',
                textLines: [],
              },
            }),
            selectedFactIds,
            xhsContentCardMax(outroEnabled(current)),
          )
          if (!isPlanRebuildCurrent(ctx)) return
          await deleteLinkImagesByKinds(current.id, ['sample', 'generated'])
          if (!isPlanRebuildCurrent(ctx)) return
          const keepPlatformCoverSource =
            mode === 'extra-cover' &&
            hasExternalCover(modeSource) &&
            current.coverSource?.ocrVersion === current.contentVersion
              ? current.coverSource
              : null
          set((state) => ({
            draft: {
              ...state.draft,
              planVersion: 4,
              imagePlan: plans,
              coverDetection: {
                mode,
                source: 'manual',
                reason: mode === 'first-image-cover' ? '首图是独立封面' : '首图是内容页，额外生成封面',
                contentVersion: state.draft.contentVersion,
              },
              coverBrief: null,
              coverVersion: '',
              confirmedCoverVersion: '',
              coverSource: keepPlatformCoverSource,
              coverSpec: null,
              sampleVersion: '',
              confirmedSampleVersion: '',
              sampleCheck: null,
              previewedAt: '',
              updatedAt: nowIso(),
            },
            generated: {},
            generatedPartial: {},
            run: {
              ...state.run,
              cover: undefined,
              sample: undefined,
              batch: undefined,
              preview: undefined,
            },
            error: null,
            restoring: false,
            statusMessage:
              mode === 'first-image-cover'
                ? '已切换：首图作为封面，请重新生成并确认封面'
                : '已切换：保留全部原图，额外生成封面，请重新确认封面和样图',
          }))
          await persistDraft()
        } catch (error) {
          if (ctx.signal.aborted || isAbort(error)) {
            if (isCurrentRun(ctx.epoch, current.id) && ctx.seq === stopSeq) {
              set({ statusMessage: '已停止', restoring: false })
            }
            return
          }
          if (!isPlanRebuildCurrent(ctx)) return
          set({ error: `切换封面模式失败：${messageOf(error)}`, restoring: false })
        } finally {
          finishPlanRebuild(ctx.controller)
        }
        return
      }
      set({ restoring: true, statusMessage: '正在切换封面布局', error: null })
      try {
        const previousMode = coverModeOf(current)
        let seeds: PlanSeed[]
        let warning: string | null = null
        if (mode === 'first-image-cover' && previousMode === 'extra-cover') {
          const existingPages = pagePlansOf(current.imagePlan)
            .filter((plan) => plan.sourceIndex !== null)
            .map(seedOfPlan)
          if (existingPages.length > 0) {
            seeds = existingPages
          } else {
            const rebuilt = await rebuildContentSeedsFromNote(current, ctx.signal)
            if (!isPlanRebuildCurrent(ctx)) return
            seeds = rebuilt.seeds
            warning = rebuilt.warning
          }
        } else if (mode === 'extra-cover' && previousMode === 'first-image-cover') {
          const existingCover = coverPlanOf(current.imagePlan)
          const existingPages = pagePlansOf(current.imagePlan)
            .filter((plan) => plan.sourceIndex !== null)
            .map(seedOfPlan)
          if (
            !isCoverConfirmed(current) &&
            existingCover &&
            existingCover.sourceIndex === 0 &&
            existingCover.textLines.length > 0
          ) {
            seeds = [seedOfPlan(existingCover), ...existingPages]
          } else {
            const rebuilt = await rebuildContentSeedsFromNote(current, ctx.signal)
            if (!isPlanRebuildCurrent(ctx)) return
            warning = rebuilt.warning
            const existing = new Map(
              existingPages
                .filter((plan) => plan.sourceIndex !== null)
                .map((plan) => [plan.sourceIndex as number, plan]),
            )
            seeds = rebuilt.seeds.map((seed) => {
              if (seed.sourceIndex === null) return seed
              const existingSeed = existing.get(seed.sourceIndex)
              return existingSeed && existingSeed.textLines.length > 0 ? existingSeed : seed
            })
          }
        } else {
          const existingPages = pagePlansOf(current.imagePlan)
            .filter((plan) => plan.sourceIndex !== null)
            .map(seedOfPlan)
          if (existingPages.length > 0) {
            seeds = existingPages
          } else {
            const rebuilt = await rebuildContentSeedsFromNote(current, ctx.signal)
            if (!isPlanRebuildCurrent(ctx)) return
            seeds = rebuilt.seeds
            warning = rebuilt.warning
          }
        }
        const plans = layoutPlansForCoverMode({
          mode,
          pages: seeds,
          cover:
            mode === 'extra-cover' ? { sourceUrl: externalCoverUrl(current), illustration: '', textLines: [] } : null,
        })
        if (!isPlanRebuildCurrent(ctx)) return
        await deleteLinkImagesByKinds(current.id, ['sample', 'generated'])
        if (!isPlanRebuildCurrent(ctx)) return
        const keepPlatformCoverSource =
          mode === 'extra-cover' &&
          hasExternalCover(current.source) &&
          current.coverSource?.ocrVersion === current.contentVersion
            ? current.coverSource
            : null
        set((state) => ({
          draft: {
            ...state.draft,
            imagePlan: plans,
            coverDetection: {
              mode,
              source: 'manual',
              reason: mode === 'first-image-cover' ? '首图是独立封面' : '首图是内容页，额外生成封面',
              contentVersion: state.draft.contentVersion,
            },
            coverBrief: null,
            coverVersion: '',
            confirmedCoverVersion: '',
            coverSource: keepPlatformCoverSource,
            coverSpec: null,
            sampleVersion: '',
            confirmedSampleVersion: '',
            sampleCheck: null,
            previewedAt: '',
            ...(warning ? { warnings: [...new Set([...state.draft.warnings, warning])].slice(0, 20) } : {}),
            updatedAt: nowIso(),
          },
          generated: {},
          generatedPartial: {},
          run: {
            ...state.run,
            cover: undefined,
            sample: undefined,
            batch: undefined,
            preview: undefined,
          },
          error: null,
          restoring: false,
          statusMessage:
            mode === 'first-image-cover'
              ? '已切换：首图作为封面，请重新生成并确认封面'
              : '已切换：保留全部原图，额外生成封面，请重新确认封面和样图',
        }))
        await persistDraft()
      } catch (error) {
        if (ctx.signal.aborted || isAbort(error)) {
          if (isCurrentRun(ctx.epoch, current.id) && ctx.seq === stopSeq) {
            set({ statusMessage: '已停止', restoring: false })
          }
          return
        }
        if (!isPlanRebuildCurrent(ctx)) return
        set({ error: `切换封面模式失败：${messageOf(error)}`, restoring: false })
      } finally {
        finishPlanRebuild(ctx.controller)
      }
    },

    rebuildCardPlans: async () => {
      const current = get().draft
      if (!current.source || !current.noteContent) {
        set({ error: '还没有解析结果，先完成图片解析' })
        return
      }
      if (hasActiveImageTasks() || get().runningZh || get().pipelineRunning || get().restoring) {
        set({ error: '当前任务还在运行，先停止或等待完成' })
        return
      }
      const ctx = beginPlanRebuild()
      const draftId = ctx.draftId
      const mode = coverModeOf(current)
      set({ restoring: true, statusMessage: '正在重新整理金句卡计划', error: null })
      try {
        const cards = await buildFactCards({
          source: current.source,
          noteContent: current.noteContent,
          authorTerms: current.authorTerms,
          excludeImageIndexes: mode === 'first-image-cover' ? [0] : [],
          contentLayout: contentLayoutOf(current),
          signal: ctx.signal,
        })
        if (!isPlanRebuildCurrent(ctx)) return
        const existingCover = coverPlanOf(current.imagePlan)
        const selectedFactIds = selectedFactIdsOf(current.imagePlan)
        let plans = layoutCardPlans({
          mode,
          cards: cardSeedsOfDraft(current, cards),
          cover: existingCover
            ? {
                sourceUrl: existingCover.sourceUrl,
                illustration: existingCover.illustration,
                textLines: existingCover.textLines.slice(),
                structure: existingCover.structure,
              }
            : {
                sourceUrl:
                  mode === 'first-image-cover' ? (current.source.imageUrls[0] ?? '') : externalCoverUrl(current),
                illustration: '',
                textLines: [],
              },
        })
        plans = applyDeliveryFactSelection(plans, selectedFactIds, xhsContentCardMax(outroEnabled(current)))
        if (!isPlanRebuildCurrent(ctx)) return
        await deleteLinkImagesByKinds(draftId, ['sample', 'generated'])
        if (!isPlanRebuildCurrent(ctx)) return
        set((state) => ({
          draft: {
            ...state.draft,
            planVersion: 4,
            imagePlan: plans,
            confirmedCoverVersion: '',
            sampleVersion: '',
            confirmedSampleVersion: '',
            sampleCheck: null,
            previewedAt: '',
            updatedAt: nowIso(),
          },
          generated: {},
          generatedPartial: {},
          run: {
            ...state.run,
            sample: undefined,
            batch: undefined,
            preview: undefined,
          },
          restoring: false,
          error: null,
          statusMessage: '已重新整理为金句卡计划，请确认封面并重新生成样图',
        }))
        await persistDraft()
      } catch (error) {
        if (ctx.signal.aborted || isAbort(error)) {
          if (isCurrentRun(ctx.epoch, draftId) && ctx.seq === stopSeq) {
            set({ restoring: false, statusMessage: '已停止' })
          }
          return
        }
        if (!isPlanRebuildCurrent(ctx)) return
        set({ restoring: false, error: `重新整理卡片计划失败：${messageOf(error)}` })
      } finally {
        finishPlanRebuild(ctx.controller)
      }
    },

    setCoverLayout: (layout) => {
      const current = get().draft
      const nextLayout: LinkCoverLayout = layout === 'two-panel' ? 'two-panel' : DEFAULT_COVER_LAYOUT
      if (coverLayoutOf(current) === nextLayout) return
      const brief = current.coverBrief
      const coverVersion = brief ? coverVersionOf(brief, nextLayout) : current.coverVersion
      const coverIndex = current.imagePlan.find((plan) => plan.role === 'cover')?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      const updatePlan = (plan: LinkImagePlan): LinkImagePlan =>
        plan.role === 'cover'
          ? {
              ...resetPlanOutput(plan),
              structure: coverStructureOf(plan.textLines, nextLayout, !isQuoteCardDraft(current)),
            }
          : plan
      set((state) => ({
        draft: {
          ...state.draft,
          coverLayout: nextLayout,
          coverVersion,
          confirmedCoverVersion: '',
          imagePlan: state.draft.imagePlan.map(updatePlan),
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        generated: coverIndex !== undefined ? withoutKey(state.generated, coverIndex) : state.generated,
        generatedPartial:
          coverIndex !== undefined ? withoutKey(state.generatedPartial, coverIndex) : state.generatedPartial,
        run: {
          ...state.run,
          cover: undefined,
          sample: undefined,
          batch: undefined,
          preview: undefined,
        },
        error: null,
        statusMessage:
          nextLayout === 'two-panel'
            ? '封面已切换为上下双格，请重新确认封面并生成样图'
            : '封面已切换为独立版式，请重新确认封面并生成样图',
      }))
      void persistDraft()
    },

    setContentLayout: (layout) => {
      const current = get().draft
      const nextLayout: LinkContentLayout = layout === 'single' || layout === 'double' ? layout : DEFAULT_CONTENT_LAYOUT
      if (contentLayoutOf(current) === nextLayout) return
      const label = nextLayout === 'single' ? '只用单格' : nextLayout === 'double' ? '上下双格' : '跟随解析'
      const canPlan = Boolean(current.source && current.noteContent)
      const canRebuild =
        canPlan && !hasActiveImageTasks() && !get().runningZh && !get().pipelineRunning && !get().restoring
      set((state) => ({
        draft: {
          ...state.draft,
          contentLayout: nextLayout,
          imagePlan: canRebuild ? state.draft.imagePlan : state.draft.imagePlan.filter((plan) => plan.role === 'cover'),
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        generated: {},
        generatedPartial: {},
        run: {
          ...state.run,
          sample: undefined,
          batch: undefined,
          preview: undefined,
        },
        error: null,
        statusMessage: canRebuild
          ? `内容卡版式已切换为${label}，正在重新整理卡片计划`
          : canPlan
            ? `内容卡版式已切换为${label}，请等当前任务结束后重新整理卡片计划`
            : `内容卡版式已切换为${label}，解析完成后按该版式规划`,
      }))
      void persistDraft()
      if (canRebuild) void get().rebuildCardPlans()
    },

    setCardDeliverySelected: (index, selected) => {
      const current = get().draft
      if (get().batchRunning || hasActiveImageTasks() || get().runningZh) {
        set({ error: '图片生成中，请等当前任务结束后再调整交付勾选' })
        return
      }
      const target = current.imagePlan.find((plan) => plan.index === index)
      if (target?.role !== 'page') return
      if (isDeliverySelected(target) === selected) return
      const selectedCount = pagePlansOf(current.imagePlan).filter(isDeliverySelected).length
      const contentCardMax = xhsContentCardMax(outroEnabled(current))
      if (selected && selectedCount >= contentCardMax) {
        set({
          error: `小红书单篇最多交付 ${contentCardMax} 张内容卡片（${outroEnabled(current) ? '封面和收尾图占 2 张' : '加 1 张封面'}共 ${contentCardMax + (outroEnabled(current) ? 2 : 1)} 张），请先取消其他卡片`,
        })
        return
      }
      const updatePlans = (plans: LinkImagePlan[]): LinkImagePlan[] =>
        plans.map((plan) =>
          plan.role === 'page' && plan.index === index ? { ...plan, deliverySelected: selected } : plan,
        )
      set((state) => ({
        draft: {
          ...state.draft,
          imagePlan: updatePlans(state.draft.imagePlan),
          previewedAt: '',
          updatedAt: nowIso(),
        },
        run: { ...state.run, preview: undefined },
        error: null,
        statusMessage: selected ? `卡片 ${index} 已加入交付` : `卡片 ${index} 已移出交付`,
      }))
      void persistDraft()
    },

    setAllCardDeliverySelected: (selected) => {
      const current = get().draft
      if (get().batchRunning || hasActiveImageTasks() || get().runningZh) {
        set({ error: '图片生成中，请等当前任务结束后再调整交付勾选' })
        return
      }
      const pages = pagePlansOf(current.imagePlan)
      if (pages.length === 0) return
      const contentCardMax = xhsContentCardMax(outroEnabled(current))
      const nextImagePlan = applyAllDeliverySelection(current.imagePlan, selected, contentCardMax)
      const changed = nextImagePlan.some((plan, index) => {
        const previous = current.imagePlan[index]
        return previous ? isDeliverySelected(previous) !== isDeliverySelected(plan) : false
      })
      if (!changed) return
      const capped = selected && pages.length > contentCardMax
      const statusMessage = !selected
        ? '已取消全选内容卡片'
        : capped
          ? `单篇最多交付 ${contentCardMax} 张内容卡片，已全选前 ${contentCardMax} 张`
          : `已全选全部 ${pages.length} 张内容卡片`
      set((state) => ({
        draft: {
          ...state.draft,
          imagePlan: nextImagePlan,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        run: { ...state.run, preview: undefined },
        error: null,
        statusMessage,
      }))
      void persistDraft()
    },

    rerollCoverCast: () => {
      const current = get().draft
      if (get().runningZh || get().batchRunning || hasActiveImageTasks()) {
        set({ error: '当前任务运行中，先停止或等待完成' })
        return
      }
      if (!current.coverSpec) {
        set({ error: '当前封面还没有拆解规格，请先生成封面建议' })
        return
      }
      const state = get()
      const coverIndexes = new Set(current.imagePlan.filter((plan) => plan.role === 'cover').map((plan) => plan.index))
      const isCoverIndex = (key: string): boolean => coverIndexes.has(Number(key))
      for (const [key, url] of Object.entries(state.generated)) {
        if (isCoverIndex(key) && url.startsWith('blob:')) URL.revokeObjectURL(url)
      }
      const nextGenerated = Object.fromEntries(Object.entries(state.generated).filter(([key]) => !isCoverIndex(key)))
      const nextPartial = Object.fromEntries(
        Object.entries(state.generatedPartial).filter(([key]) => !isCoverIndex(key)),
      )
      set((prev) => ({
        draft: {
          ...prev.draft,
          coverCastSeed: nextCoverCastSeed(prev.draft.coverCastSeed),
          imagePlan: resetPlanOutputsForRole(prev.draft.imagePlan, 'cover'),
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        generated: nextGenerated,
        generatedPartial: nextPartial,
        run: { ...prev.run, sample: undefined, batch: undefined, preview: undefined },
        error: null,
        statusMessage: '封面人物已重新随机，请重新生成样图',
      }))
      void deleteLinkImagesByIndexes(current.id, coverIndexes).catch((error) => {
        console.warn('[工作流] 删除旧封面生成图失败', error)
      })
      void persistDraft()
    },

    confirmCover: () => {
      const current = get().draft
      const brief = current.coverBrief
      if (!brief) {
        set({ error: '还没有封面标题，先生成一次' })
        return
      }
      const coverVersion = coverVersionOf(brief, coverLayoutOf(current))
      if (!coverVersion) {
        set({ error: '封面标题为空，请重新生成' })
        return
      }
      const title = coverLineTitleOf(brief, current.source?.title ?? '')
      const visibleLines = visibleCoverLines(brief)
      const titleLines = visibleLines.filter((line) => line.role === 'title' && line.text.trim())
      const lines =
        titleLines.length > 0 ? titleLines : title ? [{ role: 'title' as const, text: title, fromSource: false }] : []
      const textLines = lines.map((line) => stripHashtags(line.text).trim()).filter(Boolean)
      if (textLines.length === 0) {
        const fallback = stripHashtags(
          brief.coverLine && !isNoiseCoverLine(brief.coverLine) ? brief.coverLine : title,
        ).trim()
        if (fallback) textLines.push(fallback)
      }
      const mode = coverModeOf(current)
      const basePlans = current.imagePlan.length > 0 ? current.imagePlan : fallbackPlansFor(current)
      const existingCover = coverPlanOf(basePlans)
      const hasOriginalCover =
        mode === 'first-image-cover' || (current.source ? hasExternalCover(current.source) : false)
      // 覆盖前留一份原封面快照，之后可以随时恢复；合成封面没有原图，不生成快照。
      const coverSource =
        current.coverSource ??
        (hasOriginalCover && existingCover
          ? { lines: existingCover.textLines.slice(), illustration: existingCover.illustration }
          : null)
      const plans = basePlans.map((plan) =>
        plan.role === 'cover'
          ? {
              ...resetPlanOutput(plan),
              illustration: brief.coverVisual || plan.illustration,
              textLines: textLines.filter(Boolean),
              structure: coverStructureOf(
                textLines.filter(Boolean),
                coverLayoutOf(current),
                !isQuoteCardDraft(current),
              ),
            }
          : plan,
      )
      const coverIndex = coverPlanOf(plans)?.index
      const coverUrl = coverIndex !== undefined ? get().generated[coverIndex] : undefined
      if (coverUrl?.startsWith('blob:')) URL.revokeObjectURL(coverUrl)
      set((state) => ({
        draft: {
          ...state.draft,
          coverBrief: brief,
          coverVersion,
          confirmedCoverVersion: coverVersion,
          coverSource,
          imagePlan: plans,
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        ...(coverIndex !== undefined
          ? {
              generated: withoutKey(state.generated, coverIndex),
              generatedPartial: withoutKey(state.generatedPartial, coverIndex),
            }
          : {}),
        run: {
          ...state.run,
          cover: isConfirmed(state.draft) ? doneRun('confirm') : runEntry('waiting', 'confirm'),
          sample: undefined,
          batch: undefined,
          preview: undefined,
        },
        error: null,
        statusMessage: '封面已确认，可以生成样图',
      }))
      void persistDraft()
    },

    confirmAnalysis: async () => {
      const seq = stopSeq
      const epoch = runEpoch
      const current = get().draft
      if (!current.analysis) {
        set({ error: '还没有分析结果' })
        return
      }
      if (current.analysisVersion !== current.contentVersion) {
        set({ error: '内容已更新，请重新分析后再确认' })
        return
      }
      // 封面标题决定最终交付的标题、正文和标签，没有生成封面不允许确认。
      if (!current.coverBrief) {
        set({ error: '先生成封面标题再确认', selected: 'cover' })
        return
      }
      set((state) => ({
        draft: { ...state.draft, confirmedVersion: state.draft.analysisVersion, updatedAt: nowIso() },
        run: { ...state.run, cover: isCoverConfirmed(state.draft) ? doneRun('confirm') : state.run.cover },
        error: null,
        statusMessage: '已确认文案',
      }))
      await persistDraft()
      if (stopSeq !== seq || epoch !== runEpoch) return
      const nextSelected = isCoverConfirmed(get().draft) ? 'sample' : 'cover'
      set({
        ...selectionPatch(get(), nextSelected),
        statusMessage: isCoverConfirmed(get().draft) ? '文案已确认，可以生成样图' : '已确认文案，确认封面后继续',
      })
    },

    updateGenerationConfig: (patch) => {
      if (
        get().runningZh ||
        get().autoRunning ||
        get().pipelineRunning ||
        get().restoring ||
        get().batchRunning ||
        hasActiveImageTasks() ||
        roleReplaceController
      ) {
        set({ error: '当前任务运行中，先停止或等待完成' })
        return
      }
      const current = get().draft
      const next: GenerationConfig = { ...current.generationConfig, ...patch }
      if (
        next.styleNote === current.generationConfig.styleNote &&
        next.useReference === current.generationConfig.useReference &&
        next.coverUseReference === current.generationConfig.coverUseReference &&
        next.signature === current.generationConfig.signature &&
        next.size === current.generationConfig.size &&
        next.coverHook === current.generationConfig.coverHook
      ) {
        return
      }
      const coverHookChanged = next.coverHook !== current.generationConfig.coverHook
      revokeGeneratedUrls()
      set((state) => ({
        draft: {
          ...state.draft,
          generationConfig: next,
          imagePlan: resetPlanOutputs(state.draft.imagePlan),
          ...(coverHookChanged
            ? {
                coverBrief: null,
                coverVersion: '',
                confirmedCoverVersion: '',
                coverSpec: null,
              }
            : {}),
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        generated: {},
        generatedPartial: {},
        run: {
          ...state.run,
          ...(coverHookChanged ? { cover: undefined } : {}),
          sample: undefined,
          batch: undefined,
          preview: undefined,
        },
        statusMessage: coverHookChanged
          ? '封面钩子模式已切换，请重新生成封面建议'
          : '生成配置已修改，请重新生成并确认样图',
        error: null,
      }))
      schedulePersist()
    },

    updateRoleReplaceConfig: async (patch) => {
      if (roleReplaceController || get().run.replace?.status === 'running') {
        set({ error: '角色替换进行中，先停止或等待完成' })
        return
      }
      const current = get().draft
      const prev = current.roleReplace ?? DEFAULT_ROLE_REPLACE_CONFIG
      const next: RoleReplaceConfig = { ...prev, ...patch }
      const normalized: RoleReplaceConfig = {
        enabled: next.enabled === true,
        characterId: next.characterId || null,
        referenceImageIds: [...new Set(next.referenceImageIds ?? [])].slice(0, 3),
        prompt: (next.prompt ?? '').slice(0, 4_000),
      }
      if (
        normalized.enabled === prev.enabled &&
        normalized.characterId === prev.characterId &&
        normalized.prompt === prev.prompt &&
        normalized.referenceImageIds.length === prev.referenceImageIds.length &&
        normalized.referenceImageIds.every((id, index) => id === prev.referenceImageIds[index])
      ) {
        return
      }
      const switchingOff = prev.enabled && !normalized.enabled
      const switchingOn = !prev.enabled && normalized.enabled
      const hasOutputs =
        current.imagePlan.length > 0 ||
        Boolean(current.roleReplaceVersion) ||
        Boolean(current.previewedAt) ||
        Object.keys(get().generated).length > 0
      if (!switchingOff && !switchingOn && !hasOutputs) {
        set((state) => ({
          draft: { ...state.draft, roleReplace: normalized, updatedAt: nowIso() },
          run: { ...state.run, replace: undefined },
          statusMessage: normalized.enabled ? '角色替换配置已更新，请重新开始替换' : '已关闭角色替换，恢复原生成链路',
          error: null,
        }))
        schedulePersist()
        return
      }
      revokeGeneratedUrls()
      set((state) => ({
        draft: {
          ...state.draft,
          roleReplace: normalized,
          roleReplaceVersion: '',
          imagePlan: [],
          previewedAt: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          ...(switchingOff || switchingOn
            ? {
                analysis: null,
                analysisVersion: '',
                confirmedVersion: '',
                coverBrief: null,
                coverVersion: '',
                confirmedCoverVersion: '',
                coverSource: null,
                coverSpec: null,
                planVersion: 0,
              }
            : {}),
          updatedAt: nowIso(),
        },
        generated: {},
        generatedPartial: {},
        run: { ...state.run, replace: undefined, sample: undefined, batch: undefined, preview: undefined },
        statusMessage: normalized.enabled ? '角色替换配置已更新，请重新开始替换' : '已关闭角色替换，恢复原生成链路',
        error: null,
      }))
      await deleteLinkImagesByKinds(current.id, ['sample', 'generated'])
      schedulePersist()
    },

    updateDeliveryConfig: (patch) => {
      const current = get().draft
      const prev = current.deliveryConfig ?? DEFAULT_DELIVERY_CONFIG
      const next: LinkDeliveryConfig = { ...prev, ...patch }
      if (next.appendOutro === prev.appendOutro) return
      if (next.appendOutro) {
        const selectedPages = current.imagePlan.filter(
          (plan) => plan.role === 'page' && isDeliverySelected(plan),
        ).length
        const contentCardMax = xhsContentCardMax(true)
        if (selectedPages > contentCardMax) {
          set({
            error: `附加收尾图后最多交付 ${contentCardMax} 张内容卡片，请先取消 ${selectedPages - contentCardMax} 张内容卡片`,
          })
          return
        }
      }
      set((state) => ({
        draft: {
          ...state.draft,
          deliveryConfig: next,
          previewedAt: '',
          updatedAt: nowIso(),
        },
        run: { ...state.run, preview: undefined },
        statusMessage: next.appendOutro ? '已开启固定收尾图，将作为最后一张追加到交付图' : '已关闭固定收尾图',
        error: null,
      }))
      void persistDraft()
    },

    runRoleReplace: async () => {
      const empty = (): LinkBatchRunResult => ({ aborted: false, targets: 0, done: 0, failed: 0, stopped: 0 })
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      const seq = stopSeq
      const source = current.source
      if (!isRoleReplaceMode(current)) {
        set({ error: '先在角色替换节点启用角色替换', selected: 'replace' })
        return empty()
      }
      if (!source || source.imageUrls.length === 0) {
        set({ error: '还没有原帖图片，先抓取链接', selected: 'replace' })
        return empty()
      }
      if (!isRoleReplaceReady(current.roleReplace)) {
        set({ error: '先选择角色卡和参考图，再开始替换', selected: 'replace' })
        return empty()
      }
      if (!current.noteContent) {
        set({ error: '先完成图片解析，再开始角色替换', selected: 'replace' })
        return empty()
      }
      if (get().runningZh || get().pipelineRunning || get().restoring || roleReplaceController) {
        set({ error: '当前任务还在运行，先点「停止」再开始' })
        return empty()
      }

      const previousRolePlans = current.imagePlan
      const roleReplaceRetry = isRoleReplaceRetry({
        plans: previousRolePlans,
        roleReplaceVersion: current.roleReplaceVersion,
        previewedAt: current.previewedAt,
      })
      const previousRoleFailures = roleReplaceFailureSummary(previousRolePlans)
      let prompt = effectiveRoleReplacePrompt(current.roleReplace)
      const referenceImageIds = roleReplaceReferenceIds(current.roleReplace)
      const plans = buildRoleReplacePlans(source, outroEnabled(current))
      const controller = new AbortController()
      roleReplaceController = controller
      const signal = controller.signal
      const cancelled = (): boolean =>
        signal.aborted || seq !== stopSeq || epoch !== runEpoch || get().draft.id !== draftId
      const cleanupController = (): void => {
        if (roleReplaceController === controller) roleReplaceController = null
      }
      const stopResult = (stage: 'ref' | 'generate'): LinkBatchRunResult => {
        cleanupController()
        if (epoch === runEpoch && get().draft.id === draftId) {
          set((state) => ({
            run: { ...state.run, replace: runEntry('aborted', stage, { done: 0, total: plans.length }) },
          }))
        }
        return empty()
      }
      const failPrep = (message: string, selectedReplace = false): LinkBatchRunResult => {
        cleanupController()
        if (epoch === runEpoch && get().draft.id === draftId) {
          set((state) => ({
            error: message,
            statusMessage: message,
            ...(selectedReplace ? { selected: 'replace' as LinkNodeId } : {}),
            run: { ...state.run, replace: runEntry('error', 'ref', { error: message, total: plans.length }) },
          }))
        }
        return empty()
      }

      set((state) => ({
        run: {
          ...state.run,
          replace: runEntry('running', 'ref', { done: 0, total: plans.length }),
          preview: undefined,
        },
        statusMessage: '准备角色参考图',
        error: null,
        ...selectionPatch(state, 'replace'),
      }))

      let characterName = ''
      const referenceDataUrls: string[] = []
      try {
        const characters = await listCharacters()
        if (cancelled()) return stopResult('ref')
        const card = characters.find((item) => item.id === current.roleReplace.characterId)
        if (!card) return failPrep('所选角色卡不存在，请重新选择角色', true)
        characterName = card.name
        for (const imageId of referenceImageIds) {
          if (cancelled()) return stopResult('ref')
          const image = await getCharacterImage(imageId)
          if (cancelled()) return stopResult('ref')
          if (!image) continue
          referenceDataUrls.push(await blobToDataUrl(image.blob))
          if (cancelled()) return stopResult('ref')
        }
      } catch (error) {
        if (signal.aborted || isAbort(error) || seq !== stopSeq || epoch !== runEpoch || get().draft.id !== draftId) {
          return stopResult('ref')
        }
        return failPrep(`读取角色参考图失败：${messageOf(error)}`, true)
      }
      if (cancelled()) return stopResult('ref')
      if (referenceDataUrls.length === 0) return failPrep('角色参考图读取失败，请重新选择参考图', true)

      const sourceImages = get().images.slice()
      for (let index = 0; index < source.imageUrls.length; index += 1) {
        if (cancelled()) return stopResult('ref')
        if (sourceImages[index]?.startsWith('data:image')) continue
        const url = source.imageUrls[index]
        if (!url) continue
        try {
          const blob = await fetchLinkImage(url, signal)
          sourceImages[index] = await blobToDataUrl(blob)
        } catch (error) {
          if (signal.aborted || isAbort(error) || cancelled()) return stopResult('ref')
          /* 单张原图下载失败时由对应计划报错 */
        }
      }
      if (cancelled()) return stopResult('ref')
      if (roleReplaceRetry) {
        set({ statusMessage: 'AI 正在改写并丰富角色替换提示词…' })
        try {
          prompt = await rewriteRoleReplacePrompt({
            prompt,
            characterName,
            sourceTitle: source.title,
            failures: previousRoleFailures,
            attempt: 1,
            forbiddenTerms: current.authorTerms,
            signal,
          })
        } catch (error) {
          if (signal.aborted || isAbort(error) || cancelled()) return stopResult('ref')
          cleanupController()
          if (epoch === runEpoch && get().draft.id === draftId) {
            const message = `角色替换提示词改写失败：${messageOf(error)}`
            set((state) => ({
              error: message,
              statusMessage: message,
              run: {
                ...state.run,
                replace: runEntry('error', 'generate', { error: message, total: plans.length }),
              },
            }))
          }
          return empty()
        }
      }
      if (cancelled()) return stopResult('ref')
      set({ images: sourceImages })

      revokeGeneratedUrls()
      set((state) => ({
        draft: {
          ...state.draft,
          imagePlan: plans,
          roleReplaceVersion: '',
          previewedAt: '',
          sampleVersion: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
          updatedAt: nowIso(),
        },
        generated: {},
        generatedPartial: {},
        statusMessage: `角色替换 0/${plans.length}`,
        error: null,
        ...selectionPatch(state, 'replace'),
        run: {
          ...state.run,
          replace: runEntry('running', 'generate', {
            done: 0,
            total: plans.length,
            startedAt: Date.now(),
          }),
          preview: undefined,
        },
      }))
      try {
        await deleteLinkImagesByKinds(draftId, ['sample', 'generated'])
      } catch (error) {
        cleanupController()
        if (epoch === runEpoch && get().draft.id === draftId) {
          const message = messageOf(error)
          set((state) => ({
            error: message,
            statusMessage: message,
            run: { ...state.run, replace: runEntry('error', 'generate', { error: message, total: plans.length }) },
          }))
        }
        return empty()
      }
      if (cancelled()) return stopResult('generate')

      let done = 0
      let failed = 0
      let stopped = 0
      const failures: string[] = []
      const queue = plans.slice()

      const worker = async (): Promise<void> => {
        for (;;) {
          if (cancelled()) return
          const plan = queue.shift()
          if (!plan) return
          const sourceIndex = plan.sourceIndex
          const sourceDataUrl = sourceIndex === null ? '' : sourceImages[sourceIndex]
          if (!sourceDataUrl?.startsWith('data:image')) {
            failed += 1
            failures.push(`第 ${plan.index + 1} 张：原图未下载`)
            set((state) => ({
              draft: {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.index === plan.index
                    ? { ...item, status: 'error' as const, error: '原图未下载', stopped: false }
                    : item,
                ),
                updatedAt: nowIso(),
              },
            }))
            continue
          }
          const partialThrottle = createProgressThrottle<string>((dataUrl) => {
            set((state) => ({
              generatedPartial: { ...state.generatedPartial, [plan.index]: dataUrl },
            }))
          }, 150)
          try {
            const result = await generateRoleReplaceImage({
              sourceDataUrl,
              referenceDataUrls,
              prompt,
              characterName,
              planIndex: plan.index,
              signal,
              onPartial: (dataUrl) => partialThrottle.push(dataUrl),
            })
            if (cancelled()) return
            const saved = await putLinkImageDataUrl({
              draftId,
              index: plan.index,
              kind: 'generated',
              dataUrl: result.dataUrl,
            })
            if (cancelled()) return
            done += 1
            set((state) => ({
              draft: {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.index === plan.index
                    ? { ...item, imageId: saved.id, status: 'done' as const, error: null, stopped: false }
                    : item,
                ),
                updatedAt: nowIso(),
              },
              generated: { ...state.generated, [plan.index]: result.dataUrl },
              generatedPartial: withoutKey(state.generatedPartial, plan.index),
              statusMessage: `角色替换 ${done}/${plans.length}`,
              run: {
                ...state.run,
                replace: runEntry('running', 'generate', {
                  done,
                  total: plans.length,
                  startedAt: state.run.replace?.startedAt ?? Date.now(),
                }),
              },
            }))
            await persistDraft()
          } catch (error) {
            const aborted = isAbort(error) || signal.aborted || seq !== stopSeq
            if (!isCurrentRun(epoch, draftId) || epoch !== runEpoch) return
            if (aborted) {
              stopped += 1
              set((state) => ({
                draft: {
                  ...state.draft,
                  imagePlan: state.draft.imagePlan.map((item) =>
                    item.index === plan.index ? { ...item, status: 'idle' as const, error: null, stopped: true } : item,
                  ),
                  updatedAt: nowIso(),
                },
                generatedPartial: withoutKey(state.generatedPartial, plan.index),
              }))
              return
            }
            const message = messageOf(error)
            failed += 1
            failures.push(`第 ${plan.index + 1} 张：${message}`)
            set((state) => ({
              draft: {
                ...state.draft,
                imagePlan: state.draft.imagePlan.map((item) =>
                  item.index === plan.index
                    ? { ...item, status: 'error' as const, error: message, stopped: false }
                    : item,
                ),
                updatedAt: nowIso(),
              },
              generatedPartial: withoutKey(state.generatedPartial, plan.index),
            }))
            await persistDraft()
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(2, plans.length) }, () => worker()))
      cleanupController()
      if (!isCurrentRun(epoch, draftId)) return empty()
      const after = get().draft
      const aborted = signal.aborted || seq !== stopSeq
      if (aborted) {
        set((state) => ({
          draft: {
            ...state.draft,
            imagePlan: state.draft.imagePlan.map((plan) =>
              plan.status === 'generating' ? { ...plan, status: 'idle' as const, stopped: true } : plan,
            ),
            updatedAt: nowIso(),
          },
          run: { ...state.run, replace: runEntry('aborted', 'generate', { done, total: plans.length }) },
          statusMessage: '已停止角色替换',
          error: null,
        }))
        await persistDraft()
        return { aborted: true, targets: plans.length, done, failed, stopped }
      }
      if (failed > 0) {
        const message = failures[0] ?? `有 ${failed} 张图片替换失败`
        set((state) => ({
          run: {
            ...state.run,
            replace: runEntry('error', 'generate', {
              done,
              total: plans.length,
              error: message,
              startedAt: state.run.replace?.startedAt ?? Date.now(),
            }),
          },
          statusMessage: `角色替换完成 ${done}/${plans.length}，${failed} 张失败`,
          error: message,
        }))
        await persistDraft()
        return { aborted: false, targets: plans.length, done, failed, stopped }
      }
      const version = roleReplaceVersionOf({
        contentVersion: after.contentVersion,
        config: after.roleReplace,
        imageUrls: source.imageUrls,
      })
      set((state) => ({
        draft: { ...state.draft, roleReplaceVersion: version, updatedAt: nowIso() },
        run: { ...state.run, replace: doneRun('generate') },
        statusMessage: `角色替换完成 ${done}/${plans.length}`,
        error: null,
      }))
      await persistDraft()
      return { aborted: false, targets: plans.length, done, failed, stopped }
    },

    generateSample: async () => {
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      if (isRoleReplaceMode(current)) {
        set({ error: '当前为角色替换模式，样图已跳过' })
        return
      }
      if (!current.source || !current.noteContent) {
        set({ error: '先完成图片解析' })
        return
      }
      if (get().batchRunning || hasActiveImageTasks()) {
        set({ error: '还有图片正在生成中，先停止或等待完成' })
        return
      }
      const source = current.source
      if (!current.confirmedVersion) {
        set({ error: '先在封面或文案节点确认文案' })
        return
      }
      if (!isCoverConfirmed(current)) {
        set({ error: '先在封面节点确认封面（标题可不选）' })
        return
      }
      if (get().runningZh) {
        set({ error: '当前任务还在运行，先点「停止」再开始' })
        return
      }
      if (get().pipelineRunning || get().restoring) {
        set({ error: '抓取或恢复还在进行，稍后再生成' })
        return
      }
      const basePlans = plansFor(current)
      if (basePlans.length === 0 || !coverPlanOf(basePlans)) {
        set({ error: '没有可生成的图片计划' })
        return
      }
      // 渲染逻辑升级或计划变化导致旧样图版本失效时，新样图确认后强制重做全部内容卡片。
      const resetStaleOutputs = isSampleVersionStale(current)
      const controller = new AbortController()
      generateZhAbort?.abort()
      generateZhAbort = controller
      const signal = controller.signal
      set((state) => ({
        draft: {
          ...state.draft,
          previewedAt: '',
          confirmedSampleVersion: '',
          sampleCheck: null,
        },
        run: { ...state.run, preview: undefined, sample: runEntry('running', 'plan') },
        runningZh: true,
        statusMessage: '整理画面并生成样图',
        error: null,
        ...selectionPatch(state, 'sample'),
      }))
      activeSampleIndex = null
      let samplePlanIndex: number | null = null
      let previousSampleState: {
        status: LinkImagePlan['status']
        imageId: string | null
        error: string | null
      } | null = null
      try {
        const planProgress = createProgressThrottle<ChatJsonProgress>((progress) => {
          set((state) => ({
            run: {
              ...state.run,
              sample: runEntry('running', 'plan', {
                detail: `已接收 ${progress.contentChars} 字 · ${formatSeconds(progress.elapsedMs)}`,
                startedAt: state.run.sample?.startedAt ?? Date.now(),
              }),
            },
            statusMessage: `整理画面 · 已接收 ${progress.contentChars} 字`,
          }))
        })
        const plans = await withProgress(planProgress, () =>
          ensureImagePlans({
            draftId,
            signal,
            onProgress: planProgress.push,
          }),
        )
        if (!isCurrentRun(epoch, draftId)) return
        const samplePlan = coverPlanOf(plans)
        if (!samplePlan) {
          throw new AppError({ kind: 'validation', message: '生成计划缺少封面槽位' })
        }
        const existingCover = get().draft.imagePlan.find((item) => item.index === samplePlan.index)
        samplePlanIndex = samplePlan.index
        activeSampleIndex = samplePlan.index
        previousSampleState = {
          status: existingCover && existingCover.status !== 'generating' ? existingCover.status : 'idle',
          imageId: existingCover?.imageId ?? null,
          error: existingCover?.error ?? null,
        }
        set((state) => ({
          draft: {
            ...state.draft,
            imagePlan: state.draft.imagePlan.map((item) =>
              item.index === samplePlan.index ? { ...item, status: 'generating' as const, error: null } : item,
            ),
          },
          run: { ...state.run, sample: runEntry('running', 'generate', { done: 0, total: 1 }) },
        }))
        let sampleCheck: TextVerifyResult | null = null
        const warnings = [...current.warnings]
        // 封面参考图按计划来源解析：首图封面/内容页用 sourceIndex，平台独立封面用 coverUrl，合成封面不带参考。
        // 已拆解封面规格的封面走新链路，只使用程序骨架图，绝不下载/传入原封面。
        const useSpecCover = samplePlan.role === 'cover' && Boolean(current.coverSpec)
        let sampleReference =
          useSpecCover || samplePlan.sourceIndex === null ? undefined : get().images[samplePlan.sourceIndex]
        if (!useSpecCover && !sampleReference && coverReferenceUrlOf(current)) {
          try {
            sampleReference = await blobToDataUrl(await fetchLinkImage(coverReferenceUrlOf(current), signal))
          } catch {
            warnings.push('原封面参考图下载失败，已改用纯文生图')
          }
        }
        const checked = await (async () => {
          // partial 图节流写入，避免每个 chunk 都触发全量订阅更新。
          const partialThrottle = createProgressThrottle<string>((dataUrl) => {
            set((state) => ({ generatedPartial: { ...state.generatedPartial, [samplePlan.index]: dataUrl } }))
          }, 150)
          return withProgress(partialThrottle, () =>
            generateCheckedImage({
              source,
              plan: samplePlan,
              config: get().draft.generationConfig,
              // 样图固定是封面计划，使用封面版式和封面参考开关。
              title: coverLineTitleOf(current.coverBrief, current.source?.title ?? '') || undefined,
              authorTerms: current.authorTerms,
              variant: samplePlan.role === 'cover' ? 'cover' : 'page',
              useReference: samplePlan.role === 'cover' ? get().draft.generationConfig.coverUseReference : undefined,
              referenceDataUrls: sampleReference ? [sampleReference] : undefined,
              signal,
              onPartial: (dataUrl) => partialThrottle.push(dataUrl),
            }),
          )
        })()
        if (!checked) return
        if (checked.warning) warnings.push(checked.warning)
        sampleCheck = checked.check
        const result = checked.result
        if (!isCurrentRun(epoch, draftId)) return
        const saved = await putLinkImageDataUrl({
          draftId,
          index: samplePlan.index,
          kind: 'sample',
          dataUrl: result.dataUrl,
        })
        if (resetStaleOutputs) {
          for (const url of Object.values(get().generated)) {
            if (url.startsWith('blob:')) URL.revokeObjectURL(url)
          }
        }
        const basePlans = resetStaleOutputs ? resetPlanOutputs(plans) : plans
        const nextPlans = basePlans.map((plan) =>
          plan.index === samplePlan.index
            ? { ...plan, imageId: saved.id, status: 'sample' as const, error: null, stopped: false }
            : plan,
        )
        const sampleVersion = sampleVersionOf({
          analysisVersion: current.analysisVersion,
          config: get().draft.generationConfig,
          coverLayout: coverLayoutOf(current),
          contentLayout: contentLayoutOf(current),
          plans: nextPlans,
        })
        set((state) => ({
          draft: {
            ...state.draft,
            imagePlan: nextPlans,
            sampleVersion,
            confirmedSampleVersion: '',
            sampleCheck,
            warnings: [...new Set(warnings)].slice(0, 20),
            updatedAt: nowIso(),
          },
          generated: resetStaleOutputs
            ? { [samplePlan.index]: result.dataUrl }
            : { ...state.generated, [samplePlan.index]: result.dataUrl },
          generatedPartial: {},
          run: { ...state.run, sample: runEntry('waiting', 'confirm') },
          statusMessage: sampleCheck?.matched ? '样图已生成，文字校对通过' : '样图已生成，请检查校对结果',
          error: null,
          runningZh: false,
        }))
        await persistDraft()
      } catch (error) {
        if (!isCurrentRun(epoch, draftId)) return
        if (isAbort(error)) {
          set((state) => ({
            runningZh: false,
            statusMessage: '已停止',
            generatedPartial: {},
            draft: {
              ...state.draft,
              imagePlan: state.draft.imagePlan.map((item) => {
                if (item.index === samplePlanIndex && previousSampleState) {
                  return {
                    ...item,
                    status: previousSampleState.status,
                    imageId: previousSampleState.imageId,
                    error: previousSampleState.error,
                    stopped: previousSampleState.status === 'idle',
                  }
                }
                return item.status === 'generating'
                  ? { ...item, status: 'idle' as const, error: null, stopped: true }
                  : item
              }),
              updatedAt: nowIso(),
            },
            run: { ...state.run, sample: runEntry('aborted', 'generate') },
          }))
          void persistDraft()
          return
        }
        const message = messageOf(error)
        set((state) => ({
          runningZh: false,
          statusMessage: message,
          error: message,
          generatedPartial: {},
          draft: {
            ...state.draft,
            imagePlan: state.draft.imagePlan.map((item) =>
              item.status === 'generating'
                ? { ...item, status: 'error' as const, error: message, stopped: false }
                : item,
            ),
            sampleVersion: '',
            confirmedSampleVersion: '',
            sampleCheck: null,
            warnings: [...new Set([...state.draft.warnings, message])].slice(0, 20),
          },
          run: { ...state.run, sample: runEntry('error', 'generate', { error: message }) },
        }))
        void persistDraft()
      } finally {
        activeSampleIndex = null
        if (generateZhAbort === controller) generateZhAbort = null
      }
    },

    confirmSample: () => {
      const current = get().draft
      if (!hasSampleImage(current)) {
        set({ error: '还没有生成样图' })
        return
      }
      if (!isCoverConfirmed(current)) {
        set({ error: '先确认封面，再确认样图' })
        return
      }
      const version = current.sampleVersion
      const expected = computeSampleVersion(current)
      if (!version || !expected || expected !== version) {
        set({ error: '样图配置或图片计划已变化，请重新生成' })
        return
      }
      set((state) => ({
        draft: { ...state.draft, confirmedSampleVersion: state.draft.sampleVersion, updatedAt: nowIso() },
        run: { ...state.run, sample: doneRun('confirm') },
        error: null,
        statusMessage: '样图已确认，可以批量生成',
      }))
      void persistDraft()
    },

    runBatch: async (options) => {
      const empty = (): LinkBatchRunResult => ({ aborted: false, targets: 0, done: 0, failed: 0, stopped: 0 })
      const mode = options?.mode ?? 'continue'
      const verb = mode === 'regenerate' ? '重新生成' : '批量生成'
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      const source = current.source
      if (!source) return empty()
      if (isRoleReplaceMode(current)) {
        set({ error: '当前为角色替换模式，批量生成已跳过' })
        return empty()
      }
      if (isLegacyCardDraft(current)) {
        set({ error: '当前是旧版卡片计划，请先点击「重新整理为金句卡」生成新版金句卡' })
        return empty()
      }
      if (!isCardDraft(current) && current.noteContent && plansFor(current).length > 0) {
        set({ error: '当前是旧版单页计划，请先点击「重新整理为金句卡」生成金句卡' })
        return empty()
      }
      if (pagePlansOf(plansFor(current)).some((plan) => !plan.structure)) {
        if (isQuoteCardDraft(current) && current.source && current.noteContent) {
          // 旧草稿的内容页没有版式结构：直接重建金句卡计划，避免卡在批量生成入口。
          await get().rebuildCardPlans()
          return empty()
        }
        set({ error: '画面计划缺少版式结构，请重新生成并确认样图后再试', selected: 'sample' })
        return empty()
      }
      if (!isCoverConfirmed(current)) {
        set({ error: '先确认封面和样图再批量生成', selected: 'cover' })
        return empty()
      }
      if (!hasValidSampleConfirmation(current)) {
        set({ error: '先确认样图再批量生成', selected: 'sample' })
        return empty()
      }
      if (get().runningZh) {
        set({ error: '当前任务还在运行，先点「停止」再开始' })
        return empty()
      }
      if (get().pipelineRunning || get().restoring) {
        set({ error: '抓取或恢复还在进行，稍后再批量生成' })
        return empty()
      }
      if (batchRunController || get().batchRunning || hasActiveImageTasks()) {
        set({ error: '还有图片正在生成中，先停止或等待完成' })
        return empty()
      }
      const allPlans = plansFor(current)
      const selectedPages = pagePlansOf(allPlans).filter(isDeliverySelected)
      const contentCardMax = xhsContentCardMax(outroEnabled(current))
      if (selectedPages.length > contentCardMax) {
        set({ error: `小红书单篇最多交付 ${contentCardMax} 张内容卡片，请先取消部分勾选` })
        return empty()
      }
      const requestedIndexes = options?.planIndexes ? new Set(options.planIndexes) : null
      const targets = requestedIndexes
        ? selectedPages.filter(
            (plan) =>
              requestedIndexes.has(plan.index) && plan.status !== 'generating' && !activeImageTasks.has(plan.index),
          )
        : selectedPages.filter(
            (plan) => !isPlanComplete(plan) && plan.status !== 'generating' && !activeImageTasks.has(plan.index),
          )
      if (targets.length === 0) {
        set({
          statusMessage: requestedIndexes
            ? '没有可重新生成的已选内容卡片'
            : selectedPages.some((plan) => plan.status === 'generating')
              ? '选中的内容图还在生成中'
              : '所有选中的内容图都已生成',
        })
        return empty()
      }
      const sampleVersion = current.sampleVersion
      const controller = new AbortController()
      batchRunController = controller
      const signal = controller.signal
      const targetIndexes = new Set(targets.map((plan) => plan.index))
      set((state) => ({
        draft: { ...state.draft, previewedAt: '', updatedAt: nowIso() },
        statusMessage: `${verb} 0/${targets.length}`,
        error: null,
        ...selectionPatch(state, 'batch'),
        batchRunning: true,
        run: {
          ...state.run,
          preview: undefined,
          batch: runEntry('running', 'generate', {
            done: 0,
            total: targets.length,
            startedAt: Date.now(),
          }),
        },
      }))
      let done = 0
      let stopped = 0
      const failures: string[] = []
      const queue = targets.slice()
      const worker = async (): Promise<void> => {
        for (;;) {
          if (signal.aborted || !isCurrentRun(epoch, draftId)) return
          const plan = queue.shift()
          if (!plan) return
          const live = get().draft
          const livePlan = live.imagePlan.find((item) => item.index === plan.index)
          if (!livePlan || !isDeliverySelected(livePlan)) continue
          if (livePlan.status === 'generating' || activeImageTasks.has(plan.index)) continue
          if (mode === 'continue' && isPlanComplete(livePlan)) continue
          if (mode === 'regenerate' && livePlan.status !== 'done' && livePlan.status !== 'error') continue
          if (computeSampleVersion(live) !== sampleVersion) {
            failures.push('样图配置或卡片计划已变化，请重新确认样图')
            queue.length = 0
            return
          }
          const result = await runImageTask({ index: plan.index })
          if (!isCurrentRun(epoch, draftId)) return
          if (result.ok) done += 1
          else if (result.aborted) stopped += 1
          else failures.push(`${planRoleLabel(plan)}：${result.error ?? '生成失败'}`)
          if (signal.aborted) return
          set((state) => ({
            statusMessage: `${verb} ${done}/${targets.length}`,
            run: {
              ...state.run,
              batch: runEntry('running', 'generate', {
                done,
                total: targets.length,
                startedAt: state.run.batch?.startedAt ?? Date.now(),
              }),
            },
          }))
        }
      }
      await Promise.all(Array.from({ length: Math.min(2, targets.length) }, () => worker()))
      if (batchRunController === controller) batchRunController = null
      if (!isCurrentRun(epoch, draftId)) {
        return { aborted: signal.aborted, targets: targets.length, done, failed: failures.length, stopped }
      }
      const aborted = signal.aborted
      const failed = failures.length
      set((state) => {
        const cleaned = state.draft.imagePlan.map((plan) =>
          targetIndexes.has(plan.index) && plan.status === 'generating'
            ? { ...plan, status: 'idle' as const, error: null }
            : plan,
        )
        const stillGenerating = cleaned.some((plan) => plan.status === 'generating')
        let finalRun: LinkNodeRun
        let statusMessage: string
        let error: string | null = null
        if (aborted) {
          finalRun = runEntry('aborted', 'generate', { done, total: targets.length })
          statusMessage = stopped > 0 ? `已停止（${stopped} 张已停止）` : '已停止'
        } else if (failed > 0) {
          finalRun = runEntry('error', 'generate', { done, total: targets.length, error: failures[0] ?? '生成失败' })
          statusMessage = `${verb}结束：成功 ${done} 张，失败 ${failed} 张${stopped > 0 ? `，已停止 ${stopped} 张` : ''}`
          error = failures[0] ?? '生成失败'
        } else if (stopped > 0) {
          finalRun = runEntry('aborted', 'generate', { done, total: targets.length })
          statusMessage = `${verb}已停止：成功 ${done} 张，已停止 ${stopped} 张`
        } else {
          finalRun = runEntry('done', 'generate', { done, total: targets.length })
          statusMessage = `${verb}完成`
        }
        if (stillGenerating && finalRun.status === 'done') {
          finalRun = runEntry('running', 'generate', { done, total: targets.length })
        }
        return {
          draft: { ...state.draft, imagePlan: cleaned, updatedAt: nowIso() },
          generatedPartial: withoutKeys(state.generatedPartial, targetIndexes),
          batchRunning: stillGenerating,
          statusMessage,
          error,
          run: { ...state.run, batch: finalRun },
        }
      })
      await persistDraft()
      return { aborted, targets: targets.length, done, failed, stopped }
    },

    regenerateSelected: async () => {
      const initial = get().draft
      if (
        get().runningZh ||
        get().batchRunning ||
        get().autoRunning ||
        get().pipelineRunning ||
        get().restoring ||
        hasActiveImageTasks()
      ) {
        set({ error: '当前任务还在运行，先点「停止」再继续' })
        return
      }
      if (!initial.source || !initial.noteContent) {
        set({ error: '先完成图片解析，再重新生成' })
        return
      }
      if (isLegacyCardDraft(initial)) {
        set({ error: '当前是旧版卡片计划，请先点击「重新整理为金句卡」生成新版金句卡' })
        return
      }
      if (!isCardDraft(initial) && plansFor(initial).length > 0) {
        set({ error: '当前是旧版单页计划，请先点击「重新整理为金句卡」生成金句卡' })
        return
      }
      if (!canGenerateSingleImage(initial) || hasStaleAnalysis(initial)) {
        set({ error: '先确认文案和封面（标题可不选），再重新生成', selected: 'cover' })
        return
      }
      if (!hasValidSampleConfirmation(initial)) {
        set({ error: '先确认样图后再重新生成内容卡片', selected: 'sample' })
        return
      }
      const targets = selectedGenerationTargets(initial)
      const pageIndexes = targets.regeneratePages.map((plan) => plan.index)
      if (pageIndexes.length === 0) {
        set({ statusMessage: '没有可重新生成的已选内容卡片', error: null })
        return
      }
      const seq = stopSeq
      set({ error: null })
      const result = await get().runBatch({ mode: 'regenerate', planIndexes: pageIndexes })
      if (stopSeq !== seq || result.aborted) return
    },

    regenerateImage: async (index) => {
      const current = get().draft
      const draftId = current.id
      const epoch = runEpoch
      if (!current.source) {
        set({ error: '还没有作品信息，先抓取链接' })
        return
      }
      if (isLegacyCardDraft(current)) {
        set({ error: '当前是旧版卡片计划，请先点击「重新整理为金句卡」生成新版金句卡' })
        return
      }
      if (!isCardDraft(current) && current.noteContent && plansFor(current).length > 0) {
        set({ error: '当前是旧版单页计划，请先点击「重新整理为金句卡」生成金句卡' })
        return
      }
      if (get().runningZh || get().autoRunning) {
        set({ error: '当前任务还在运行，先点「停止」再继续' })
        return
      }
      if (get().pipelineRunning || get().restoring) {
        set({ error: '抓取或恢复还在进行，稍后再重试' })
        return
      }
      if (get().batchRunning || hasActiveImageTasks()) {
        set({ error: '还有图片正在生成中，先停止或等待完成' })
        return
      }
      const plan = plansFor(current).find((item) => item.index === index)
      if (!plan) {
        set({ error: '找不到这张图，刷新后再试' })
        return
      }
      if (plan.role === 'page' && !plan.structure) {
        set({ error: '画面计划缺少版式结构，请重新解析图片或重新生成样图后再试' })
        return
      }
      // 封面计划必须走样图链路，避免 page 版式覆盖封面。
      if (plan.role === 'cover') {
        await get().generateSample()
        return
      }
      if (!isDeliverySelected(plan)) {
        set({ error: '先勾选该卡片参与交付，再生成或重新生成' })
        return
      }
      if (!canGenerateSingleImage(current)) {
        set({ error: '先在封面节点确认封面（标题可不选），并在文案节点确认文案，再单张生成' })
        return
      }
      const sampleVersion = current.sampleVersion
      // 已有样图基线时校验一致性；没有基线说明用户是在批量前单张看效果。
      if (sampleVersion) {
        const expectedVersion = computeSampleVersion(current)
        if (!expectedVersion || expectedVersion !== sampleVersion) {
          set({ error: '样图与当前配置不一致，请重新生成并确认样图' })
          return
        }
      }
      if (activeImageTasks.has(index) || plan.status === 'generating') {
        set({ error: '这张图正在生成中，先停止这张再重试' })
        return
      }
      const label = planRoleLabel(plan)
      const isRedo = plan.status === 'done' || plan.status === 'error' || plan.imageId !== null
      const verb = isRedo ? '重新生成' : '开始生成'
      set((state) => ({
        draft: { ...state.draft, previewedAt: '', updatedAt: nowIso() },
        run: { ...state.run, preview: undefined },
        statusMessage: `${verb}${label}`,
        error: null,
        ...selectionPatch(state, 'batch'),
      }))
      const result = await runImageTask({ index })
      if (!isCurrentRun(epoch, draftId)) return
      if (result.ok) {
        set({ statusMessage: `${label}${isRedo ? '已重新生成' : '已生成'}`, error: null })
        return
      }
      if (result.aborted) {
        set({ statusMessage: `${label}已停止`, error: null })
        return
      }
      const message = result.error ?? '生成失败'
      set({ statusMessage: message, error: message })
    },

    refreshGeneratedImages: async () => {
      const current = get().draft
      if (!current.id) return
      const epoch = runEpoch
      try {
        const rows = await listLinkImages(current.id)
        if (!isCurrentRun(epoch, current.id)) return
        const generated: Record<number, string> = {}
        for (const url of Object.values(get().generated)) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        }
        for (const [index, row] of selectPlanImageRecords(rows, current.imagePlan)) {
          generated[index] = URL.createObjectURL(row.blob)
        }
        set({ generated })
      } catch {
        /* 读取失败不阻塞流程 */
      }
    },

    openPreview: async () => {
      if (
        !autoDriving &&
        (get().runningZh ||
          get().autoRunning ||
          get().pipelineRunning ||
          get().restoring ||
          get().batchRunning ||
          hasActiveImageTasks() ||
          roleReplaceController)
      ) {
        set({ error: '当前任务还在运行，先停止或等待完成', statusMessage: '任务运行中' })
        return
      }
      const current = get().draft
      if (isRoleReplaceMode(current)) {
        if (!isRoleReplaceComplete(current)) {
          set({ error: '角色替换还没有全部完成，先完成替换再打开预览' })
          return
        }
      } else {
        if (!current.analysis) {
          set({ error: '还没有分析结果' })
          return
        }
        if (!isConfirmed(current)) {
          set({ error: '先确认分析结果，再打开预览' })
          return
        }
        if (hasStaleAnalysis(current)) {
          set({ error: '内容已更新，请重新分析并确认' })
          return
        }
      }
      set((state) => ({
        previewOpen: true,
        draft: { ...state.draft, previewedAt: nowIso(), updatedAt: nowIso() },
        run: { ...state.run, preview: doneRun('open') },
        error: null,
        statusMessage: '已打开预览',
      }))
      await persistDraft()
    },

    closePreview: () => set({ previewOpen: false }),

    loadHistory: async () => {
      try {
        set({ history: await listLinkProjects() })
      } catch (error) {
        set({ error: `读取历史失败：${messageOf(error)}` })
      }
    },

    loadProject: async (id) => {
      const seq = ++projectLoadSeq
      const jobId = get().jobId
      nextEpoch()
      abortAll()
      if (jobId) void cancelLinkJob(jobId)
      set({ restoring: true, statusMessage: '恢复项目' })
      try {
        const record = await getLinkProject(id)
        if (seq !== projectLoadSeq) return
        if (!record) {
          forgetCurrent()
          set({ error: '记录不存在或已删除', restoring: false })
          return
        }
        const migrated = await migrateCoverDraft(record.draft)
        if (seq !== projectLoadSeq) return
        const draft = normalizeCoverPlanStructures(migrated.draft)
        if (migrated.notice) set({ statusMessage: migrated.notice })
        const nodes = deriveLinkNodes({ draft, run: {} })
        const selectedNode = defaultSelectedNodeId(nodes)
        revokeGeneratedUrls()
        rememberCurrent(record.draft.id)
        set({
          draft,
          run: {},
          selected: selectedNode,
          selectionManual: false,
          images: [],
          generated: {},
          generatedPartial: {},
          jobId: null,
          runningZh: false,
          autoRunning: false,
          batchRunning: false,
          pipelineRunning: false,
          restoring: true,
          previewOpen: false,
          statusMessage: migrated.notice ?? '',
          error: null,
        })
        if (migrated.changed) await persistDraft()
        if (seq !== projectLoadSeq) return
        await deleteLegacyEnglishLinkImages(record.draft.id)
        if (seq !== projectLoadSeq) return
        await Promise.all([get().refreshGeneratedImages(), get().loadSourceImages()])
        if (seq !== projectLoadSeq) return
        if (get().draft.id === draft.id) set({ restoring: false })
      } catch (error) {
        if (seq !== projectLoadSeq) return
        set({ error: `打开记录失败：${messageOf(error)}`, restoring: false })
      }
    },

    deleteProject: async (id) => {
      await get().deleteProjects([id])
    },

    deleteProjects: async (ids) => {
      const unique = [...new Set(ids)]
      if (unique.length === 0) return
      try {
        await deleteLinkProjects(unique)
        await deleteLinkImagesByDrafts(unique)
        await get().loadHistory()
        if (unique.includes(get().draft.id)) get().newDraft()
      } catch (error) {
        set({ error: `删除失败：${messageOf(error)}` })
      }
    },

    dedupeProjects: async () => {
      try {
        const records = await listLinkProjects()
        const current = currentLinkDraftId()
        const { keep, remove } = pickProjectWinners(records)
        // 正在抓取的新项目还没有 source，保留当前这条，避免刷新后 URL 丢失。
        const removeIds = remove
          .filter((record) => !(record.id === current && !record.draft.source))
          .map((record) => record.id)
        if (removeIds.length === 0) {
          await get().loadHistory()
          return 0
        }
        await deleteLinkProjects(removeIds)
        await deleteLinkImagesByDrafts(removeIds)
        if (current && removeIds.includes(current)) {
          const removed = remove.find((record) => record.id === current)
          const key = removed ? projectKeyOfRecord(removed) : ''
          const winner = keep.find((record) => projectKeyOfRecord(record) === key)
          if (winner) await get().loadProject(winner.id)
          else {
            forgetCurrent()
            get().newDraft()
          }
        }
        await get().loadHistory()
        set({ statusMessage: `已合并 ${removeIds.length} 条重复项目` })
        return removeIds.length
      } catch (error) {
        set({ error: `合并重复项目失败：${messageOf(error)}` })
        return 0
      }
    },

    renameProject: async (id, name) => {
      const trimmed = name.trim().slice(0, 80)
      if (!trimmed) return
      try {
        await renameLinkProject(id, trimmed)
        if (id === get().draft.id) {
          set((state) => ({
            draft: { ...state.draft, projectName: trimmed },
            statusMessage: '项目已改名',
          }))
        }
        await get().loadHistory()
      } catch (error) {
        set({ error: `改名失败：${messageOf(error)}` })
      }
    },

    newDraft: () => {
      nextEpoch()
      projectLoadSeq += 1
      skipNextStopPersist = true
      get().stop()
      skipNextStopPersist = false
      if (configPersistTimer !== null) {
        window.clearTimeout(configPersistTimer)
        configPersistTimer = null
      }
      abortAll()
      forgetCurrent()
      revokeGeneratedUrls()
      set({
        draft: createEmptyLinkDraft(),
        run: {},
        selected: 'link',
        selectionManual: false,
        images: [],
        generated: {},
        generatedPartial: {},
        jobId: null,
        runningZh: false,
        autoRunning: false,
        batchRunning: false,
        pipelineRunning: false,
        restoring: false,
        previewOpen: false,
        statusMessage: '',
        error: null,
      })
    },

    checkHealth: async () => {
      try {
        set({ health: await checkLinkHealth() })
      } catch {
        set({ health: { ego: false, platforms: [] } })
      }
    },

    saveCurrent: async () => {
      const current = get().draft
      if (!current.url && !current.source) return
      const existing = get().history.find((record) => record.id === current.id)
      if (existing?.draft.source && !current.source) return
      await persistDraft()
    },
  }
})
