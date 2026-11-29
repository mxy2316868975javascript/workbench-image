/**
 * 配图项目与上游反推项目的同步检测。
 *
 * 配图侧保留一份可编辑的文章副本，source.planId / source.planSignature 只用来判断
 * 上游是否变过；同步时只覆盖文章与来源信息，不碰已生成的 shot 和图片。
 */
import { buildHandoffStyleBrief } from '../reverse-handoff'
import { groupArticleSignature } from '../reverse-project'
import type { IllustrationProject, ReverseProject } from '../types'

export type SourceDriftState = 'none' | 'updated' | 'missing'

export interface SourceDrift {
  state: SourceDriftState
  /** 上游文章最近更新时间，用于提示文案 */
  upstreamArticleUpdatedAt?: number
  upstreamTitle?: string
}

/**
 * 检测上游变化。
 * - missing：引用了上游但上游已不存在（清空项目或从备份恢复），只提示不阻塞。
 * - updated：上游文章签名与创建配图项目时不一致。
 */
export function detectSourceDrift(
  project: IllustrationProject,
  upstream?: ReverseProject,
): SourceDrift {
  const planId = project.source?.planId
  if (!planId) return { state: 'none' }
  if (!upstream || upstream.id !== planId || !upstream.groupPlan) {
    return { state: 'missing' }
  }
  const signature = groupArticleSignature(upstream.groupPlan)
  const current = project.source?.planSignature
  // 旧项目没有签名，无法判断，按未变化处理
  if (!current || current === signature) {
    return {
      state: 'none',
      upstreamTitle: upstream.groupPlan.title,
      upstreamArticleUpdatedAt: upstream.groupPlan.articleUpdatedAt,
    }
  }
  return {
    state: 'updated',
    upstreamTitle: upstream.groupPlan.title,
    upstreamArticleUpdatedAt: upstream.groupPlan.articleUpdatedAt,
  }
}

/**
 * 把上游最新文章同步到配图项目。
 * articleUpdatedAt 用同步时间，保证 isPlanStale 能把现有配图策略标记为过期。
 */
export function applyUpstreamSync(
  project: IllustrationProject,
  upstream: ReverseProject,
): IllustrationProject {
  const plan = upstream.groupPlan
  if (!plan) return project
  const now = Date.now()
  const sourceNote = upstream.sourceNote
  return {
    ...project,
    article: plan.article,
    articleUpdatedAt: now,
    source: {
      ...project.source,
      kind: project.source?.kind ?? (sourceNote?.url ? 'xhs' : 'reverse'),
      title: sourceNote?.title ?? project.source?.title,
      author: sourceNote?.author ?? project.source?.author,
      url: sourceNote?.url ?? project.source?.url,
      caption: sourceNote?.desc ?? project.source?.caption,
      articleStyle: upstream.articleStyle ?? project.source?.articleStyle,
      styleBrief: buildHandoffStyleBrief(upstream) ?? project.source?.styleBrief,
      planId: upstream.id,
      planSignature: groupArticleSignature(plan),
    },
    updatedAt: now,
  }
}
