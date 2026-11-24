import { describe, expect, it } from 'vitest'
import {
  deleteImageReverseDraft,
  deleteReverseProject,
  loadImageReverseDraft,
  loadReverseProject,
  loadVisionSettings,
  saveImageReverseDraft,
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
      sharedPrompt: 'shared style',
      articleStyle: '克制叙事',
      sourceText: '原文转录',
      groupPlan: {
        keywords: '新主题',
        title: '新标题',
        article: '新文章',
        sections: [{
          id: 'rs-test',
          title: '一',
          text: '第一段',
          imageHint: '第一段的画面',
          imageText: '家渐好，必有话暖',
          imagePrompt: 'A single-panel illustration of the first section',
        }],
        groupPrompt: 'new group prompt',
        createdAt: 2,
        updatedAt: 2,
      },
      createdAt: 1,
      updatedAt: 1,
    })
    const project = await loadReverseProject()
    expect(project?.items).toHaveLength(1)
    expect(project?.items[0].prompt).toBe('a test prompt')
    expect(project?.sharedPrompt).toBe('shared style')
    expect(project?.groupPlan?.sections[0].text).toBe('第一段')
    await deleteReverseProject()
    expect(await loadReverseProject()).toBeUndefined()
  })

  it('独立图片反推草稿可保存、读取和删除', async () => {
    const source = new Blob(['single'], { type: 'image/png' })
    await saveImageReverseDraft({
      version: 1,
      items: [{
        id: 'ir-test',
        sourceBlob: source,
        sourceThumb: source,
        prompt: 'a single image prompt',
        status: 'ready',
        createdAt: 1,
        updatedAt: 1,
      }],
      updatedAt: 1,
    })
    const draft = await loadImageReverseDraft()
    expect(draft?.items).toHaveLength(1)
    expect(draft?.items[0].prompt).toBe('a single image prompt')
    expect(draft?.items[0].sourceBlob).toBeInstanceOf(Blob)
    await deleteImageReverseDraft()
    expect(await loadImageReverseDraft()).toBeUndefined()
  })
})
