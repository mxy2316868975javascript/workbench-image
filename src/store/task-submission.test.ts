import { describe, expect, it } from 'vitest'
import type { GenParams } from '../lib/types'
import { buildTaskSubmission } from './task-submission'

const params: GenParams = {
  size: '1024x1024',
  quality: 'high',
  background: 'auto',
  output_format: 'png',
}

describe('buildTaskSubmission', () => {
  it('按数量创建稳定的任务和图片记录', () => {
    const built = buildTaskSubmission({
      prompt: '  a prompt  ',
      params,
      count: 2.4,
      model: 'gpt-image-1',
      now: 123,
      createId: (() => {
        let index = 0
        return (prefix: string) => `${prefix}${index++}`
      })(),
    })

    expect(built.task).toMatchObject({
      id: 't_0',
      prompt: 'a prompt',
      count: 2,
      status: 'running',
      createdAt: 123,
      model: 'gpt-image-1',
    })
    expect(built.task.imageIds).toHaveLength(2)
    expect(built.images).toHaveLength(2)
    expect(built.images[0]).toMatchObject({
      taskId: 't_0',
      prompt: 'a prompt',
      status: 'pending',
      phase: '排队中',
      model: 'gpt-image-1',
      createdAt: 123,
    })
    expect(built.images.map((image) => image.id)).toEqual(built.task.imageIds)
  })

  it('限制批量数量并保留图生图引用和来源元数据', () => {
    const ref = new Blob(['reference'])
    const built = buildTaskSubmission({
      prompt: 'prompt',
      params,
      count: 99,
      refImages: [ref],
      model: 'model',
      createId: (() => {
        let index = 0
        return (prefix: string) => `${prefix}${index++}`
      })(),
      meta: { origin: 'reverse', reverseItemId: 'item-1' },
    })

    expect(built.task.count).toBe(10)
    expect(built.task.refImages).toEqual([ref])
    expect(built.task.origin).toBe('reverse')
    expect(built.task.reverseItemId).toBe('item-1')
    expect(built.images.every((image) => image.isEdit)).toBe(true)
  })

  it('没有参考图时不写入空引用数组', () => {
    const built = buildTaskSubmission({
      prompt: 'prompt',
      params,
      count: 0,
      refImages: [],
      model: 'model',
      createId: (() => {
        let index = 0
        return (prefix: string) => `${prefix}${index++}`
      })(),
    })

    expect(built.task.count).toBe(1)
    expect(built.task.refImages).toBeUndefined()
    expect(built.images[0].isEdit).toBe(false)
  })
})
