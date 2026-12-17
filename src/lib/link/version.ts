/** 样图版本：把生成配置和图片计划压成一个可比较的字符串。 */
import type { LinkImageLanguage } from './generate.ts'
import type { GenerationConfig, LinkCoverBrief, LinkDraft, LinkImagePlan } from './types'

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

export interface SampleVersionInput {
  analysisVersion: string
  config: GenerationConfig
  language: LinkImageLanguage
  plans: Array<Pick<LinkImagePlan, 'index' | 'illustration' | 'textLines' | 'structure'>>
}

export function sampleVersionOf(input: SampleVersionInput): string {
  if (input.plans.length === 0) return ''
  return `v1-${configHash({
    analysisVersion: input.analysisVersion,
    config: input.config,
    language: input.language,
    plans: input.plans.map((plan) => ({
      index: plan.index,
      illustration: plan.illustration,
      textLines: plan.textLines,
      structure: plan.structure ?? null,
    })),
  })}`
}

export function computeSampleVersion(draft: LinkDraft, language: LinkImageLanguage): string {
  return sampleVersionOf({
    analysisVersion: draft.analysisVersion,
    config: draft.generationConfig,
    language,
    plans: language === 'en' ? draft.enImagePlan : draft.imagePlan,
  })
}

/** 当前配置/计划和已生成的样图版本对不上时返回 true。 */
export function isSampleVersionStale(draft: LinkDraft, language: LinkImageLanguage): boolean {
  const version = language === 'en' ? draft.enSampleVersion : draft.sampleVersion
  if (!version) return false
  const expected = computeSampleVersion(draft, language)
  return !expected || expected !== version
}

/** 封面建议版本：切换标题也算新版本，确认后才能生成样图。 */
export function coverVersionOf(brief: LinkCoverBrief | null): string {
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
  })}`
}
