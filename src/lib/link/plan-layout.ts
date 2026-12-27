/** 封面布局：把“原图内容页”投影成统一的输出槽位。封面固定 index 0。 */
import { isCardStructure, quoteCardLayoutLabel } from './page-structure.ts'
import type { LinkCoverMode, LinkImagePlan, LinkImagePlanStatus, LinkImageRole, LinkPageStructure } from './types.ts'

export interface PlanSeed {
  sourceIndex: number | null
  sourceUrl: string
  illustration: string
  textLines: string[]
  structure?: LinkPageStructure
  deliverySelected?: boolean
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
    ...(seed.deliverySelected !== undefined ? { deliverySelected: seed.deliverySelected } : {}),
    imageId: seed.imageId ?? null,
    status: seed.status ?? 'idle',
  }
}

/** 是否参与交付/导出；封面固定参与，旧计划未记录时默认参与。 */
export function isDeliverySelected(plan: Pick<LinkImagePlan, 'role' | 'deliverySelected'>): boolean {
  return plan.role === 'cover' || plan.deliverySelected !== false
}

/** 全选/取消全选内容卡片：全选按输出顺序最多勾选 max 张，封面保持原状。 */
export function applyAllDeliverySelection<T extends Pick<LinkImagePlan, 'index' | 'role' | 'deliverySelected'>>(
  plans: T[],
  selected: boolean,
  max: number,
): T[] {
  const limit = Math.max(0, max)
  const selectedPageIndexes = new Set(
    selected
      ? sortPlansByOutputOrder(pagePlansOf(plans))
          .slice(0, limit)
          .map((plan) => plan.index)
      : [],
  )
  return plans.map((plan) =>
    plan.role === 'page'
      ? ({ ...plan, deliverySelected: selected ? selectedPageIndexes.has(plan.index) : false } as T)
      : plan,
  )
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

/** 一张卡片引用的原图下标：优先读每格来源，旧计划回退到单一 sourceIndex。 */
export function planSourceIndexes(plan: Pick<LinkImagePlan, 'sourceIndex' | 'structure'>): number[] {
  const fromPanels = (plan.structure?.panels ?? []).flatMap((panel) => panel.source?.imageIndexes ?? [])
  const uniquePanels = [...new Set(fromPanels.filter((index) => Number.isInteger(index) && index >= 0))]
  if (uniquePanels.length > 0) return uniquePanels
  return plan.sourceIndex === null || plan.sourceIndex === undefined ? [] : [plan.sourceIndex]
}

export function planRoleLabel(plan: Pick<LinkImagePlan, 'role' | 'sourceIndex' | 'index' | 'structure'>): string {
  if (plan.role === 'cover') return '封面'
  if (isCardStructure(plan.structure)) {
    const layout = quoteCardLayoutLabel(plan.structure)
    return layout ? `卡片 ${plan.index}（${layout}）` : `卡片 ${plan.index}`
  }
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

/** 卡片计划：封面固定 0，内容卡片按传入顺序重排输出槽位；卡片数不再等于原图数。 */
export function layoutCardPlans(input: {
  mode: LinkCoverMode
  cards: PlanSeed[]
  cover?: Partial<PlanSeed> | null
}): LinkImagePlan[] {
  const coverSourceIndex = input.mode === 'first-image-cover' ? 0 : null
  const cover = toPlan({ ...input.cover, sourceIndex: coverSourceIndex }, 0, 'cover', coverSourceIndex)
  const cards = input.cards.map((card, position) => toPlan(card, position + 1, 'page', card.sourceIndex ?? null))
  return [cover, ...cards]
}
