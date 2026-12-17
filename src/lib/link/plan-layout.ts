/** 封面布局：把“原图内容页”投影成统一的输出槽位。封面固定 index 0。 */
import type { LinkCoverMode, LinkImagePlan, LinkImagePlanStatus, LinkImageRole, LinkPageStructure } from './types.ts'

export interface PlanSeed {
  sourceIndex: number | null
  sourceUrl: string
  illustration: string
  textLines: string[]
  structure?: LinkPageStructure
  imageId?: string | null
  status?: LinkImagePlanStatus
}

function toPlan(
  seed: Partial<PlanSeed>,
  index: number,
  role: LinkImageRole,
  sourceIndex: number | null,
): LinkImagePlan {
  return {
    index,
    role,
    sourceIndex,
    sourceUrl: seed.sourceUrl ?? '',
    illustration: seed.illustration ?? '',
    textLines: seed.textLines ? seed.textLines.slice() : [],
    ...(seed.structure ? { structure: seed.structure } : {}),
    imageId: seed.imageId ?? null,
    status: seed.status ?? 'idle',
  }
}

export function sortPlansByOutputOrder<T extends { index: number }>(plans: T[]): T[] {
  return plans.slice().sort((left, right) => left.index - right.index)
}

export function coverPlanOf<T extends { role?: LinkImageRole }>(plans: T[]): T | undefined {
  return plans.find((plan) => plan.role === 'cover')
}

export function pagePlansOf<T extends { role?: LinkImageRole }>(plans: T[]): T[] {
  return plans.filter((plan) => plan.role === 'page')
}

export function planForSourceIndex<T extends { sourceIndex?: number | null }>(
  plans: T[],
  sourceIndex: number,
): T | undefined {
  return plans.find((plan) => plan.sourceIndex === sourceIndex)
}

export function planRoleLabel(plan: Pick<LinkImagePlan, 'role' | 'sourceIndex' | 'index'>): string {
  if (plan.role === 'cover') return '封面'
  if (plan.sourceIndex !== null) return `内容页 ${plan.sourceIndex + 1}`
  return `第 ${plan.index + 1} 张`
}

/**
 * pages 始终是源图片对应的完整计划合集（按 sourceIndex）。
 * - first-image-cover：sourceIndex 0 变成封面，其余原图保持内容页，输出 N 张。
 * - extra-cover：额外插一张封面到 index 0，所有原图顺延成内容页，输出 N+1 张。
 */
export function layoutPlansForCoverMode(input: {
  mode: LinkCoverMode
  pages: PlanSeed[]
  cover?: Partial<PlanSeed> | null
}): LinkImagePlan[] {
  const pages = input.pages
    .filter((page): page is PlanSeed & { sourceIndex: number } => page.sourceIndex !== null)
    .slice()
    .sort((left, right) => left.sourceIndex - right.sourceIndex)

  if (input.mode === 'first-image-cover') {
    const first = pages.find((page) => page.sourceIndex === 0)
    const coverSeed: Partial<PlanSeed> = first ?? input.cover ?? { sourceIndex: 0 }
    const cover = toPlan({ ...input.cover, ...coverSeed, sourceIndex: 0 }, 0, 'cover', 0)
    const contentPlans = pages
      .filter((page) => page.sourceIndex !== 0)
      .map((page, position) => toPlan(page, position + 1, 'page', page.sourceIndex))
    return [cover, ...contentPlans]
  }

  const cover = toPlan({ ...input.cover, sourceIndex: null }, 0, 'cover', null)
  const contentPlans = pages.map((page, position) => toPlan(page, position + 1, 'page', page.sourceIndex))
  return [cover, ...contentPlans]
}
