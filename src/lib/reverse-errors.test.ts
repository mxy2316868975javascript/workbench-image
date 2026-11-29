import { describe, expect, it } from 'vitest'
import { LlmHttpError } from './llm'
import { reverseErrorMessage } from './reverse-errors'

describe('reverseErrorMessage', () => {
  it('504 说明是网关超时，并给出减图 / 测图片输入 / 换视觉模型的建议', () => {
    const message = reverseErrorMessage(new LlmHttpError(504, '上游网关返回 HTML 错误页（504 Gateway time-out），不是模型输出'), {
      imageCount: 10,
      model: 'deepseek-v4.1-flash',
      source: 'text',
    })
    expect(message).toContain('HTTP 504')
    expect(message).toContain('10 张图')
    expect(message).toContain('6 张以内')
    expect(message).toContain('测试图片输入')
    expect(message).toContain('文本端点兜底')
    expect(message).not.toContain('<!DOCTYPE')
  })

  it('图片探针失败时不再提「减少图片」', () => {
    const message = reverseErrorMessage(new LlmHttpError(504, 'gateway timeout'), { probe: true, imageCount: 1 })
    expect(message).toContain('64×64')
    expect(message).not.toContain('6 张以内')
  })

  it('400 且提到图片/多模态时提示模型不支持 image_url', () => {
    const message = reverseErrorMessage(
      new LlmHttpError(400, 'Invalid content type: image_url is not supported by this model'),
      { imageCount: 3, model: 'text-only' },
    )
    expect(message).toContain('拒绝了图片输入')
    expect(message).toContain('多模态')
  })

  it('401 提示检查 Key', () => {
    expect(reverseErrorMessage(new LlmHttpError(401, 'Unauthorized'))).toContain('API Key')
  })

  it('空内容是模型没读到图或输出被截断，给排查方向', () => {
    const message = reverseErrorMessage(new Error('模型没有返回内容'))
    expect(message).toContain('不支持图片输入')
    expect(message).toContain('减少图片数量')
  })

  it('取消和超时分开表述', () => {
    const aborted = new Error('aborted')
    aborted.name = 'AbortError'
    expect(reverseErrorMessage(aborted)).toBe('反推已取消')
    expect(reverseErrorMessage(new Error('整组反推超时（5 分钟），模型没有返回结果'))).toContain('减少图片数量')
  })

  it('普通错误原样返回', () => {
    expect(reverseErrorMessage(new Error('这组图片压缩后仍然过大，请减少图片数量'))).toBe(
      '这组图片压缩后仍然过大，请减少图片数量',
    )
  })
})
