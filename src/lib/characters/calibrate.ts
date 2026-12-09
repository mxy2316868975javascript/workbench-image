/**
 * 角色卡试拍校准：出图 → 一致性评分 → 按 issues 改卡 → 再出图，直到达标或用完轮数。
 *
 * 关键约束：必须用 buildImagePrompt 拼 legacy 提示词。
 * full 模式下 shot.prompt 原样发送，角色卡字段不参与出图，改卡就失去意义。
 *
 * 外部能力全部注入：出图依赖 DOM/网络，评分依赖 canvas 缩放，
 * 两者都不适合在 Node 测试里跑，注入后本模块保持纯逻辑。
 */

import { AppError } from '../errors.ts'
import { DEFAULT_NEGATIVE_PROMPT } from '../generation/types.ts'
import { buildImagePrompt } from './prompt.ts'
import { applyRepair, type CharacterRepairResult } from './repair.ts'
import { type CharacterDraft, DEFAULT_SHOT_SIZE } from './types.ts'

/** 试拍指令：正面全身、纯色背景，便于逐项比对脸、配色、服装和比例。 */
export const TRIAL_SHOT_PROMPT =
  '正面全身站姿，双手自然垂放，纯色浅背景，完整展示角色设计；不要其他人物，不要文字、水印或对话气泡。'

export const DEFAULT_CALIBRATE_THRESHOLD = 80
export const DEFAULT_CALIBRATE_ROUNDS = 3
export const MAX_CALIBRATE_ROUNDS = 6

export interface CalibrateScore {
  /** 0-100 */
  score: number
  issues: string[]
}

export interface CalibrateGenerateInput {
  prompt: string
  negativePrompt: string
  size: string
  referenceImages: string[]
  signal?: AbortSignal
}

export interface CalibrateScoreInput {
  referenceImages: string[]
  candidate: string
  signal?: AbortSignal
}

export interface CalibrateRepairInput {
  draft: CharacterDraft
  issues: string[]
  referenceImages: string[]
  signal?: AbortSignal
}

export interface CalibrateDeps {
  /** 出图，返回可用于展示和评分的 data URL */
  generate: (input: CalibrateGenerateInput) => Promise<string>
  /** 一致性评分；返回 null 表示评分不可用 */
  score: (input: CalibrateScoreInput) => Promise<CalibrateScore | null>
  /** 按 issues 修卡 */
  repair: (input: CalibrateRepairInput) => Promise<CharacterRepairResult>
}

export interface CalibrateTrial {
  /** 第几次试拍，从 1 开始 */
  round: number
  /** 本轮使用的卡；第 1 轮是原卡 */
  draft: CharacterDraft
  /** 本轮实际发送的提示词 */
  prompt: string
  /** 试拍图 data URL */
  imageUrl: string
  /** 0-100 */
  score: number
  issues: string[]
  /** 本轮改了什么；第 1 轮为 null */
  reason: string | null
}

export interface CalibrateResult {
  /** 是否有某一轮达到阈值 */
  accepted: boolean
  /** 分数最高的一轮；分数相同时保留较早的一轮 */
  best: CalibrateTrial
  rounds: CalibrateTrial[]
}

export interface CalibrateInput {
  draft: CharacterDraft
  referenceImages: string[]
  /** 达标线，默认 80 */
  threshold?: number
  /** 试拍轮数上限，默认 3，夹到 1-6 */
  maxRounds?: number
  /** 出图尺寸，默认 1024x1536 */
  size?: string
  /** 负向词；省略时用卡片级配置 */
  negativePrompt?: string
  signal?: AbortSignal
  /** 每完成一轮回调一次，供 UI 逐轮渲染 */
  onRound?: (trial: CalibrateTrial) => void
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.trunc(value)))
}

function ensureNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AppError({ kind: 'aborted', message: '校准已取消' })
}

function pickBest(rounds: CalibrateTrial[]): CalibrateTrial {
  const [first, ...rest] = rounds
  if (!first) throw new AppError({ kind: 'validation', message: '校准没有产生任何试拍结果' })
  let best = first
  for (const trial of rest) {
    if (trial.score > best.score) best = trial
  }
  return best
}

/**
 * 跑一轮试拍校准。
 * 没有参考图、或评分不可用时直接抛错：校准的意义就是评分，不能静默返回"未达标"。
 */
export async function calibrateCharacter(input: CalibrateInput, deps: CalibrateDeps): Promise<CalibrateResult> {
  const references = input.referenceImages
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
  if (references.length === 0) {
    throw new AppError({ kind: 'validation', message: '试拍校准至少需要一张参考图' })
  }

  const threshold = clamp(input.threshold ?? DEFAULT_CALIBRATE_THRESHOLD, 0, 100)
  const maxRounds = Math.max(1, clamp(input.maxRounds ?? DEFAULT_CALIBRATE_ROUNDS, 1, MAX_CALIBRATE_ROUNDS))
  const size = input.size?.trim() || DEFAULT_SHOT_SIZE
  const negativePrompt =
    input.negativePrompt?.trim() || input.draft.generation.negativePrompt.trim() || DEFAULT_NEGATIVE_PROMPT

  let current = input.draft
  let pendingReason: string | null = null
  const rounds: CalibrateTrial[] = []

  for (let round = 1; round <= maxRounds; round += 1) {
    ensureNotAborted(input.signal)

    const prompt = buildImagePrompt(current, TRIAL_SHOT_PROMPT, { referenceCount: references.length })
    const imageUrl = await deps.generate({
      prompt,
      negativePrompt,
      size,
      referenceImages: references,
      signal: input.signal,
    })
    if (!imageUrl.trim()) {
      throw new AppError({ kind: 'validation', message: `第 ${round} 轮试拍没有拿到图片` })
    }

    const scored = await deps.score({ referenceImages: references, candidate: imageUrl, signal: input.signal })
    if (!scored) {
      throw new AppError({
        kind: 'validation',
        message: '一致性评分不可用：请确认文本端点已配置且模型支持视觉输入',
      })
    }

    const trial: CalibrateTrial = {
      round,
      draft: current,
      prompt,
      imageUrl,
      score: scored.score,
      issues: scored.issues,
      reason: pendingReason,
    }
    rounds.push(trial)
    input.onRound?.(trial)

    if (scored.score >= threshold) return { accepted: true, best: trial, rounds }
    if (round === maxRounds) break

    ensureNotAborted(input.signal)
    const repair = await deps.repair({
      draft: current,
      issues: scored.issues,
      referenceImages: references,
      signal: input.signal,
    })
    current = applyRepair(current, repair)
    pendingReason = repair.reason
  }

  return { accepted: false, best: pickBest(rounds), rounds }
}
