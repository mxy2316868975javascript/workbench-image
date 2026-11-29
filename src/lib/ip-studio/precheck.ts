/**
 * 照片预检：只判断可用性并提取照片中清晰可见的特征。
 * 明确禁止推断年龄、种族、健康、宗教、性取向等敏感属性。
 */
import { requestChatJson, contentToText } from '../chat-client'
import { loadIllustrationSettings } from '../db/illustration'
import { loadVisionSettings } from '../db/reverse'
import { makeVisionBlob } from '../image-utils'
import { extractJson } from '../llm'
import { getReverseVisionCandidates, runWithVisionFallback } from '../reverse-vision'
import { serializeBlob } from '../backup'
import type { IpIdentityLock, IpPhoto } from './types'

export interface IpPhotoPrecheckResult {
  usable: boolean
  issues: string[]
  visibleTraits: Partial<IpIdentityLock>
}

const SYSTEM_PROMPT = [
  '你是个人 IP 照片预检助手。用户会提供 1–2 张本人或已获授权的人物照片。',
  '只判断照片是否适合作为人物原型的身份参考：是否为单人、脸部是否清晰、是否有严重滤镜/遮挡/低清晰度、主图与辅助图是否存在特征冲突。',
  '只提取照片中清晰可见的特征：脸型、发型/发色、眼睛/眼镜、肤色/腮红、服装、配饰、比例、配色。',
  '禁止推断或写入年龄、种族、民族、健康、宗教、性取向等敏感属性；不要猜测照片里看不到的信息。',
  '只输出 JSON，不要 markdown 围栏或解释。结构：',
  '{"usable":true,"issues":[],"visible_traits":{"face_shape":"","hair":"","eyes_and_glasses":"","skin_and_blush":"","outfit":"","accessories":[],"proportions":"","palette":[]}}',
].join('\n')

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => pick(item)).filter(Boolean)
}

export async function precheckIpPhotos(options: {
  photos: IpPhoto[]
  signal?: AbortSignal
}): Promise<IpPhotoPrecheckResult> {
  if (options.photos.length === 0) throw new Error('先上传至少一张身份照片')
  const [vision, text] = await Promise.all([loadVisionSettings(), loadIllustrationSettings()])
  const candidates = getReverseVisionCandidates(vision, text)
  if (candidates.length === 0) {
    throw new Error('还没有配置视觉模型或支持图片输入的文本模型；可跳过 AI 预检，手动标记照片可用')
  }

  const images = await Promise.all(
    options.photos.map(async (photo) => {
      const resized = await makeVisionBlob(photo.blob)
      const serialized = await serializeBlob(resized)
      return {
        type: 'image_url' as const,
        image_url: { url: serialized.dataUrl },
      }
    }),
  )

  const content = await runWithVisionFallback(candidates, async (candidate) => {
    const choice = await requestChatJson({
      baseUrl: candidate.settings.visionBaseUrl,
      apiKey: candidate.settings.visionApiKey,
      model: candidate.settings.visionModel,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `请预检这 ${options.photos.length} 张照片。主图：${options.photos.find((photo) => photo.role === 'primary_identity')?.sourceRef || '未命名'}。`,
            },
            ...images,
          ],
        },
      ],
      temperature: 0.2,
      maxTokens: 2500,
      signal: options.signal,
    })
    if (choice.finishReason === 'length') {
      throw new Error('照片预检输出被 max_tokens 截断，请重试')
    }
    return contentToText(choice.content)
  })

  let parsed: unknown
  try {
    parsed = extractJson(content)
  } catch {
    throw new Error('照片预检返回的不是合法 JSON')
  }
  const record = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  const traits = record.visible_traits && typeof record.visible_traits === 'object'
    ? (record.visible_traits as Record<string, unknown>)
    : {}
  return {
    usable: record.usable === true,
    issues: stringList(record.issues),
    visibleTraits: {
      faceShape: pick(traits.face_shape),
      hair: pick(traits.hair),
      eyesAndGlasses: pick(traits.eyes_and_glasses),
      skinAndBlush: pick(traits.skin_and_blush),
      outfit: pick(traits.outfit),
      accessories: stringList(traits.accessories),
      proportions: pick(traits.proportions),
      ageImpression: '',
    },
  }
}

export function applyVisibleTraits(lock: IpIdentityLock, traits: Partial<IpIdentityLock>): IpIdentityLock {
  return {
    ...lock,
    faceShape: traits.faceShape || lock.faceShape,
    hair: traits.hair || lock.hair,
    eyesAndGlasses: traits.eyesAndGlasses || lock.eyesAndGlasses,
    skinAndBlush: traits.skinAndBlush || lock.skinAndBlush,
    outfit: traits.outfit || lock.outfit,
    accessories: traits.accessories?.length ? traits.accessories : lock.accessories,
    proportions: traits.proportions || lock.proportions,
  }
}
