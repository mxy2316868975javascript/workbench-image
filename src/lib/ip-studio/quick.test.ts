import { describe, expect, it } from 'vitest'
import { waitForTaskCompletion } from './quick'
import type { GenParams, TaskRecord } from '../types'

const PARAMS: GenParams = {
  size: '1024x1024',
  quality: 'high',
  background: 'transparent',
  output_format: 'png',
}

function task(status: TaskRecord['status']): TaskRecord {
  return {
    id: 't1',
    prompt: 'prototype',
    params: PARAMS,
    count: 1,
    status,
    createdAt: 1,
    imageIds: ['i1'],
  }
}

describe('waitForTaskCompletion', () => {
  it('任务完成时直接返回', async () => {
    const result = await waitForTaskCompletion(() => task('completed'), 't1')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.task.status).toBe('completed')
  })

  it('partial 也视为可用', async () => {
    const result = await waitForTaskCompletion(() => task('partial'), 't1')
    expect(result.ok).toBe(true)
  })

  it('任务失败时返回可重试错误', async () => {
    const result = await waitForTaskCompletion(() => task('failed'), 't1')
    expect(result).toEqual({ ok: false, error: '生成失败，可重试' })
  })

  it('任务被取消时标记 cancelled', async () => {
    const result = await waitForTaskCompletion(() => task('cancelled'), 't1')
    expect(result).toMatchObject({ ok: false, cancelled: true })
  })

  it('任务缺失时返回错误', async () => {
    const result = await waitForTaskCompletion(() => undefined, 't1')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('找不到生成任务')
  })

  it('超时后停止等待', async () => {
    const result = await waitForTaskCompletion(() => task('running'), 't1', {
      intervalMs: 5,
      timeoutMs: 15,
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('超时')
  })

  it('外部取消标记优先于任务状态', async () => {
    let cancelled = false
    const result = await waitForTaskCompletion(() => task('running'), 't1', {
      intervalMs: 5,
      isCancelled: () => {
        cancelled = true
        return cancelled
      },
    })
    expect(result).toMatchObject({ ok: false, cancelled: true })
  })
})
