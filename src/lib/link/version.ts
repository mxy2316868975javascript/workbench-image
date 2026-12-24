/** 样图版本：把生成配置和图片计划压成一个可比较的字符串。 */
import type {
  GenerationConfig,
  LinkContentLayout,
  LinkCoverBrief,
  LinkCoverLayout,
  LinkDraft,
  LinkImagePlan,
  RoleReplaceConfig,
} from './types'

/** 轻量 FNV-1a，用来给生成配置和计划做版本号。 */
function configHash(input: unknown): string {
  const text = JSON.stringify(input)
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

/** 渲染链路版本：适配方式、署名叠加等绘制逻辑变化时递增，让旧样图确认失效。 */
const LINK_IMAGE_RENDER_REVISION = 'quote-card-mix-v14'

/** 封面生图提示词版本：提示词结构变化时递增，读库时只失效旧封面样图与封面计划。 */
export const COVER_PROMPT_REVISION = 'cover-title-v5'

export interface SampleVersionInput {
  analysisVersion: string
  config: GenerationConfig
  plans: Array<Pick<LinkImagePlan, 'index' | 'illustration' | 'textLines' | 'structure'>>
  coverLayout?: LinkCoverLayout
  contentLayout?: LinkContentLayout
}

export function sampleVersionOf(input: SampleVersionInput): string {
  if (input.plans.length === 0) return ''
  return `v1-${configHash({
    renderRevision: LINK_IMAGE_RENDER_REVISION,
    analysisVersion: input.analysisVersion,
    config: input.config,
    // 保持原有哈希载荷里的语言常量，避免已有中文样图版本全部失效。
    language: 'zh',
    ...(input.coverLayout ? { coverLayout: input.coverLayout } : {}),
    ...(input.contentLayout && input.contentLayout !== 'follow' ? { contentLayout: input.contentLayout } : {}),
    plans: input.plans.map((plan) => ({
      index: plan.index,
      illustration: plan.illustration,
      textLines: plan.textLines,
      structure: plan.structure ?? null,
    })),
  })}`
}

export function computeSampleVersion(draft: LinkDraft): string {
  return sampleVersionOf({
    analysisVersion: draft.analysisVersion,
    config: draft.generationConfig,
    coverLayout: draft.coverLayout,
    contentLayout: draft.contentLayout,
    plans: draft.imagePlan,
  })
}

/** 当前配置/计划和已生成的样图版本对不上时返回 true。 */
export function isSampleVersionStale(draft: LinkDraft): boolean {
  const version = draft.sampleVersion
  if (!version) return false
  const expected = computeSampleVersion(draft)
  return !expected || expected !== version
}

/** 封面建议版本：切换标题或封面内部版式都算新版本，确认后才能生成样图。 */
export function coverVersionOf(brief: LinkCoverBrief | null, coverLayout: LinkCoverLayout = 'independent'): string {
  if (!brief || brief.titles.length === 0) return ''
  return `c1-${configHash({
    titles: brief.titles,
    coverLine: brief.coverLine,
    coverLines: brief.coverLines,
    coverVisual: brief.coverVisual,
    hook: brief.hook,
    caption: brief.caption,
    cta: brief.cta,
    tags: brief.tags,
    selectedTitle: brief.selectedTitle,
    includeIssue: brief.includeIssue === true,
    coverLayout,
  })}`
}

/** 角色替换版本：内容、配置或原图列表变化后，旧的替换结果失效。 */
export function roleReplaceVersionOf(input: {
  contentVersion: string
  config: RoleReplaceConfig
  imageUrls: string[]
}): string {
  if (!input.config.enabled) return ''
  return `rr1-${configHash({
    contentVersion: input.contentVersion,
    enabled: input.config.enabled,
    characterId: input.config.characterId,
    referenceImageIds: input.config.referenceImageIds,
    prompt: input.config.prompt,
    imageUrls: input.imageUrls,
  })}`
}
