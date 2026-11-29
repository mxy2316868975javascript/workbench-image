import { describe, expect, it } from 'vitest'
import {
  DEFAULT_OPERATION_FILTERS,
  formatEndpoint,
  groupOperations,
  matchesOperation,
  normalizeOperationError,
  previewContent,
  sanitizeOperationRecords,
  truncateText,
  type OperationRecord,
} from './operation-log'

function makeOperation(patch: Partial<OperationRecord> = {}): OperationRecord {
  return {
    id: 'op_1',
    groupId: 'task_1',
    groupTitle: '测试任务',
    workspace: 'image',
    kind: 'image.generate',
    title: '第 1 张',
    status: 'success',
    startedAt: 1000,
    endedAt: 2000,
    durationMs: 1000,
    model: 'gpt-image-1',
    endpoint: 'example.test/v1/images/generations',
    links: { taskId: 'task_1', imageId: 'img_1' },
    events: [
      {
        id: 'ev_1',
        t: 1100,
        level: 'error',
        phase: 'error',
        message: '上游失败',
        data: { httpStatus: 500 },
      },
    ],
    ...patch,
  }
}

describe('operation-log helpers', () => {
  it('截断并压缩空白', () => {
    expect(truncateText('  hello\n world  ', 20)).toBe('hello world')
    expect(truncateText('abcdef', 5)).toBe('abcd…')
  })

  it('只提取多模态消息中的文字，不把图片写进预览', () => {
    expect(previewContent([{ type: 'text', text: '描述这张图' }, { type: 'image_url', image_url: { url: 'data:...' } }])).toBe(
      '描述这张图',
    )
    expect(previewContent('纯文本')).toBe('纯文本')
  })

  it('端点脱敏只保留 host 和 path', () => {
    expect(formatEndpoint('https://user:pass@example.test/v1/?token=1', '/chat/completions')).toBe(
      'example.test/v1/chat/completions',
    )
    expect(formatEndpoint('/api/relay/v1', '/images/generations')).toBe('/api/relay/v1/images/generations')
  })

  it('错误归一化保留 HTTP 状态和 code', () => {
    const error = normalizeOperationError(Object.assign(new Error('HTTP 429：rate limit'), { status: 429 }))
    expect(error).toEqual({ message: 'HTTP 429：rate limit', httpStatus: 429 })
    expect(normalizeOperationError(new Error('boom'))).toEqual({ message: 'boom' })
  })

  it('按工作区、状态、焦点、搜索和级别筛选', () => {
    const operation = makeOperation()
    expect(matchesOperation(operation, DEFAULT_OPERATION_FILTERS)).toBe(true)
    expect(matchesOperation(operation, { ...DEFAULT_OPERATION_FILTERS, workspace: 'manga' })).toBe(false)
    expect(matchesOperation(operation, { ...DEFAULT_OPERATION_FILTERS, focus: { imageId: 'img_1' } })).toBe(true)
    expect(matchesOperation(operation, { ...DEFAULT_OPERATION_FILTERS, focus: { imageId: 'img_2' } })).toBe(false)
    expect(matchesOperation(operation, { ...DEFAULT_OPERATION_FILTERS, search: '测试任务' })).toBe(true)
    expect(matchesOperation(operation, { ...DEFAULT_OPERATION_FILTERS, level: 'warn' })).toBe(true)
    expect(matchesOperation(operation, { ...DEFAULT_OPERATION_FILTERS, status: 'error' })).toBe(false)
  })

  it('按 groupId 聚合，运行中的组排前面', () => {
    const done = makeOperation({ id: 'op_done', groupId: 'task_done', startedAt: 100 })
    const running = makeOperation({
      id: 'op_running',
      groupId: 'task_running',
      status: 'running',
      startedAt: 200,
      progress: { value: 40, phase: '生成中' },
    })
    const groups = groupOperations([done, running])
    expect(groups.map((group) => group.key)).toEqual(['task_running', 'task_done'])
    expect(groups[0].running).toBe(1)
    expect(groups[0].progress).toBe(40)
  })

  it('清洗损坏的持久化数据', () => {
    const valid = makeOperation()
    const records = sanitizeOperationRecords([valid, { id: 'broken' }, null, { ...valid, id: 'op_2', status: 'bad' }])
    expect(records).toHaveLength(1)
    expect(records[0].id).toBe('op_1')
    expect(records[0].events).toHaveLength(1)
  })
})
