import { beforeEach, describe, expect, it } from 'vitest'
import {
  base64ToBytes,
  bytesToBase64,
  createBackup,
  deserializeBlob,
  parseBackup,
  restoreBackup,
  serializeBlob,
  validateBackup,
} from './backup'
import {
  getImage,
  getRawIllustrationSettings,
  getRawSettings,
  getTask,
  listIllustrationProjects,
  putCustomTemplate,
  putIllustrationProject,
  putImage,
  putTask,
  restoreAllData,
  saveSettings,
  setKV,
} from './db'
import { createEmptyProject } from './illustration/project'
import {
  DEFAULT_ILLUSTRATION_SETTINGS,
  DEFAULT_PARAMS,
  type ImageRecord,
  type TaskRecord,
} from './types'

const params = { ...DEFAULT_PARAMS }

function task(id: string): TaskRecord {
  return {
    id,
    prompt: 'test prompt',
    params,
    count: 1,
    status: 'completed',
    createdAt: 1,
    finishedAt: 2,
    imageIds: [`img-${id}`],
    model: 'gpt-image-1',
  }
}

function image(id: string, taskId: string, blob: Blob): ImageRecord {
  return {
    id,
    taskId,
    prompt: 'test prompt',
    params,
    status: 'done',
    progress: 100,
    phase: '完成',
    model: 'gpt-image-1',
    blob,
    thumbBlob: blob,
    mime: blob.type,
    width: 1,
    height: 1,
    retryCount: 0,
    createdAt: 1,
    doneAt: 2,
    logs: [],
  }
}

function projectWithShot() {
  const project = createEmptyProject(1)
  project.title = '测试配图'
  project.article = '第一段\n\n第二段'
  project.shots = [
    {
      id: 'shot-1',
      afterParagraph: 1,
      theme: '两个断点',
      coreIdea: '从静态到动态',
      structure: 'Workflow',
      characterAction: '小黑搬规则文件',
      elements: ['传送带', '规则'],
      labels: ['规则', '断点'],
      composition: '小黑在两段传送带之间搬规则文件',
      updatedAt: 1,
    },
  ]
  project.ip = {
    ...project.ip,
    sheetBlob: new Blob(['sheet-bytes'], { type: 'image/png' }),
    sheetMime: 'image/png',
  }
  return project
}

beforeEach(async () => {
  await restoreAllData({
    tasks: [],
    images: [],
    customTemplates: [],
    illustrationProjects: [],
    appSettings: {
      baseUrl: 'http://localhost:5173/v1',
      model: 'gpt-image-1',
      concurrency: 2,
      autoRetry: true,
      defaultParams: params,
    },
    illustrationSettings: {
      textBaseUrl: 'http://localhost:5173/v1',
      textModel: 'gpt-4o-mini',
    },
  })
})

describe('blob 序列化', () => {
  it('base64 往返', () => {
    const bytes = new Uint8Array([0, 1, 2, 255])
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual([0, 1, 2, 255])
  })

  it('Blob 转 data URL 再还原', async () => {
    const blob = new Blob(['hello'], { type: 'text/plain' })
    const serialized = await serializeBlob(blob)
    expect(serialized.dataUrl.startsWith('data:text/plain;base64,')).toBe(true)
    const restored = deserializeBlob(serialized)
    expect(restored.type).toBe('text/plain')
    expect(await restored.text()).toBe('hello')
  })
})

describe('备份校验', () => {
  it('拒绝非本应用、版本不符和缺字段的文件', () => {
    expect(validateBackup(null)).toMatchObject({ ok: false })
    expect(validateBackup({ format: 'other' })).toMatchObject({ ok: false })
    expect(validateBackup({ format: 'image-workbench-backup', schemaVersion: 99 })).toMatchObject({
      ok: false,
    })
    expect(
      validateBackup({
        format: 'image-workbench-backup',
        schemaVersion: 2,
        settings: { app: {}, illustration: {} },
      }),
    ).toMatchObject({ ok: false })
  })

  it('接受 v1 备份并提示跳过旧漫画项目', () => {
    const result = validateBackup({
      format: 'image-workbench-backup',
      schemaVersion: 1,
      exportedAt: 1,
      appVersion: '0.1.0',
      settings: {
        app: {
          baseUrl: 'http://example/v1',
          model: 'gpt-image-1',
          concurrency: 2,
          autoRetry: true,
          defaultParams: params,
        },
        manga: { textBaseUrl: 'http://example/v1', textModel: 'gpt-4o-mini' },
      },
      tasks: [],
      images: [],
      customTemplates: [],
      mangaProjects: [{ id: 'old' }],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.warning).toContain('旧漫画项目已跳过')
    expect(result.counts.illustrationProjects).toBe(0)
    expect(result.backup.settings.illustration.textModel).toBe('gpt-4o-mini')
  })

  it('JSON 解析失败给出可读错误', () => {
    expect(parseBackup('{')).toMatchObject({ ok: false, error: '不是有效的 JSON 文件' })
  })
})

describe('备份导出与恢复', () => {
  it('导出不含 API Key，恢复后保留当前 Key 并还原任务、图片与配图项目', async () => {
    await saveSettings({
      baseUrl: 'http://current.example/v1',
      apiKey: 'current-key',
      model: 'gpt-image-1',
      concurrency: 2,
      autoRetry: true,
      defaultParams: params,
    })
    await setKV('illustration', {
      ...DEFAULT_ILLUSTRATION_SETTINGS,
      textApiKey: 'current-text-key',
    })
    await putTask(task('t1'))
    await putImage(image('img-t1', 't1', new Blob(['image-bytes'], { type: 'image/png' })))
    await putIllustrationProject(projectWithShot())
    await putCustomTemplate({
      id: 'custom-1',
      name: '自定义',
      description: 'test',
      fields: [],
      body: '{{subject}}',
      builtin: false,
      createdAt: 1,
    })

    const exported = await createBackup()
    const text = await exported.blob.text()
    expect(exported.counts).toEqual({
      tasks: 1,
      images: 1,
      customTemplates: 1,
      illustrationProjects: 1,
    })
    expect(text).not.toContain('current-key')
    expect(text).not.toContain('current-text-key')
    expect(text).toContain('shot-1')
    expect(text).toContain('c2hlZXQtYnl0ZXM=')

    const parsed = parseBackup(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    await restoreBackup(parsed.backup)

    const restoredTask = await getTask('t1')
    const restoredImage = await getImage('img-t1')
    expect(restoredTask?.status).toBe('completed')
    expect(await restoredImage?.blob?.text()).toBe('image-bytes')

    const projects = await listIllustrationProjects()
    expect(projects).toHaveLength(1)
    expect(projects[0].title).toBe('测试配图')
    expect(projects[0].shots[0].theme).toBe('两个断点')
    expect(await projects[0].ip.sheetBlob?.text()).toBe('sheet-bytes')

    const appSettings = await getRawSettings()
    expect(appSettings?.baseUrl).toBe('http://current.example/v1')
    expect(appSettings?.apiKey).toBe('current-key')
    const illustrationSettings = await getRawIllustrationSettings()
    expect(illustrationSettings?.textApiKey).toBe('current-text-key')
  })
})
