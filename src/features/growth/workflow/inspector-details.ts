/** 检查器里的纯展示数据，便于单测；UI 只负责渲染字段。 */

import { evaluateGrowthImageCheck } from '../../../lib/growth/image-lines.ts'
import { type GrowthDraft, growthKindLabel, growthLanguageLabel } from '../../../lib/growth/types.ts'
import {
  contentVersionOf,
  isAccountConfirmed,
  isAccountFresh,
  isContentConfirmed,
  isMaintenanceFresh,
  isMonetizationFresh,
  isNicheConfirmed,
  isNicheFresh,
  isPostsFresh,
  isResearchConfirmed,
  isResearchFresh,
  nicheVersionOf,
} from '../../../lib/growth/version.ts'
import type { GrowthNodeId } from './model.ts'

export interface GrowthDetailField {
  label: string
  value: string
}

function yesNo(value: boolean, yes = '已确认', no = '待确认'): string {
  return value ? yes : no
}

export function growthNicheDetails(draft: GrowthDraft): GrowthDetailField[] {
  const fields: GrowthDetailField[] = [
    { label: '内容语言', value: growthLanguageLabel(draft.language) },
    { label: '大方向', value: draft.nicheInput.trim() || '未填写' },
  ]
  if (draft.nicheBrief) {
    fields.push(
      { label: '细分领域', value: draft.nicheBrief.niche },
      { label: '目标受众', value: draft.nicheBrief.audience },
      { label: '一句话定位', value: draft.nicheBrief.positioning },
      { label: '内容支柱', value: draft.nicheBrief.pillars.join('、') || '无' },
      { label: '关键词', value: draft.nicheBrief.keywords.join('、') || '无' },
      { label: '版本状态', value: isNicheFresh(draft) ? yesNo(isNicheConfirmed(draft)) : '输入已变化，需重新生成' },
    )
  }
  return fields
}

export function growthAccountDetails(draft: GrowthDraft): GrowthDetailField[] {
  const account = draft.account
  if (!account) return [{ label: '状态', value: isNicheConfirmed(draft) ? '等待生成包装方案' : '等待确认定位' }]
  return [
    { label: '显示名', value: account.displayName || '未填写' },
    { label: '用户名', value: account.username ? `@${account.username}` : '未填写' },
    { label: '简介', value: account.bio || '未填写' },
    { label: 'Logo 提示词', value: account.logoPrompt || '未填写' },
    {
      label: '版本状态',
      value: isAccountFresh(draft) ? yesNo(isAccountConfirmed(draft)) : '上游已变化，需重新生成',
    },
    {
      label: 'Logo',
      value:
        draft.logoStatus === 'done'
          ? '已生成'
          : draft.logoStatus === 'error'
            ? '生成失败'
            : draft.logoStatus === 'generating'
              ? '生成中'
              : '未生成',
    },
  ]
}

export function growthResearchDetails(draft: GrowthDraft): GrowthDetailField[] {
  const analyzed = draft.references.filter((reference) => reference.analysis).length
  return [
    { label: '对标数量', value: String(draft.references.length) },
    { label: '已拆解', value: String(analyzed) },
    { label: '共性条数', value: String(draft.researchSummary.length) },
    {
      label: '状态',
      value: isResearchFresh(draft)
        ? yesNo(isResearchConfirmed(draft))
        : draft.references.length > 0
          ? '等待拆解或汇总'
          : '等待添加对标',
    },
  ]
}

export function growthRemixDetails(draft: GrowthDraft): GrowthDetailField[] {
  return [
    { label: '目标条数', value: String(draft.postCount) },
    { label: '已生成', value: String(draft.posts.length) },
    {
      label: '状态',
      value: isPostsFresh(draft)
        ? yesNo(isContentConfirmed(draft))
        : draft.posts.length > 0
          ? '上游已变化，文案过期'
          : '等待生成',
    },
  ]
}

export function growthVisualDetails(draft: GrowthDraft): GrowthDetailField[] {
  const donePosts = draft.posts.filter((post) => post.imageStatus === 'done')
  const failed = draft.posts.filter((post) => post.imageStatus === 'error').length
  const passed = donePosts.filter((post) => evaluateGrowthImageCheck(post.imageCheck).status === 'passed').length
  const needsCheck = donePosts.filter(
    (post) => evaluateGrowthImageCheck(post.imageCheck).status === 'needs_check',
  ).length
  return [
    { label: '已完成', value: `${donePosts.length}/${draft.posts.length}` },
    { label: '失败', value: String(failed) },
    { label: '文字校对', value: `${passed} 通过 · ${needsCheck} 需检查` },
    { label: '文案版本', value: draft.posts.length > 0 ? (isPostsFresh(draft) ? '当前' : '已过期') : '无' },
  ]
}

export function growthScheduleDetails(draft: GrowthDraft): GrowthDetailField[] {
  return [
    { label: '起始日期', value: draft.startDate },
    { label: '排期条数', value: String(draft.schedule.length) },
    { label: '帖子数', value: String(draft.posts.length) },
    { label: '内容版本', value: contentVersionOf(draft) ? '已锁定' : '空' },
  ]
}

export function growthEngageDetails(draft: GrowthDraft): GrowthDetailField[] {
  if (!draft.maintenance) {
    return [{ label: '状态', value: isContentConfirmed(draft) ? '等待生成维护方案' : '等待确认文案' }]
  }
  return [
    { label: '回复模板', value: String(draft.maintenance.replies.length) },
    { label: '维护清单', value: String(draft.maintenance.checklist.length) },
    { label: '状态', value: isMaintenanceFresh(draft) ? '当前' : '内容已变化，需重新生成' },
  ]
}

export function growthMonetizeDetails(draft: GrowthDraft): GrowthDetailField[] {
  const monetization = draft.monetization
  if (!monetization) {
    return [{ label: '状态', value: isNicheConfirmed(draft) ? '等待生成变现方案' : '等待确认定位' }]
  }
  return [
    { label: '方案数量', value: String(monetization.options.length) },
    {
      label: '已选方案',
      value: monetization.selectedKind ? growthKindLabel(monetization.selectedKind) : '未选择',
    },
    { label: '状态', value: isMonetizationFresh(draft) ? '当前' : '定位已变化，需重新生成' },
    { label: '版本输入', value: nicheVersionOf(draft) ? '当前定位' : '空' },
  ]
}

export function buildGrowthDetails(draft: GrowthDraft): Record<GrowthNodeId, GrowthDetailField[]> {
  return {
    niche: growthNicheDetails(draft),
    account: growthAccountDetails(draft),
    research: growthResearchDetails(draft),
    remix: growthRemixDetails(draft),
    visual: growthVisualDetails(draft),
    schedule: growthScheduleDetails(draft),
    engage: growthEngageDetails(draft),
    monetize: growthMonetizeDetails(draft),
  }
}
