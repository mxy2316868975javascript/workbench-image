import { beforeEach, describe, expect, it } from 'vitest'
import { deleteOperationLog } from '../lib/db/operation-log'
import { OperationLogStore } from './operationLog'
import type { OperationStartInput } from '../lib/operation-log'

const INPUT: OperationStartInput = {
  groupId: 'task_1',
  groupTitle: '测试任务',
  workspace: 'image',
  kind: 'image.generate',
  title: '第 1 张',
  model: 'gpt-image-1',
  endpoint: 'example.test/v1/images/generations',
  links: { taskId: 'task_1', imageId: 'img_1' },
}

describe('OperationLogStore', () => {
  beforeEach(async () => {
    await deleteOperationLog()
  })

  it('开始、记录事件并成功结束', async () => {
    const store = new OperationLogStore()
    await store.init({ persist: false })
    const trace = store.start(INPUT)
    trace.progress(30, '生成中')
    trace.event('info', 'stream.open', '流式连接已建立')
    trace.result({ usage: { input_tokens: 1, output_tokens: 2, total_tokens: 3 } })
    trace.finish({ imageCount: 1, width: 1024, height: 1024, bytes: 2048 })

    const state = store.getState()
    const operation = state.operations[trace.id]
    expect(operation.status).toBe('success')
    expect(operation.progress).toEqual({ value: 100, phase: '完成' })
    expect(operation.result?.usage?.total_tokens).toBe(3)
    expect(operation.events.some((event) => event.phase === 'stream.open')).toBe(true)
    expect(state.revision).toBeGreaterThan(0)
  })

  it('失败与取消都是终态，不会重复结束', async () => {
    const store = new OperationLogStore()
    await store.init({ persist: false })
    const failed = store.start(INPUT)
    failed.fail(new Error('HTTP 500：boom'))
    failed.finish()
    expect(store.getState().operations[failed.id].status).toBe('error')
    expect(store.getState().operations[failed.id].error?.httpStatus).toBe(500)

    const cancelled = store.start({ ...INPUT, title: '第 2 张' })
    cancelled.cancel('用户取消')
    expect(store.getState().operations[cancelled.id].status).toBe('cancelled')
  })

  it('每操作事件上限为 60', async () => {
    const store = new OperationLogStore()
    await store.init({ persist: false })
    const trace = store.start(INPUT)
    for (let index = 0; index < 70; index++) {
      trace.event('debug', 'tick', `事件 ${index}`)
    }
    expect(store.getState().operations[trace.id].events).toHaveLength(60)
  })

  it('持久化后重新加载，并把未完成操作标记为 interrupted', async () => {
    const first = new OperationLogStore()
    await first.init({ persist: true })
    const trace = first.start(INPUT)
    trace.event('info', 'request', '发起请求')
    await first.flush()

    const second = new OperationLogStore()
    await second.init({ persist: true })
    const restored = Object.values(second.getState().operations).find((operation) => operation.id === trace.id)
    expect(restored?.status).toBe('interrupted')
    expect(restored?.events.some((event) => event.phase === 'interrupted')).toBe(true)
  })

  it('导出 JSON 含结构化操作', async () => {
    const store = new OperationLogStore()
    await store.init({ persist: false })
    const trace = store.start(INPUT)
    trace.finish({ imageCount: 1 })
    const parsed = JSON.parse(store.exportJson()) as { version: number; operations: Array<{ id: string }> }
    expect(parsed.version).toBe(1)
    expect(parsed.operations[0].id).toBe(trace.id)
  })
})
