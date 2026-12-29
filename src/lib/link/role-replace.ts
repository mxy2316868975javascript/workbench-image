/** 角色替换生图：把原帖图片里的人物替换成角色资产库里的 IP，保持原图版式与文字。 */
import { ENDPOINTS } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { dataUrlToBlob } from '../image-data.ts'
import { imageToDataUrl, streamImage } from '../openai/images.ts'
import { buildRoleReplacePrompt, roleReplaceRequestSize } from './role-replace-prompt.ts'

export {
  buildRoleReplacePlans,
  buildRoleReplacePrompt,
  DEFAULT_ROLE_REPLACE_PROMPT,
  effectiveRoleReplacePrompt,
  roleReplaceConfigOf,
  roleReplaceRequestSize,
} from './role-replace-prompt.ts'

async function imageSizeOf(dataUrl: string): Promise<{ width: number; height: number } | null> {
  try {
    if (typeof createImageBitmap !== 'function') return null
    const bitmap = await createImageBitmap(dataUrlToBlob(dataUrl))
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  } catch {
    return null
  }
}

export interface RoleReplaceImageResult {
  dataUrl: string
  prompt: string
  seed: number | null
  size: string
}

/** 调用图片 edits 端点替换一张原图：参考图顺序为「原图 + 角色参考图」。 */
export async function generateRoleReplaceImage(input: {
  sourceDataUrl: string
  referenceDataUrls: string[]
  prompt: string
  characterName?: string
  planIndex: number
  signal?: AbortSignal
  onPartial?: (dataUrl: string) => void
}): Promise<RoleReplaceImageResult> {
  if (!ENDPOINTS.image.baseUrl || !ENDPOINTS.image.model) {
    throw new AppError({ kind: 'validation', message: '未配置图片模型，无法替换角色' })
  }
  const referenceUrls = input.referenceDataUrls.filter(Boolean).slice(0, 3)
  if (referenceUrls.length === 0) {
    throw new AppError({ kind: 'validation', message: '缺少角色参考图，请先选择角色卡' })
  }
  const prompt = buildRoleReplacePrompt({
    prompt: input.prompt,
    characterName: input.characterName,
    referenceCount: referenceUrls.length,
  })
  const dimensions = await imageSizeOf(input.sourceDataUrl)
  const size = dimensions ? roleReplaceRequestSize(dimensions.width, dimensions.height) : '1152x1536'
  const referenceImages = [
    { dataUrl: input.sourceDataUrl, name: 'source-1.webp' },
    ...referenceUrls.map((dataUrl, index) => ({ dataUrl, name: `character-${index + 1}.webp` })),
  ]

  const events = streamImage(
    { baseUrl: ENDPOINTS.image.baseUrl, apiKey: ENDPOINTS.image.apiKey },
    {
      model: ENDPOINTS.image.model,
      prompt,
      n: 1,
      size,
      partialImages: input.onPartial ? 3 : undefined,
      referenceImages,
      referenceMode: ENDPOINTS.image.refMode,
      inputFidelity: ENDPOINTS.image.refMode === 'edits' ? 'high' : undefined,
      extra: { response_format: 'b64_json' },
    },
    {
      signal: input.signal,
      connectTimeoutMs: 180_000,
      idleTimeoutMs: 300_000,
      logLabel: `角色替换·第 ${input.planIndex + 1} 张`,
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
    return { dataUrl, prompt, seed: event.image.seed, size }
  }
  throw new AppError({ kind: 'network', message: '图片模型没有返回图片' })
}
