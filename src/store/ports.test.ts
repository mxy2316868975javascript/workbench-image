import { describe, expect, it, vi } from 'vitest'
import type { GenParams, ImageRecord, LogLevel, Settings, TaskRecord } from '../lib/types'
import type { MainStorePort } from './ports'

const settings: Settings = {
  baseUrl: '/api/relay/v1',
  apiKey: '',
  model: 'gpt-image-1',
  concurrency: 2,
  autoRetry: true,
  defaultParams: { size: '1024x1024', quality: 'high', background: 'auto', output_format: 'png' },
}

const params: GenParams = { ...settings.defaultParams }

function makePort(): MainStorePort {
  const task: TaskRecord = {
    id: 'task-1',
    prompt: 'test',
    params,
    count: 1,
    status: 'running',
    createdAt: 1,
    imageIds: ['image-1'],
  }
  const image: ImageRecord = {
    id: 'image-1',
    taskId: task.id,
    prompt: task.prompt,
    params,
    status: 'done',
    progress: 100,
    phase: '完成',
    retryCount: 0,
    createdAt: 1,
    logs: [],
  }
  return {
    isDemo: () => false,
    getSettings: () => settings,
    getTask: (id) => (id === task.id ? task : undefined),
    getImage: (id) => (id === image.id ? image : undefined),
    log: vi.fn<(level: LogLevel, text: string, imageId?: string) => void>(),
    submitTask: vi.fn(() => ({ ok: true, taskId: task.id })),
    cancelTask: vi.fn(),
    getFullImage: vi.fn(async (id) => (id === image.id ? { ...image, blob: new Blob(['image']) } : undefined)),
  }
}

describe('MainStorePort', () => {
  it('提供业务 Store 所需的最小任务和日志能力', async () => {
    const port = makePort()

    expect(port.isDemo()).toBe(false)
    expect(port.getSettings().model).toBe('gpt-image-1')
    expect(port.getTask('task-1')?.imageIds).toEqual(['image-1'])
    expect(port.getImage('image-1')?.status).toBe('done')
    expect((await port.getFullImage('image-1'))?.blob).toBeInstanceOf(Blob)

    port.log('info', 'hello')
    port.cancelTask('task-1')
    const submitted = port.submitTask('prompt', params, 1)

    expect(port.log).toHaveBeenCalledWith('info', 'hello')
    expect(port.cancelTask).toHaveBeenCalledWith('task-1')
    expect(submitted).toEqual({ ok: true, taskId: 'task-1' })
  })
})
