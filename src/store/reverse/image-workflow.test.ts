import { describe, expect, it, vi } from 'vitest'
import { runWithVisionFallback } from '../../lib/reverse-vision'
import type { ReverseVisionCandidate } from '../../lib/reverse-vision'
import type { ReversePromptResult } from '../../lib/vision'
import type { GenParams, ReverseProject } from '../../lib/types'
import type { MainStorePort } from '../ports'
import {
  getPendingReverseItemIds,
  runReverseItemVision,
  submitReverseRender,
} from './image-workflow'

const params: GenParams = {
  size: '1024x1024',
  quality: 'high',
  background: 'auto',
  output_format: 'png',
}

const candidates: ReverseVisionCandidate[] = [
  {
    source: 'vision',
    settings: { visionBaseUrl: 'https://vision.test/v1', visionApiKey: 'key', visionModel: 'vision' },
  },
  {
    source: 'text',
    settings: { visionBaseUrl: 'https://text.test/v1', visionApiKey: 'key', visionModel: 'text' },
  },
]

function makeProject(): ReverseProject {
  return {
    version: 1,
    id: 'project-1',
    name: '项目',
    items: [
      {
        id: 'uploaded',
        position: 0,
        sourceBlob: new Blob(['a']),
        sourceThumb: new Blob(['a']),
        prompt: '',
        status: 'uploaded',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'ready',
        position: 1,
        sourceBlob: new Blob(['b']),
        sourceThumb: new Blob(['b']),
        prompt: 'ready',
        status: 'ready',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'reversing',
        position: 2,
        sourceBlob: new Blob(['c']),
        sourceThumb: new Blob(['c']),
        prompt: '',
        status: 'reversing',
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    params,
    createdAt: 1,
    updatedAt: 1,
  }
}

function makePort(): MainStorePort {
  return {
    isDemo: () => false,
    getSettings: () => ({
      baseUrl: '/api/relay/v1',
      apiKey: '',
      model: 'gpt-image-1',
      concurrency: 2,
      autoRetry: true,
      defaultParams: params,
    }),
    getTask: () => ({
      id: 'task-1',
      prompt: 'prompt',
      params,
      count: 1,
      status: 'running',
      createdAt: 1,
      imageIds: ['image-1'],
    }),
    getImage: () => undefined,
    log: vi.fn(),
    submitTask: vi.fn(() => ({ ok: true, taskId: 'task-1' })),
    cancelTask: vi.fn(),
    getFullImage: vi.fn(async () => undefined),
  }
}

describe('reverse image workflow', () => {
  it('只返回未完成且未进行中的图片', () => {
    expect(getPendingReverseItemIds(makeProject())).toEqual(['uploaded'])
  })

  it('把视觉回退结果归一化为成功结果', async () => {
    const result: ReversePromptResult = { prompt: 'A clean prompt' }
    const reverse = vi.fn(async (_image, settings) => {
      if (settings.visionModel === 'vision') throw new Error('HTTP 404: missing')
      return result
    })

    const outcome = await runReverseItemVision(
      { item: makeProject().items[0], candidates, signal: new AbortController().signal, reverse },
      runWithVisionFallback,
    )

    expect(outcome).toEqual({ ok: true, result })
    expect(reverse).toHaveBeenCalledTimes(2)
  })

  it('把取消和普通失败区分开', async () => {
    const cancelled = await runReverseItemVision(
      {
        item: makeProject().items[0],
        candidates,
        signal: new AbortController().signal,
        reverse: async () => {
          throw new DOMException('aborted', 'AbortError')
        },
      },
      runWithVisionFallback,
    )
    expect(cancelled).toEqual({ ok: false, aborted: true, message: '反推已取消' })

    const failed = await runReverseItemVision(
      {
        item: makeProject().items[0],
        candidates,
        signal: new AbortController().signal,
        reverse: async () => {
          throw new Error('bad request')
        },
      },
      runWithVisionFallback,
    )
    expect(failed).toEqual({ ok: false, aborted: false, message: 'bad request' })
  })

  it('通过主 Store 提交重绘并返回图片映射', () => {
    const main = makePort()
    const item = makeProject().items[0]
    item.prompt = 'render this'

    expect(submitReverseRender(makeProject(), item, main)).toEqual({
      ok: true,
      taskId: 'task-1',
      imageIds: ['image-1'],
    })
    expect(main.submitTask).toHaveBeenCalledWith(
      'render this',
      params,
      1,
      [item.sourceBlob],
      { origin: 'reverse', reverseItemId: 'uploaded' },
    )
  })

  it('拒绝空 Prompt，避免创建无效任务', () => {
    const main = makePort()
    const result = submitReverseRender(makeProject(), makeProject().items[0], main)
    expect(result).toEqual({ ok: false, error: 'Prompt 为空，不能重绘' })
    expect(main.submitTask).not.toHaveBeenCalled()
  })
})
