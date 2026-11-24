import { describe, expect, it } from 'vitest'
import type { ImageRecord, TaskRecord } from './types'
import { collectHistoryCoverIds } from './history-preview'

function task(id: string, imageIds: string[]): TaskRecord {
  return {
    id,
    prompt: id,
    params: { size: '1024x1024', quality: 'high', background: 'auto', output_format: 'png' },
    count: imageIds.length,
    status: 'completed',
    createdAt: 1,
    imageIds,
    model: 'gpt-image-1',
  }
}

function image(id: string, status: ImageRecord['status']): ImageRecord {
  return {
    id,
    taskId: id.split('-')[0],
    prompt: id,
    params: { size: '1024x1024', quality: 'high', background: 'auto', output_format: 'png' },
    status,
    progress: status === 'done' ? 100 : 0,
    phase: status,
    model: 'gpt-image-1',
    retryCount: 0,
    createdAt: 1,
    logs: [],
  }
}

describe('collectHistoryCoverIds', () => {
  it('按筛选后的任务顺序收集每个任务的第一张完成封面', () => {
    const tasks = {
      a: task('a', ['a-1']),
      b: task('b', ['b-1']),
    }
    const images = { 'a-1': image('a-1', 'done'), 'b-1': image('b-1', 'done') }
    expect(collectHistoryCoverIds(['b', 'a'], tasks, images)).toEqual(['b-1', 'a-1'])
  })

  it('同一任务多张图只取第一张完成图片', () => {
    const tasks = { a: task('a', ['a-1', 'a-2', 'a-3']) }
    const images = {
      'a-1': image('a-1', 'failed'),
      'a-2': image('a-2', 'done'),
      'a-3': image('a-3', 'done'),
    }
    expect(collectHistoryCoverIds(['a'], tasks, images)).toEqual(['a-2'])
  })

  it('排除没有完成图片的任务和缺失记录', () => {
    const tasks = {
      failed: task('failed', ['failed-1']),
      running: task('running', ['running-1']),
      missing: task('missing', ['missing-1']),
    }
    const images = {
      'failed-1': image('failed-1', 'failed'),
      'running-1': image('running-1', 'generating'),
    }
    expect(collectHistoryCoverIds(['failed', 'running', 'missing'], tasks, images)).toEqual([])
  })

  it('任务不存在时跳过且不抛错', () => {
    expect(collectHistoryCoverIds(['unknown'], {}, {})).toEqual([])
  })
})
