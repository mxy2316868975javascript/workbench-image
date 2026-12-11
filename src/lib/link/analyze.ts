import type { LinkAnalysis, LinkSource } from './types'
import { platformLabel } from './types.ts'

export interface LinkLlmInsight {
  summary?: string
  insights?: string[]
  model?: string
}

function formatCount(value: number | null): string {
  return value === null ? '未知' : String(value)
}

/** 规则摘要：没有模型结果时，用作品元数据拼一段可读摘要。 */
export function buildRuleSummary(source: LinkSource | null): string {
  if (!source) return '还没有作品信息。'
  const parts = [`${platformLabel(source.platform)} · ${source.author || '未知作者'}`]
  if (source.title) parts.push(`《${source.title}》`)
  const stats = source.stats
  parts.push(
    `赞 ${formatCount(stats.likes)} / 收藏 ${formatCount(stats.collects)} / 评论 ${formatCount(stats.comments)} / 分享 ${formatCount(stats.shares)}`,
  )
  if (source.tags.length > 0) parts.push(`标签：${source.tags.join('、')}`)
  return `${parts.join('；')}。`
}

/** 规则分析：只整理作品信息和可选的模型结果，不再处理评论。 */
export function analyzeLink(source: LinkSource | null, llm?: LinkLlmInsight): LinkAnalysis {
  const summary = llm?.summary?.trim() || buildRuleSummary(source)
  return {
    summary,
    insights: llm?.insights ?? [],
    source: llm ? 'llm' : 'rules',
    model: llm?.model ?? '',
    createdAt: new Date().toISOString(),
  }
}
