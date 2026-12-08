import type { ComicScript, StoryboardPage } from '@/lib/comic'
import { AppError, messageOf } from '@/lib/errors'
import { autoFixStoryboard, type ScriptContext, scanStoryboard } from './script'
import {
  diffStoryboard,
  mergeScanIssues,
  type StoryboardIssue,
  scanStoryboardRules,
  storyboardHash,
  summarizeScan,
} from './storyboardQa'

export type StoryboardReviewMode = 'auto' | 'manual' | 'pre-page'

export interface StoryboardReviewResult {
  /** 自动修正后的分镜；manual/pre-page 模式就是原分镜。 */
  storyboard: StoryboardPage[]
  issues: StoryboardIssue[]
  summary: string
  fixedCount: number
  preFixStoryboard: StoryboardPage[] | null
  storyboardHash: string
  mode: StoryboardReviewMode
  error: string | null
}

export interface StoryboardReviewOptions {
  mode: StoryboardReviewMode
  textConfigured: boolean
  castNames?: string[]
}

function isAborted(error: unknown): boolean {
  return error instanceof AppError && error.kind === 'aborted'
}

/**
 * 分镜体检编排：规则 → 模型 →（仅 auto 模式）一次自动修正。
 * 这个函数不写 store、不写 draft，失败也不会抛给生成流程；只有用户主动中断才抛。
 */
export async function reviewStoryboard(
  ctx: ScriptContext | null,
  script: ComicScript,
  options: StoryboardReviewOptions,
): Promise<StoryboardReviewResult> {
  const ruleIssues = scanStoryboardRules(script)
  let modelIssues: StoryboardIssue[] = []
  let modelSummary = ''
  let error: string | null = null

  if (options.textConfigured && ctx && script.storyboard.length > 0) {
    try {
      const scan = await scanStoryboard(
        ctx,
        script.source,
        script.beats,
        script.pagePlan,
        script.storyboard,
        options.castNames ?? [],
      )
      modelIssues = scan.issues
      modelSummary = scan.summary
    } catch (cause) {
      if (isAborted(cause)) throw cause
      error = messageOf(cause)
    }
  }

  const issues = mergeScanIssues(ruleIssues, modelIssues)
  let fixed = script.storyboard
  let fixedCount = 0
  let preFixStoryboard: StoryboardPage[] | null = null

  if (options.mode === 'auto' && options.textConfigured && ctx && issues.some((item) => item.severity === 'fix')) {
    try {
      const candidate = await autoFixStoryboard(
        ctx,
        script.source,
        script.beats,
        script.pagePlan,
        script.storyboard,
        issues,
        options.castNames ?? [],
      )
      const diff = diffStoryboard(script.storyboard, candidate)
      const fixedPanels = new Set(diff.map((item) => `${item.pageId}:${item.slot}`)).size
      if (fixedPanels > 0) {
        fixed = candidate
        fixedCount = fixedPanels
        preFixStoryboard = script.storyboard
      }
    } catch (cause) {
      if (isAborted(cause)) throw cause
      error = [error, `自动修正失败：${messageOf(cause)}`].filter(Boolean).join('；')
    }
  }

  return {
    storyboard: fixed,
    issues,
    summary: modelSummary || summarizeScan(issues).text,
    fixedCount,
    preFixStoryboard,
    storyboardHash: storyboardHash(fixed),
    mode: options.mode,
    error,
  }
}
