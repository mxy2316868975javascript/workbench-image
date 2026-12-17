/** 内容增长图上文字的期望行与校验判定：纯函数，供提示词、OCR 校验、UI、导出共用。 */
import { findUnexpectedText, type TextVerifyResult } from '../link/text-compare.ts'
import type { GrowthPost } from './types.ts'

export interface GrowthImageText {
  title: string
  subtitle: string
  points: string[]
}

/** 生成图里必须逐字出现的文字行：主标题、副标题、各条要点。 */
export function postImageLines(post: Pick<GrowthPost, 'imageTitle' | 'imageSubtitle' | 'imagePoints'>): string[] {
  return [post.imageTitle.trim(), post.imageSubtitle.trim(), ...post.imagePoints.map((point) => point.trim())].filter(
    Boolean,
  )
}

export type GrowthImageCheckStatus = 'unverified' | 'passed' | 'needs_check'

export interface GrowthImageCheckEvaluation {
  status: GrowthImageCheckStatus
  needsRedraw: boolean
  unexpected: string[]
  summary: string
}

/** 把 OCR 比对结果压成 UI 文案，并决定是否值得自动重绘一次。 */
export function evaluateGrowthImageCheck(check: TextVerifyResult | null): GrowthImageCheckEvaluation {
  if (!check) {
    return { status: 'unverified', needsRedraw: false, unexpected: [], summary: '未校对' }
  }
  const mismatchedExpected = new Set(check.mismatched.map((item) => item.expected))
  const mismatchedActual = new Set(check.mismatched.map((item) => item.actual))
  const missingOnly = check.missing.filter((line) => !mismatchedExpected.has(line))
  const unexpected = findUnexpectedText(check.extra.filter((line) => !mismatchedActual.has(line)))

  const problems: string[] = []
  if (check.mismatched.length > 0) problems.push(`错 ${check.mismatched.length} 行`)
  if (missingOnly.length > 0) problems.push(`缺 ${missingOnly.length} 行`)
  if (unexpected.length > 0) problems.push(`多余文字 ${unexpected.length} 处`)
  if (problems.length === 0) {
    return { status: 'passed', needsRedraw: false, unexpected, summary: '文字校对通过' }
  }
  return {
    status: 'needs_check',
    needsRedraw: true,
    unexpected,
    summary: `需检查：${problems.join(' / ')}`,
  }
}
