/** 链接拆解生成图校验失败的重试分类：把结果映射为 LLM 改写输入和失败文案。 */
import type { LinkPromptFailure } from './policy-retry.ts'
import type { TextVerifyResult } from './text-compare.ts'

export interface ImageRetryDecision {
  kind: 'self-signature' | 'third-party-signature' | 'cover-extra-text' | 'missing-text'
  statusMessage: string
  failure: LinkPromptFailure
  /** 重试一次仍存在时抛出的错误；文字缺失允许保留结果继续校对，因此为空 */
  exhaustedMessage: string | null
}

export function classifyImageRetryFailure(input: {
  cover: boolean
  drawnSignature: string[]
  hits: string[]
  unexpected: string[]
  check: TextVerifyResult | null
}): ImageRetryDecision | null {
  if (input.drawnSignature.length > 0) {
    return {
      kind: 'self-signature',
      statusMessage: '生成图出现自绘署名，AI 正在改写并丰富提示词后重试',
      failure: {
        message: '生成图自行绘制了署名，必须明确禁止绘制署名、水印和账号名',
        signature: input.drawnSignature,
      },
      exhaustedMessage: `生成图自行绘制了署名（${input.drawnSignature.join('、')}），已自动重试 1 次仍存在`,
    }
  }
  if (input.hits.length > 0) {
    return {
      kind: 'third-party-signature',
      statusMessage: '生成图出现第三方署名，AI 正在改写并丰富提示词后重试',
      failure: {
        message: '生成图出现第三方作者署名，必须去除所有账号名、署名和水印',
        signature: input.hits,
      },
      exhaustedMessage: `生成图出现第三方署名（${input.hits.join('、')}），已自动重试 1 次仍失败`,
    }
  }
  if (input.cover && input.unexpected.length > 0) {
    return {
      kind: 'cover-extra-text',
      statusMessage: '封面插画出现多余文字，AI 正在改写并丰富提示词后重试',
      failure: {
        message: '封面插画里出现多余文字、标签或标注，必须改为无文字纯插画',
        extra: input.unexpected,
      },
      exhaustedMessage: `封面插画里出现多余文字（${input.unexpected.slice(0, 4).join('、')}），已自动重试 1 次仍存在`,
    }
  }
  if (input.check && (input.check.missing.length > 0 || input.check.mismatched.length > 0)) {
    return {
      kind: 'missing-text',
      statusMessage: '生成图文字校验未通过，AI 正在改写并丰富提示词后重试',
      failure: {
        message: '生成图文字缺失或写错，需要在保持版式与主体完整的前提下重绘并确保指定文字清晰完整',
        missing: input.check.missing,
        mismatched: input.check.mismatched.map((item) => `${item.actual}≠${item.expected}`),
      },
      exhaustedMessage: null,
    }
  }
  return null
}
