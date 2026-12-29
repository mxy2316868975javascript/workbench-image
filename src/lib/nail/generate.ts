/** 美甲生图调用：按模式和槽位组织参考图顺序，统一走现有图片流式端点。 */

import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { fitImageDataUrlToSize } from '../image-data.ts'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import type { ReferenceImage } from '../openai/types.ts'
import { buildNailPrompt, nailReferenceRoles } from './prompt.ts'
import type { NailDraft, NailPlan } from './types.ts'

export interface NailGenerateResult {
  dataUrl: string
  prompt: string
  seed: number | null
  size: string
}

/** 生成一张 AI 槽位图；合成卡不经过这里。 */
export async function generateNailImage(input: {
  draft: NailDraft
  plan: NailPlan
  designDataUrl?: string
  handDataUrl?: string
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}): Promise<NailGenerateResult> {
  if (!ENDPOINTS.image.baseUrl || !ENDPOINTS.image.model) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法生成美甲图' })
  }
  const hasDesign = Boolean(input.designDataUrl)
  const hasHand = Boolean(input.handDataUrl)
  const referenceRoles = nailReferenceRoles({
    draft: input.draft,
    slot: input.plan.slot,
    hasDesign,
    hasHand,
  })
  const prompt = buildNailPrompt({
    draft: input.draft,
    slot: input.plan.slot,
    referenceRoles,
  })
  if (!prompt) {
    throw new AppError({ kind: 'validation', message: '当前槽位不需要 AI 生图' })
  }

  const referenceImages: ReferenceImage[] = []
  for (const role of referenceRoles) {
    if (role === 'design' && input.designDataUrl) {
      referenceImages.push({ dataUrl: input.designDataUrl, name: 'design-1.webp' })
    } else if (role === 'hand' && input.handDataUrl) {
      referenceImages.push({ dataUrl: input.handDataUrl, name: 'hand-1.webp' })
    }
  }
  const hasReferences = referenceImages.length > 0

  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: ENDPOINTS.image.apiKey },
    {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size: input.plan.requestSize || `${input.plan.width}x${input.plan.height}`,
      partialImages: input.onPartial ? 3 : undefined,
      referenceImages: hasReferences ? referenceImages : undefined,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: hasReferences && ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
      extra: { response_format: 'b64_json' },
    },
    {
      signal: input.signal,
      connectTimeoutMs: 180_000,
      idleTimeoutMs: 300_000,
      logLabel: `美甲·${input.plan.title}`,
    },
  )

  for await (const event of events) {
    if (event.type === 'done') continue
    const dataUrl = imageToDataUrl(event.image)
    if (!dataUrl) continue
    if (event.type === 'partial') {
      input.onPartial?.(dataUrl)
      continue
    }
    const finalDataUrl = await fitImageDataUrlToSize(dataUrl, input.plan.width, input.plan.height)
    return {
      dataUrl: finalDataUrl,
      prompt,
      seed: event.image.seed,
      size: input.plan.requestSize || `${input.plan.width}x${input.plan.height}`,
    }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}
