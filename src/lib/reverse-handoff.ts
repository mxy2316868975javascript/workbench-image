/**
 * 反推 → 正文配图交接桥。
 *
 * 反推负责小红书正文/文案风格/新文章/IP；正文配图负责小黑 shot list、
 * 生成、QA 和导出。这里只做纯数据映射，不碰 Store 或网络。
 */
import { createEmptyProject, defaultIpSnapshot } from './illustration/project'
import { groupArticleSignature } from './reverse-project'
import type { GroupIpProfile } from './ip-studio/types'
import type { IllustrationProject, ReverseGroupPlan, ReverseProject } from './types'

export interface ReverseHandoffInput {
  reverseProject: ReverseProject
  plan: ReverseGroupPlan
  /** 原创 IP 可选；缺省时配图项目使用小黑默认形象 */
  ip?: GroupIpProfile
}

/**
 * 只把“文案风格 + 原笔记构图/信息结构”作为 shot list 参考。
 * 不把 sharedPrompt 的视觉风格词带过去，最终画面仍按小黑视觉 DNA。
 */
export function buildHandoffStyleBrief(reverseProject: ReverseProject): string | undefined {
  const parts = [
    reverseProject.articleStyle?.trim()
      ? `原文文案风格：${reverseProject.articleStyle.trim()}`
      : '',
    reverseProject.sharedAnalysis?.composition?.trim()
      ? `原笔记构图/信息结构：${reverseProject.sharedAnalysis.composition.trim()}`
      : '',
  ].filter(Boolean)
  return parts.length > 0 ? parts.join('\n') : undefined
}

export function buildIllustrationProjectFromReverse(
  input: ReverseHandoffInput,
): IllustrationProject {
  const { reverseProject, plan, ip } = input
  const now = Date.now()
  const project = createEmptyProject(now)
  const styleBrief = buildHandoffStyleBrief(reverseProject)
  const sourceNote = reverseProject.sourceNote

  return {
    ...project,
    title: plan.title.trim() || reverseProject.name || '未命名配图',
    article: plan.article,
    articleUpdatedAt: plan.articleUpdatedAt ?? plan.updatedAt ?? now,
    shots: [],
    planGeneratedAt: undefined,
    ip: ip
      ? {
          mode: 'custom',
          id: ip.id,
          name: ip.name,
          brief: ip.brief,
          appearance: ip.appearance,
          outfit: ip.outfit,
          colors: ip.colors,
          personality: ip.personality,
          templateId: ip.templateId,
          sheetBlob: ip.sheetBlob,
          sheetMime: ip.sheetBlob?.type || undefined,
        }
      : defaultIpSnapshot(),
    useIpReference: !!ip?.sheetBlob,
    autoQa: true,
    source: {
      kind: sourceNote?.url ? 'xhs' : 'reverse',
      title: sourceNote?.title || reverseProject.name,
      author: sourceNote?.author,
      url: sourceNote?.url,
      caption: sourceNote?.desc,
      articleStyle: reverseProject.articleStyle,
      styleBrief,
      planId: reverseProject.id,
      planSignature: groupArticleSignature(plan),
    },
    createdAt: now,
    updatedAt: now,
  }
}
