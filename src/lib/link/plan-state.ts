/** 生成计划状态与图片记录的纯逻辑：避免 plan.status 和 linkImages 各说各话。 */
import type { LinkImagePlan, LinkImagePlanStatus } from './types'

export type PlanLanguage = 'zh' | 'en'

export interface PlanImageRecordLike {
  index: number
  kind: string
}

/** 清掉生成结果，保留已经整理好的画面描述和文字行。 */
export function resetPlanOutputs(plans: LinkImagePlan[]): LinkImagePlan[] {
  return plans.map((plan) => ({ ...plan, status: 'idle', imageId: null }))
}

/** sample 和 done 都表示这一页已经有可用图；批量生成不应再重做样图。 */
export function isPlanComplete(plan: Pick<LinkImagePlan, 'status'>): boolean {
  return plan.status === 'done' || plan.status === 'sample'
}

function preferredKinds(status: LinkImagePlanStatus, language: PlanLanguage): string[] {
  const sampleKind = language === 'en' ? 'sample-en' : 'sample'
  const generatedKind = language === 'en' ? 'generated-en' : 'generated'
  if (status === 'sample') return [sampleKind, generatedKind]
  if (status === 'done') return [generatedKind, sampleKind]
  // 生成失败时保留上一次成功的图，避免重试失败后预览直接空白。
  if (status === 'error') return [generatedKind, sampleKind]
  return []
}

/**
 * 按 plan 状态挑要恢复的图片记录。
 * idle / generating 视为当前没有可用图；同槽位 sample 与 generated 并存时
 * 由 status 决定优先级，不再依赖 IndexedDB 的遍历顺序。
 */
export function selectPlanImageRecords<T extends PlanImageRecordLike>(
  records: T[],
  plans: LinkImagePlan[],
  language: PlanLanguage,
): Map<number, T> {
  const bySlot = new Map<string, T>()
  for (const record of records) {
    bySlot.set(`${record.index}:${record.kind}`, record)
  }
  const picked = new Map<number, T>()
  for (const plan of plans) {
    for (const kind of preferredKinds(plan.status, language)) {
      const record = bySlot.get(`${plan.index}:${kind}`)
      if (!record) continue
      picked.set(plan.index, record)
      break
    }
  }
  return picked
}
