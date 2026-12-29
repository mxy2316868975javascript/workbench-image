/** 通用封面生成链路：结构规格 → 版式修复 → 单图或分层分槽重绘 → 元素/清晰度审核 → 程序文字合成。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import { auditCoverImage } from './cover-audit.ts'
import { visibleCoverLines } from './cover-brief.ts'
import { resolveCoverGenerationSpec } from './cover-design.ts'
import { buildCoverCast, type CoverAuditResult, type CoverCast, stripCoverCopy } from './cover-director.ts'
import { composeCoverImage, drawCoverGuide } from './cover-guide.ts'
import { runCoverGenerationAttempts } from './cover-retry.ts'
import { rewriteCoverIllustrationPrompt } from './cover-rewrite.ts'
import {
  applyCoverSpecCopy,
  buildCoverVisualSpec,
  type CoverSpec,
  coverCopyTexts,
  coverSpecSummary,
} from './cover-spec.ts'
import { buildCoverStylePrompt } from './cover-style.ts'
import { optimizeLinkImagePrompt } from './generate.ts'
import { generateWithPolicyRetry } from './policy-retry.ts'
import { XHS_PUBLISH_SPEC } from './publish-spec.ts'
import type { TextVerifyResult } from './text-compare.ts'
import type { GenerationConfig, LinkCoverBrief, LinkSource } from './types.ts'

export interface CoverPipelineResult {
  result: { dataUrl: string; prompt: string; seed: number | null }
  check: TextVerifyResult
  warning: string | null
}

interface RequestCoverImageInput {
  prompt: string
  referenceDataUrl?: string
  referenceName?: string
  referenceFidelity?: 'low' | 'high'
  transparent?: boolean
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
  logLabel: string
}

/** 只调用图片模型；参考图只能是程序生成的骨架或本次生成的新人物风格样张，绝不带原图。 */
async function requestCoverImage(
  input: RequestCoverImageInput,
): Promise<{ dataUrl: string; prompt: string; seed: number | null }> {
  if (!ENDPOINTS.image.baseUrl || !ENDPOINTS.image.model) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法生成封面' })
  }
  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: ENDPOINTS.image.apiKey },
    {
      model: ENDPOINTS.image.model,
      prompt: input.prompt,
      n: 1,
      size: XHS_PUBLISH_SPEC.requestSize,
      quality: 'high',
      partialImages: input.onPartial ? 3 : undefined,
      referenceImages: input.referenceDataUrl
        ? [{ dataUrl: input.referenceDataUrl, name: input.referenceName ?? 'reference.png' }]
        : undefined,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity:
        input.referenceDataUrl && ENDPOINTS.image.refMode === 'edits' ? (input.referenceFidelity ?? 'high') : undefined,
      ...(input.transparent ? { background: 'transparent' as const, outputFormat: 'png' as const } : {}),
      extra: { response_format: 'b64_json' },
    },
    {
      signal: input.signal,
      connectTimeoutMs: 180_000,
      idleTimeoutMs: 300_000,
      logLabel: input.logLabel,
    },
  )
  let seed: number | null = null
  for await (const event of events) {
    if (event.type === 'done') continue
    const dataUrl = imageToDataUrl(event.image)
    if (!dataUrl) continue
    if (event.type === 'partial') {
      input.onPartial?.(dataUrl)
      continue
    }
    seed = event.image.seed ?? seed
    return { dataUrl, prompt: input.prompt, seed }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回封面图片' })
}

interface GenerateCoverIllustrationInput {
  prompt: string
  guideDataUrl: string
  useReference: boolean
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}

/** 单图模式：参考图只有程序生成的版式骨架。 */
export async function generateCoverIllustration(
  input: GenerateCoverIllustrationInput,
): Promise<{ dataUrl: string; prompt: string; seed: number | null }> {
  return requestCoverImage({
    prompt: input.prompt,
    referenceDataUrl: input.useReference ? input.guideDataUrl : undefined,
    referenceName: 'cover-layout-guide.png',
    referenceFidelity: 'high',
    signal: input.signal,
    onPartial: input.onPartial,
    logLabel: '链接拆解·封面重绘',
  })
}

function withOverrides(
  basePrompt: string,
  overrides: { topic?: string; illustration?: string; styleNote?: string } | undefined,
  forbiddenCopy: string[] = [],
): string {
  if (!overrides) return basePrompt
  const clean = (value?: string) => (value ? stripCoverCopy(value, forbiddenCopy) : '')
  const extras = [
    clean(overrides.topic) ? `主题补充：${clean(overrides.topic)}` : '',
    clean(overrides.illustration) ? `画面补充：${clean(overrides.illustration)}` : '',
    clean(overrides.styleNote) ? `画风补充：${clean(overrides.styleNote)}` : '',
  ].filter(Boolean)
  return extras.length > 0 ? `${basePrompt}\n${extras.join('\n')}` : basePrompt
}

