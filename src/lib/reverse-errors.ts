/**
 * 反推错误的可执行提示：把 HTTP 状态码和上游错误正文翻译成用户能照做的中文说明。
 * 与 garment/errors.ts 保持同一思路，但反推多图请求有自己的失败模式（网关超时、模型不收图片）。
 */
import { LlmHttpError } from './llm'

export interface ReverseErrorContext {
  /** 本次请求提交的图片数量，用于解释网关超时 */
  imageCount?: number
  model?: string
  /** 当前用的是视觉端点还是文本端点兜底 */
  source?: 'vision' | 'text'
  /** 设置页的图片输入探针，只有 1 张 64×64 测试图 */
  probe?: boolean
}

const IMAGE_REJECT_RE = /image|vision|multimodal|modality|content[\s_-]*type|图片|图像|视觉/i

function statusOf(err: unknown): number | undefined {
  if (err instanceof LlmHttpError) return err.status
  const match = /HTTP\s*(\d{3})/i.exec(err instanceof Error ? err.message : String(err))
  return match ? Number(match[1]) : undefined
}

function detailOf(err: unknown): string {
  if (err instanceof LlmHttpError) return err.detail
  return err instanceof Error ? err.message : String(err)
}

function fallbackSuffix(context: ReverseErrorContext): string {
  if (!context.model) return ''
  return context.source === 'text'
    ? `当前反推走文本端点兜底（${context.model}），它不一定支持图片输入；可在「反推设置」里点「测试图片输入」确认。`
    : `当前反推模型：${context.model}。可在「反推设置」里点「测试图片输入」确认图片能力。`
}

/** 把反推过程中的异常转成多行中文提示；保留上游原始 detail 中的有效信息 */
export function reverseErrorMessage(err: unknown, context: ReverseErrorContext = {}): string {
  const detail = detailOf(err).trim()
  const status = statusOf(err)
  const imageCount = context.imageCount ?? 0

  if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
    return context.probe ? '测试超时（30 秒），端点没有返回图片结果' : '反推已取消'
  }

  if (status === 502 || status === 503 || status === 504) {
    if (context.probe) {
      return [
        `上游网关超时（HTTP ${status}），连 1 张 64×64 测试图都没有返回。`,
        '当前端点或模型暂时不可用：换一个视觉模型，或稍后重试。',
      ].join('\n')
    }
    const countText = imageCount > 0 ? `这次一起提交了 ${imageCount} 张图。` : ''
    return [
      `上游网关超时或不可用（HTTP ${status}），返回的是 HTML 错误页，不是模型输出。`,
      `${countText}可以按顺序试：`,
      '1. 减少图片到 6 张以内，再点「一起反推」；',
      '2. 在「反推设置」里点「测试图片输入」，确认当前模型收不收图片；',
      '3. 换一个支持图片输入的视觉模型，或稍后重试。',
      fallbackSuffix(context),
    ]
      .filter(Boolean)
      .join('\n')
  }

  if (status === 413) {
    return [
      '请求体过大（HTTP 413）：图片已经压到 1024px 仍然超限。',
      '请减少图片数量后再试。',
    ].join('\n')
  }

  if ((status === 400 || status === 422) && IMAGE_REJECT_RE.test(detail)) {
    return [
      `上游拒绝了图片输入（HTTP ${status}）：${detail}`,
      '当前模型可能不支持 image_url。请在「反推设置」里点「测试图片输入」；失败就换一个多模态模型。',
    ].join('\n')
  }

  if (status === 401 || status === 403) {
    return [`密钥无效或没有权限（HTTP ${status}）：${detail}`, '请检查当前端点的 API Key。'].join('\n')
  }

  if (status === 404) {
    return [
      `端点或模型不存在（HTTP ${status}）：${detail}`,
      '请确认地址以 /v1 结尾、模型名与服务商一致。',
    ].join('\n')
  }

  if (status === 429) {
    return [`请求过于频繁或额度不足（HTTP ${status}）：${detail}`, '稍后重试，或更换 Key。'].join('\n')
  }

  if (/模型没有返回内容/.test(detail)) {
    return [
      '模型没有返回内容。',
      '常见原因：当前模型不支持图片输入、一次提交的图片过多，或输出被截断。',
      '建议先在「反推设置」里点「测试图片输入」，或减少图片数量后重试。',
    ].join('\n')
  }

  if (/超时/.test(detail)) {
    return [detail, '请减少图片数量，或换一个更快的视觉模型。'].join('\n')
  }

  return detail || '反推失败，请稍后重试'
}
