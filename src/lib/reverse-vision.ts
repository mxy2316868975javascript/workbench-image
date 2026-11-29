/**
 * 反推视觉端点的候选顺序与 404 回退；与具体项目/store 解耦，供「反推重绘」和独立「图片反推」共用。
 */
import type { IllustrationSettings, VisionSettings } from './types'

export interface ReverseVisionCandidate {
  settings: VisionSettings
  source: 'vision' | 'text'
}

export function isNotFoundError(err: unknown): boolean {
  return err instanceof Error && /HTTP\s*404/i.test(err.message)
}

function usesLocalVisionRelay(baseUrl: string): boolean {
  return (
    /^\/api\/relay-vision(?:\/|$)/.test(baseUrl) ||
    /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/api\/relay-vision(?:\/|$)/.test(baseUrl)
  )
}

/**
 * 优先视觉端点；没有配置视觉模型，或本地视觉 relay 未启用时跳过，避免先发一个必然 404 的请求。
 * 文本端点作为回退候选，要求该模型支持 image_url 输入。
 */
export function getReverseVisionCandidates(
  vision: VisionSettings,
  text: Pick<IllustrationSettings, 'textBaseUrl' | 'textApiKey' | 'textModel'>,
): ReverseVisionCandidate[] {
  const candidates: ReverseVisionCandidate[] = []
  const relayConfigured =
    typeof __RELAY_VISION_CONFIGURED__ !== 'undefined' ? __RELAY_VISION_CONFIGURED__ : true
  if (vision.visionModel.trim() && (!usesLocalVisionRelay(vision.visionBaseUrl) || relayConfigured)) {
    candidates.push({ settings: vision, source: 'vision' })
  }
  if (text.textModel.trim()) {
    const mapped: VisionSettings = {
      visionBaseUrl: text.textBaseUrl,
      visionApiKey: text.textApiKey,
      visionModel: text.textModel,
    }
    if (!candidates.some((item) => item.settings.visionBaseUrl === mapped.visionBaseUrl && item.settings.visionModel === mapped.visionModel)) {
      candidates.push({ settings: mapped, source: 'text' })
    }
  }
  return candidates
}

/** 只对 404 换下一个候选；其他错误直接抛出 */
export async function runWithVisionFallback<T>(
  candidates: ReverseVisionCandidate[],
  run: (candidate: ReverseVisionCandidate) => Promise<T>,
  onFallback?: (message: string) => void,
): Promise<T> {
  let lastError: unknown
  for (let index = 0; index < candidates.length; index++) {
    try {
      return await run(candidates[index])
    } catch (err) {
      lastError = err
      const hasNext = index < candidates.length - 1
      if (!isNotFoundError(err) || !hasNext) throw err
      onFallback?.(
        `反推端点返回 404，改用${candidates[index + 1].settings.visionBaseUrl}重试`,
      )
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}
