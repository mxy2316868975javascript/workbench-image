import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getReverseVisionCandidates,
  isNotFoundError,
  runWithVisionFallback,
} from './reverse-vision'
import type { IllustrationSettings, VisionSettings } from './types'

afterEach(() => vi.unstubAllGlobals())

const VISION: VisionSettings = {
  visionBaseUrl: 'http://vision.test/v1',
  visionApiKey: 'vision-key',
  visionModel: 'vision-model',
}

const TEXT: Pick<IllustrationSettings, 'textBaseUrl' | 'textApiKey' | 'textModel'> = {
  textBaseUrl: 'http://text.test/v1',
  textApiKey: 'text-key',
  textModel: 'text-model',
}

describe('getReverseVisionCandidates', () => {
  it('视觉端点优先，文本端点作为回退', () => {
    const candidates = getReverseVisionCandidates(VISION, TEXT)
    expect(candidates.map((item) => item.source)).toEqual(['vision', 'text'])
    expect(candidates[0].settings.visionModel).toBe('vision-model')
    expect(candidates[1].settings.visionBaseUrl).toBe('http://text.test/v1')
  })

  it('没有视觉模型时只返回文本候选', () => {
    const candidates = getReverseVisionCandidates({ ...VISION, visionModel: '' }, TEXT)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].source).toBe('text')
  })

  it('本地视觉 relay 未配置时跳过视觉候选', () => {
    vi.stubGlobal('__RELAY_VISION_CONFIGURED__', false)
    const candidates = getReverseVisionCandidates(
      { ...VISION, visionBaseUrl: '/api/relay-vision/v1' },
      TEXT,
    )
    expect(candidates).toHaveLength(1)
    expect(candidates[0].source).toBe('text')
  })

  it('视觉端点和文本端点完全相同时去重', () => {
    const candidates = getReverseVisionCandidates(VISION, {
      textBaseUrl: VISION.visionBaseUrl,
      textApiKey: VISION.visionApiKey,
      textModel: VISION.visionModel,
    })
    expect(candidates).toHaveLength(1)
    expect(candidates[0].source).toBe('vision')
  })

  it('两者都没配置时返回空数组', () => {
    expect(getReverseVisionCandidates({ ...VISION, visionModel: '' }, { ...TEXT, textModel: '' })).toEqual([])
  })
})

describe('runWithVisionFallback', () => {
  const candidates = getReverseVisionCandidates(VISION, TEXT)

  it('视觉端点 404 时回退到文本候选', async () => {
    const onFallback = vi.fn()
    const result = await runWithVisionFallback(
      candidates,
      async (candidate) => {
        if (candidate.source === 'vision') throw new Error('HTTP 404：not found')
        return candidate.source
      },
      onFallback,
    )
    expect(result).toBe('text')
    expect(onFallback).toHaveBeenCalledTimes(1)
    expect(onFallback.mock.calls[0][0]).toContain('404')
  })

  it('非 404 错误直接抛出，不换候选', async () => {
    const runs: string[] = []
    await expect(
      runWithVisionFallback(candidates, async (candidate) => {
        runs.push(candidate.source)
        throw new Error('HTTP 400：bad request')
      }),
    ).rejects.toThrow('HTTP 400')
    expect(runs).toEqual(['vision'])
  })

  it('最后一个候选 404 也直接抛出', async () => {
    await expect(
      runWithVisionFallback(candidates, async () => {
        throw new Error('HTTP 404：not found')
      }),
    ).rejects.toThrow('HTTP 404')
  })

  it('isNotFoundError 只识别 404', () => {
    expect(isNotFoundError(new Error('HTTP 404：not found'))).toBe(true)
    expect(isNotFoundError(new Error('HTTP 400：bad request'))).toBe(false)
    expect(isNotFoundError('404')).toBe(false)
  })
})
