import { describe, expect, it, vi } from 'vitest'
import type { ImageRecord, Settings, TaskRecord } from '../lib/types'
import { runImageJob } from './image-job-runner'

const settings: Settings = {
  baseUrl: '/api/relay/v1',
  apiKey: '',
  model: 'gpt-image-1',
  concurrency: 2,
  autoRetry: true,
  defaultParams: { size: '1024x1024', quality: 'high', background: 'auto', output_format: 'png' },
}

function makeImage(): ImageRecord {
  return {
    id: 'image-1',
    taskId: 'task-1',
    prompt: 'prompt',
    params: settings.defaultParams,
    status: 'generating',
    progress: 2,
    phase: '连接中',
    retryCount: 0,
    createdAt: 1,
    logs: [],
  }
}

function makeTask(): TaskRecord {
  return {
    id: 'task-1',
    prompt: 'prompt',
    params: settings.defaultParams,
    count: 1,
    status: 'running',
    createdAt: 1,
    imageIds: ['image-1'],
  }
}

function makeInput(overrides: Partial<Parameters<typeof runImageJob>[0]> = {}) {
  let current = makeImage()
  const patchImage = vi.fn((image: ImageRecord) => { current = image })
  const putImage = vi.fn(async () => undefined)
  const refreshTaskStatus = vi.fn()
  const refreshStorage = vi.fn()
  const enqueueRetry = vi.fn()
  const log = vi.fn()
  return {
    image: current,
    task: makeTask(),
    attempt: 1,
    startedAt: 1,
    signal: new AbortController().signal,
    getSettings: () => settings,
    getCurrentImage: () => current,
    patchImage,
    updateProgress: vi.fn(),
    putImage,
    refreshTaskStatus,
    refreshStorage,
    log,
    enqueueRetry,
    makeThumb: vi.fn(async () => new Blob(['thumb'])),
    ...overrides,
  }
}

describe('runImageJob', () => {
  it('成功时写入缩略图并收敛为完成', async () => {
    const input = makeInput({
      generate: vi.fn(async () => ({
        blob: new Blob(['image']),
        mime: 'image/png',
        width: 10,
        height: 20,
        revisedPrompt: 'revised',
      })),
    })

    await runImageJob(input)
    await vi.waitFor(() => expect(input.putImage).toHaveBeenCalled())

    expect(input.patchImage).toHaveBeenCalledWith(expect.objectContaining({
      status: 'done',
      progress: 100,
      blob: undefined,
      thumbBlob: expect.any(Blob),
      width: 10,
      height: 20,
    }))
    expect(input.refreshTaskStatus).toHaveBeenCalledWith('task-1')
    expect(input.refreshStorage).toHaveBeenCalled()
  })

  it('AbortError 时标记取消，不触发自动重试', async () => {
    const input = makeInput({
      generate: vi.fn(async () => { throw new DOMException('aborted', 'AbortError') }),
    })

    await runImageJob(input)

    expect(input.patchImage).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled', phase: '已取消' }))
    expect(input.enqueueRetry).not.toHaveBeenCalled()
    expect(input.refreshTaskStatus).toHaveBeenCalledWith('task-1')
  })

  it('首次普通错误回到 pending 并安排下一次尝试', async () => {
    vi.useFakeTimers()
    const input = makeInput({
      generate: vi.fn(async () => { throw new Error('temporary') }),
    })

    await runImageJob(input)
    expect(input.patchImage).toHaveBeenCalledWith(expect.objectContaining({
      status: 'pending',
      phase: '等待重试',
      retryCount: 1,
    }))
    expect(input.log).toHaveBeenCalledWith('warn', expect.stringContaining('自动重试'), 'image-1')

    try {
      await vi.advanceTimersByTimeAsync(1500)
      expect(input.enqueueRetry).toHaveBeenCalledWith('image-1', 2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('第二次普通错误标记失败', async () => {
    const input = makeInput({
      attempt: 2,
      generate: vi.fn(async () => { throw new Error('permanent') }),
    })

    await runImageJob(input)

    expect(input.patchImage).toHaveBeenCalledWith(expect.objectContaining({
      status: 'failed',
      phase: '失败',
      error: 'permanent',
    }))
    expect(input.refreshTaskStatus).toHaveBeenCalledWith('task-1')
    expect(input.enqueueRetry).not.toHaveBeenCalled()
  })

  it('运行中删除图片时不再写回结果', async () => {
    const input = makeInput({
      getCurrentImage: () => undefined,
      generate: vi.fn(async () => ({
        blob: new Blob(['image']),
        mime: 'image/png',
        width: 10,
        height: 10,
      })),
    })

    await runImageJob(input)
    expect(input.patchImage).not.toHaveBeenCalled()
    expect(input.putImage).not.toHaveBeenCalled()
  })
})
