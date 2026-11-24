import { describe, expect, it } from 'vitest'
import {
  deleteReverseProject,
  loadReverseProject,
  saveReverseProject,
} from './reverse'
import {
  deleteMangaProject,
  listMangaProjects,
  loadMangaSettings,
  putMangaProject,
  saveMangaSettings,
  sweepStaleManga,
} from './manga'
import { DEFAULT_PARAMS } from '../types'

describe('领域数据库 Repository facade', () => {
  it('反推 Repository 保持项目读写契约', async () => {
    await saveReverseProject({
      version: 1,
      id: 'rp-repository-test',
      name: 'Repository 测试',
      items: [],
      params: { ...DEFAULT_PARAMS },
      createdAt: 1,
      updatedAt: 1,
    })

    expect((await loadReverseProject())?.id).toBe('rp-repository-test')
    await deleteReverseProject()
    expect(await loadReverseProject()).toBeUndefined()
  })

  it('漫画 Repository 保持设置合并、项目排序和 stale sweep 契约', async () => {
    await saveMangaSettings({
      textBaseUrl: 'https://example.test/v1',
      textApiKey: 'test-key',
      textModel: 'test-model',
    })
    expect((await loadMangaSettings()).textModel).toBe('test-model')

    await putMangaProject({
      id: 'mp-old',
      title: '旧项目',
      idea: '',
      styleId: 'shonen',
      colorMode: 'color',
      bubbleDialogue: true,
      size: '1536x1024',
      characters: [],
      scenes: [{ id: 'scene-stale', description: '', shotType: 'medium', characterIds: [], status: 'queued' }],
      createdAt: 1,
      updatedAt: 1,
    })
    await putMangaProject({
      id: 'mp-new',
      title: '新项目',
      idea: '',
      styleId: 'shonen',
      colorMode: 'color',
      bubbleDialogue: true,
      size: '1536x1024',
      characters: [{ id: 'char-stale', name: '角色', description: '', status: 'generating' }],
      scenes: [],
      createdAt: 2,
      updatedAt: 2,
    })

    expect((await listMangaProjects()).map((project) => project.id)).toEqual(['mp-new', 'mp-old'])
    expect(await sweepStaleManga()).toBe(2)
    const projects = await listMangaProjects()
    expect(projects[0].characters[0].status).toBe('failed')
    expect(projects[1].scenes[0].status).toBe('failed')

    await deleteMangaProject('mp-new')
    await deleteMangaProject('mp-old')
  })
})
