import { describe, expect, it } from 'vitest'
import {
  deleteReverseProject,
  loadReverseProject,
  loadVisionSettings,
  saveReverseProject,
  saveVisionSettings,
} from './db'
import { DEFAULT_PARAMS } from './types'

describe('反推项目存储', () => {
  it('视觉设置可保存并按默认值合并', async () => {
    await saveVisionSettings({
      visionBaseUrl: 'http://127.0.0.1:9999/v1',
      visionApiKey: 'sk-test',
      visionModel: 'mock-vision',
    })
    const settings = await loadVisionSettings()
    expect(settings.visionBaseUrl).toBe('http://127.0.0.1:9999/v1')
    expect(settings.visionModel).toBe('mock-vision')
    expect(settings.visionApiKey).toBe('sk-test')
  })

  it('单项目可保存、读取和删除', async () => {
    const source = new Blob(['image'], { type: 'image/png' })
    await saveReverseProject({
      version: 1,
      id: 'rp-test',
      name: '测试项目',
      items: [{
        id: 'ri-test',
        position: 0,
        sourceBlob: source,
        sourceThumb: source,
        prompt: 'a test prompt',
        status: 'ready',
        createdAt: 1,
        updatedAt: 1,
      }],
      params: { ...DEFAULT_PARAMS },
      createdAt: 1,
      updatedAt: 1,
    })
    const project = await loadReverseProject()
    expect(project?.items).toHaveLength(1)
    expect(project?.items[0].prompt).toBe('a test prompt')
    await deleteReverseProject()
    expect(await loadReverseProject()).toBeUndefined()
  })
})
