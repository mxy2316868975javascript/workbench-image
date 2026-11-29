import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearAllData,
  deleteImage,
  deleteTask,
  getImage,
  getImagesByTask,
  getTask,
  listTasks,
  putImage,
  putTask,
  sweepStaleImages,
} from './tasks-images'
import { restoreAllData } from '../db'
import { DEFAULT_PARAMS, type ImageRecord, type TaskRecord } from '../types'

const params = { ...DEFAULT_PARAMS }

function makeTask(id: string, createdAt: number): TaskRecord {
  return {
    id,
    prompt: `prompt-${id}`,
    params,
    count: 1,
    status: 'running',
    createdAt,
    imageIds: [`image-${id}`],
  }
}

function makeImage(id: string, taskId: string, status: ImageRecord['status'] = 'done'): ImageRecord {
  return {
    id,
    taskId,
    prompt: 'prompt',
    params,
    status,
    progress: status === 'done' ? 100 : 20,
    phase: status === 'done' ? '完成' : '生成中',
    retryCount: 0,
    createdAt: 1,
    logs: [],
    blob: new Blob(['image'], { type: 'image/png' }),
  }
}

beforeEach(async () => {
  await restoreAllData({
    tasks: [],
    images: [],
    customTemplates: [],
    illustrationProjects: [],
    appSettings: {
      baseUrl: '/api/relay/v1',
      model: 'gpt-image-1',
      concurrency: 2,
      autoRetry: true,
      defaultParams: params,
    },
    illustrationSettings: {
      textBaseUrl: '/api/relay/v1',
      textModel: 'gpt-4o-mini',
    },
  })
})

describe('tasks-images Repository', () => {
  it('按创建时间倒序分页读取任务，并按任务查询图片', async () => {
    const oldTask = makeTask('old', 1)
    const newTask = makeTask('new', 2)
    await putTask(oldTask)
    await putTask(newTask)
    await putImage(makeImage('image-old', oldTask.id))
    await putImage(makeImage('image-new', newTask.id))

    expect((await listTasks()).map((task) => task.id)).toEqual(['new', 'old'])
    expect((await listTasks(1, 1)).map((task) => task.id)).toEqual(['old'])
    expect((await getImagesByTask(newTask.id)).map((image) => image.id)).toEqual(['image-new'])
    expect((await getTask(oldTask.id))?.prompt).toBe('prompt-old')
    expect((await getImage('image-old'))?.blob).toBeInstanceOf(Blob)
  })

  it('删除任务时级联删除图片，单独删除图片不影响任务', async () => {
    const task = makeTask('cascade', 1)
    await putTask(task)
    await putImage(makeImage('image-cascade', task.id))
    await deleteImage('image-cascade')
    expect(await getTask(task.id)).toBeDefined()
    expect(await getImage('image-cascade')).toBeUndefined()

    await putImage(makeImage('image-cascade', task.id))
    await deleteTask(task.id)
    expect(await getTask(task.id)).toBeUndefined()
    expect(await getImage('image-cascade')).toBeUndefined()
  })

  it('清扫遗留中的图片并可清空任务与图片', async () => {
    const task = makeTask('stale', 1)
    await putTask(task)
    await putImage(makeImage('image-stale', task.id, 'generating'))
    expect(await sweepStaleImages()).toBe(1)
    expect((await getImage('image-stale'))?.status).toBe('failed')
    expect((await getImage('image-stale'))?.error).toContain('应用关闭')

    await clearAllData()
    expect(await getTask(task.id)).toBeUndefined()
    expect(await getImage('image-stale')).toBeUndefined()
  })
})
