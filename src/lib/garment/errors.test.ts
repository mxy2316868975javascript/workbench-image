import { describe, expect, it } from 'vitest'
import { LlmHttpError } from '../llm'
import { garmentErrorMessage } from './errors'

describe('garmentErrorMessage', () => {
  it('额度或权限导致的 503 给出可执行提示', () => {
    const message = garmentErrorMessage(new LlmHttpError(503, 'Service temporarily unavailable'))
    expect(message).toContain('Service temporarily unavailable')
    expect(message).toContain('额度')
  })

  it('模型不在当前 key 的权限组时直接说明', () => {
    const message = garmentErrorMessage(
      new LlmHttpError(404, 'Model "gemini-4-argon" is not available for this group'),
    )
    expect(message).toContain('没有该模型的权限')
  })

  it('401 提示检查密钥', () => {
    expect(garmentErrorMessage(new LlmHttpError(401, 'Unauthorized'))).toContain('密钥无效')
  })

  it('普通错误保持原文', () => {
    expect(garmentErrorMessage(new Error('网络断开'))).toBe('网络断开')
  })
})