function optimizeOverrides(input: {
  source: LinkSource
  config: GenerationConfig
  title?: string
  brief: string
  forbiddenCopy: string[]
  failure?: { message: string }
  previousPrompt?: string
  signal?: AbortSignal
}) {
  const cleanBrief = stripCoverCopy(input.brief, input.forbiddenCopy).slice(0, 800)
  return optimizeLinkImagePrompt({
    planRole: 'cover',
    purpose: 'policy',
    sourceTitle: stripCoverCopy(input.source.title, input.forbiddenCopy) || '封面插画',
    topic: stripCoverCopy(input.title?.trim() || input.source.title || '', input.forbiddenCopy) || '封面插画',
    illustration: cleanBrief || '纯插画封面底图，画面不出现任何文字',
    styleNote: buildCoverStylePrompt(input.config.styleNote),
    textLines: [],
    ...(input.failure ? { failure: { message: input.failure.message } } : {}),
    forbiddenTerms: input.forbiddenCopy,
    ...(input.previousPrompt ? { previousPrompt: input.previousPrompt } : {}),
    signal: input.signal,
  })
}

/** 审核的硬性问题（missing）阻断样图确认；issues 只作为建议性提示，不阻断生成。 */
function checkFromAudits(audits: CoverAuditResult[]): TextVerifyResult {
  const problems = audits.flatMap((audit) => audit.missing)
  return {
    matched: problems.length === 0,
    missing: [...new Set(problems)],
    extra: [],
    mismatched: [],
  }
}

async function generateSingleCover(input: {
  source: LinkSource
  spec: CoverSpec
  cast: CoverCast
  config: GenerationConfig
  title?: string
  forbiddenCopy?: string[]
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
  onStatus?: (message: string) => void
}): Promise<CoverPipelineResult> {
  const forbiddenCopy = input.forbiddenCopy ?? coverCopyTexts(input.spec)
  const guideDataUrl = drawCoverGuide(input.spec)
  input.onStatus?.('封面重绘 · 已生成版式骨架')
  input.onStatus?.('封面重绘 · 已安排新人物与元素清单')
  const generated = await runCoverGenerationAttempts(
    {
      spec: input.spec,
      cast: input.cast,
      styleNote: input.config.styleNote,
      forbiddenCopy,
      guideDataUrl,
      signal: input.signal,
      onPartial: input.onPartial,
      onStatus: input.onStatus,
    },
    {
      generate: ({ prompt, guideDataUrl: guide, signal, onPartial }) =>
        generateWithPolicyRetry({
          hasReference: true,
          signal,
          onStatus: input.onStatus,
          optimize: (failure) =>
            optimizeOverrides({
              source: input.source,
              config: input.config,
              title: input.title,
              brief: coverSpecSummary(input.spec),
              forbiddenCopy,
              failure,
              previousPrompt: prompt,
              signal,
            }),
          generate: (overrides, useReference) =>
            generateCoverIllustration({
              prompt: withOverrides(prompt, overrides, forbiddenCopy),
              guideDataUrl: guide,
              useReference,
              signal,
              onPartial,
            }),
        }),
      audit: async ({ dataUrl, spec, cast, styleNote, forbiddenCopy: forbidden, signal }) => {
        try {
          return await auditCoverImage({ dataUrl, spec, cast, styleNote, forbiddenCopy: forbidden, signal })
        } catch (error) {
          if (signal?.aborted) throw error
          throw new AppError({
            kind: 'validation',
            message: `封面元素审核失败，未合成文字：${error instanceof Error ? error.message : String(error)}`,
          })
        }
      },
      rewrite: (rewriteInput) => rewriteCoverIllustrationPrompt(rewriteInput),
    },
  )
  input.onStatus?.('封面重绘 · 合成文字层')
  const dataUrl = await composeCoverImage({
    spec: input.spec,
    illustrationDataUrl: generated.dataUrl,
  })
  return {
    result: { dataUrl, prompt: generated.prompt, seed: generated.seed },
    check: checkFromAudits([generated.audit]),
    warning: null,
  }
}

export async function generateCoverFromSpec(input: {
  source: LinkSource
  spec: CoverSpec
  castSeed: number
  config: GenerationConfig
  brief: LinkCoverBrief | null
  title?: string
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
  onStatus?: (message: string) => void
}): Promise<CoverPipelineResult> {
  const syncedSpec = input.brief
    ? applyCoverSpecCopy(input.spec, visibleCoverLines(input.brief), input.title ?? '')
    : input.spec
  const forbiddenCopy = coverCopyTexts(syncedSpec)
  const visualSpec = buildCoverVisualSpec(syncedSpec)
  const resolved = resolveCoverGenerationSpec(visualSpec)
  if (resolved.issues.length > 0) {
    throw new AppError({
      kind: 'validation',
      message: `封面版式预检失败：${resolved.issues.slice(0, 3).join('；')}`,
    })
  }
  const cast = buildCoverCast(resolved.spec, input.castSeed)
  return generateSingleCover({
    source: input.source,
    spec: resolved.spec,
    cast,
    config: input.config,
    title: input.title,
    forbiddenCopy,
    signal: input.signal,
    onPartial: input.onPartial,
    onStatus: input.onStatus,
  })
}
