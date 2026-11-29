/**
 * QA 问题标题的展示文案。
 * 清单条目本身是“必过项”的肯定句，直接展示会读成结论；
 * 失败项和失败信号需要加前缀，避免“画面里没有任何文字”看起来像在陈述通过。
 */
import type { IllustrationQaIssue } from '../types'

export function qaIssueLabel(issue: Pick<IllustrationQaIssue, 'code' | 'item'>): string {
  if (issue.code === 'must-pass') return `未通过：${issue.item}`
  if (issue.code === 'failure-signal') return `命中失败信号：${issue.item}`
  return issue.item
}
