/** 把独立生图表单翻译成 OpenAI 兼容的 ImageRequest；只做纯数据转换，不发请求。 */

import { AppError } from '../errors.ts'
import type { ImageReferenceMode, ImageRequest, ReferenceImage } from '../openai/types.ts'
import { type DrawForm, MAX_DRAW_REFERENCES, normalizeDrawForm } from './types.ts'

export interface DrawReferenceInput {
  dataUrl: string
  name?: string
  mimeType?: string
}

export interface DrawRequestInput {
  form: DrawForm
  references?: DrawReferenceInput[]
  model: string
  refMode: ImageReferenceMode
}

function toReferenceImage(reference: DrawReferenceInput): ReferenceImage {
  return {
    dataUrl: reference.dataUrl,
    name: reference.name,
    mimeType: reference.mimeType,
  }
}

/**
 * 生成请求参数。
 * 固定 seed 才发送 seed；随机模式交给端点；参考图为空时仍走纯文生图。
 */
export function buildDrawRequest(input: DrawRequestInput): ImageRequest {
  const form = normalizeDrawForm(input.form)
  const prompt = form.prompt.trim()
  if (!prompt) throw new AppError({ kind: 'validation', message: '请先填写提示词' })

  const model = input.model.trim()
  if (!model) throw new AppError({ kind: 'validation', message: '请先配置图片模型名称' })

  const references = (input.references ?? [])
    .filter((reference) => reference.dataUrl.startsWith('data:image/'))
    .slice(0, MAX_DRAW_REFERENCES)
    .map(toReferenceImage)
  const hasReferences = references.length > 0
  const seed = form.seedMode === 'fixed' && form.seed !== null ? form.seed : undefined
  const negativePrompt = form.negativePrompt.trim()

  return {
    model,
    prompt,
    n: form.count,
    size: form.size,
    quality: form.quality,
    background: form.background,
    outputFormat: form.outputFormat,
    partialImages: 0,
    seed,
    negativePrompt: negativePrompt || undefined,
    referenceImages: hasReferences ? references : undefined,
    referenceMode: hasReferences ? input.refMode : undefined,
    inputFidelity: hasReferences && input.refMode === 'edits' ? 'high' : undefined,
  }
}
