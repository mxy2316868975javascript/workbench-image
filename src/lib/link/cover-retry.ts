/** 封面生成重试编排：审核失败后的每次重试都必须先经 LLM 改写并丰富提示词。 */
import { AppError } from '../errors.ts'
import {
  buildCoverIllustrationPrompt,
  type CoverAuditResult,
  type CoverCast,
  type CoverPromptRewrite,
  coverAuditGate,
} from './cover-director.ts'
import type { CoverRewriteInput } from './cover-rewrite.ts'
import type { CoverSpec } from './cover-spec.ts'

export const MAX_COVER_GENERATION_ATTEMPTS = 2

export interface CoverGenerationAttemptDeps {
  generate: (input: {
    attempt: number
    prompt: string
    guideDataUrl: string
    signal?: AbortSignal
    onPartial?: (dataUrl: string) => void
  }) => Promise<{ dataUrl: string; prompt: string; seed: number | null }>
  audit: (input: {
    dataUrl: string
    spec: CoverSpec
    cast: CoverCast
    styleNote?: string
    forbiddenCopy: string[]
    signal?: AbortSignal
  }) => Promise<CoverAuditResult>
  rewrite: (input: CoverRewriteInput) => Promise<CoverPromptRewrite>
}

export async function runCoverGenerationAttempts(
  input: {
    spec: CoverSpec
    cast: CoverCast
    styleNote?: string
    forbiddenCopy: string[]
    guideDataUrl: string
    signal?: AbortSignal
    onPartial?: (dataUrl: string) => void
    onStatus?: (message: string) => void
  },
  deps: CoverGenerationAttemptDeps,
): Promise<{ dataUrl: string; prompt: string; seed: number | null; audit: CoverAuditResult }> {
  let prompt = buildCoverIllustrationPrompt(input.spec, input.cast, input.styleNote, input.forbiddenCopy)
  let lastDataUrl = ''
  let lastPrompt = prompt
  let lastSeed: number | null = null
  let audit: CoverAuditResult | null = null
  for (let attempt = 0; attempt < MAX_COVER_GENERATION_ATTEMPTS; attempt += 1) {
    input.onStatus?.(attempt === 0 ? '封面重绘 · 生成中' : '封面重绘 · 补全缺失元素')
    const generated = await deps.generate({
      attempt,
      prompt,
      guideDataUrl: input.guideDataUrl,
      signal: input.signal,
      onPartial: input.onPartial,
    })
    lastDataUrl = generated.dataUrl
    lastPrompt = generated.prompt
    lastSeed = generated.seed
    input.onStatus?.('封面重绘 · 核对人物与元素')
    audit = await deps.audit({
      dataUrl: lastDataUrl,
      spec: input.spec,
      cast: input.cast,
      styleNote: input.styleNote,
      forbiddenCopy: input.forbiddenCopy,
      signal: input.signal,
    })
    const gate = coverAuditGate(audit)
    if (!gate) break
    if (attempt >= MAX_COVER_GENERATION_ATTEMPTS - 1) {
      throw new AppError({ kind: 'validation', message: `${gate}，已重试 1 次仍存在` })
    }
    input.onStatus?.('封面重绘 · AI 正在改写并丰富提示词后重试')
    const rewrite = await deps.rewrite({
      spec: input.spec,
      cast: input.cast,
      styleNote: input.styleNote,
      forbiddenCopy: input.forbiddenCopy,
      audit,
      previousPrompt: prompt,
      attempt: attempt + 1,
      signal: input.signal,
    })
    prompt = buildCoverIllustrationPrompt(input.spec, input.cast, input.styleNote, input.forbiddenCopy, rewrite)
  }
  const gate = coverAuditGate(audit)
  if (gate || !audit) {
    throw new AppError({ kind: 'validation', message: gate || '封面插画审核未完成，未合成文字' })
  }
  return { dataUrl: lastDataUrl, prompt: lastPrompt, seed: lastSeed, audit }
}
