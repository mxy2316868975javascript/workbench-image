/** 内容增长的版本链：上游一改，下游生成物和确认自动过期。 */
import type {
  GrowthAccountPlan,
  GrowthDraft,
  GrowthLanguage,
  GrowthNicheBrief,
  GrowthPost,
  GrowthReference,
} from './types.ts'

/** 轻量 FNV-1a，用来给输入和生成物做可比较的版本号。 */
export function growthHash(input: unknown): string {
  const text = JSON.stringify(input)
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `g1-${(hash >>> 0).toString(36)}`
}

export function currentNicheVersion(input: { nicheInput: string; language: GrowthLanguage }): string {
  const niche = input.nicheInput.trim().toLowerCase()
  if (!niche) return ''
  return growthHash({ niche, language: input.language })
}

export function currentAccountVersion(input: {
  nicheVersion: string
  nicheBrief: GrowthNicheBrief | null
  language: GrowthLanguage
}): string {
  if (!input.nicheVersion || !input.nicheBrief) return ''
  return growthHash({ nicheVersion: input.nicheVersion, nicheBrief: input.nicheBrief, language: input.language })
}

/** 只有影响拆解结果的字段进版本，避免编辑备注以外的 UI 状态反复失效。 */
export function currentReferencesVersion(references: GrowthReference[]): string {
  if (references.length === 0) return ''
  return growthHash(
    references.map((reference) => ({
      id: reference.id,
      text: reference.text,
      url: reference.url,
      note: reference.note,
    })),
  )
}

export function currentContentVersion(input: {
  nicheVersion: string
  nicheBrief: GrowthNicheBrief | null
  accountVersion: string
  account: GrowthAccountPlan | null
  referencesVersion: string
  researchSummary: string[]
  language: GrowthLanguage
}): string {
  return growthHash({
    nicheVersion: input.nicheVersion,
    nicheBrief: input.nicheBrief,
    accountVersion: input.accountVersion,
    account: input.account,
    referencesVersion: input.referencesVersion,
    researchSummary: input.researchSummary,
    language: input.language,
  })
}

export function nicheVersionOf(draft: GrowthDraft): string {
  return currentNicheVersion(draft)
}

export function accountVersionOf(draft: GrowthDraft): string {
  return currentAccountVersion({
    nicheVersion: nicheVersionOf(draft),
    nicheBrief: draft.nicheBrief,
    language: draft.language,
  })
}

export function referencesVersionOf(draft: GrowthDraft): string {
  return currentReferencesVersion(draft.references)
}

export function contentVersionOf(draft: GrowthDraft): string {
  return currentContentVersion({
    nicheVersion: nicheVersionOf(draft),
    nicheBrief: draft.nicheBrief,
    accountVersion: accountVersionOf(draft),
    account: draft.account,
    referencesVersion: referencesVersionOf(draft),
    researchSummary: draft.researchSummary,
    language: draft.language,
  })
}

/** nicheBrief 是按当前输入生成的，没被上游改动过。 */
export function isNicheFresh(draft: GrowthDraft): boolean {
  const current = nicheVersionOf(draft)
  return Boolean(draft.nicheBrief && current && draft.nicheVersion === current)
}

export function isNicheConfirmed(draft: GrowthDraft): boolean {
  return isNicheFresh(draft) && draft.nicheConfirmedVersion === nicheVersionOf(draft)
}

export function isAccountFresh(draft: GrowthDraft): boolean {
  const current = accountVersionOf(draft)
  return Boolean(draft.account && current && draft.accountVersion === current)
}

export function isAccountConfirmed(draft: GrowthDraft): boolean {
  return isAccountFresh(draft) && draft.accountConfirmedVersion === accountVersionOf(draft)
}

export function hasAnalyzedReferences(draft: GrowthDraft): boolean {
  return draft.references.length > 0 && draft.references.every((reference) => Boolean(reference.analysis))
}

export function isResearchFresh(draft: GrowthDraft): boolean {
  const current = referencesVersionOf(draft)
  return Boolean(
    hasAnalyzedReferences(draft) && current && draft.researchSummary.length > 0 && draft.researchVersion === current,
  )
}

export function isResearchConfirmed(draft: GrowthDraft): boolean {
  return isResearchFresh(draft) && draft.researchConfirmedVersion === referencesVersionOf(draft)
}

export function isPostsFresh(draft: GrowthDraft): boolean {
  const current = contentVersionOf(draft)
  return Boolean(draft.posts.length > 0 && current && draft.posts.every((post) => post.contentVersion === current))
}

export function isContentConfirmed(draft: GrowthDraft): boolean {
  return isPostsFresh(draft) && draft.confirmedContentVersion === contentVersionOf(draft)
}

export function isPostStale(draft: GrowthDraft, post: GrowthPost): boolean {
  return post.contentVersion !== contentVersionOf(draft)
}

export function isMaintenanceFresh(draft: GrowthDraft): boolean {
  return Boolean(draft.maintenance && draft.maintenanceVersion === contentVersionOf(draft))
}

export function isMonetizationFresh(draft: GrowthDraft): boolean {
  return Boolean(draft.monetization && draft.monetizationVersion === nicheVersionOf(draft))
}

export function hasPendingImage(draft: GrowthDraft): boolean {
  return draft.logoStatus === 'generating' || draft.posts.some((post) => post.imageStatus === 'generating')
}

export function hasImageError(draft: GrowthDraft): boolean {
  return draft.logoStatus === 'error' || draft.posts.some((post) => post.imageStatus === 'error')
}
