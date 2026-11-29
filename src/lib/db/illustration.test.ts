import { beforeEach, describe, expect, it } from 'vitest'
import { getDB } from './core'
import { deleteKV, getKV, setKV } from './kv'
import {
  deleteIllustrationProject,
  getIllustrationProject,
  listIllustrationProjects,
  loadIllustrationSettings,
  putIllustrationProject,
  saveIllustrationSettings,
} from './illustration'
import { createEmptyProject } from '../illustration/project'
import { DEFAULT_ILLUSTRATION_SETTINGS } from '../types'

beforeEach(async () => {
  await deleteKV('illustration')
  await deleteKV('manga')
  const db = await getDB()
  await db.clear('illustrationProjects')
})

describe('正文配图 Repository', () => {
  it('读写设置，并从旧 manga 键迁移文本端点', async () => {
    await setKV('manga', {
      textBaseUrl: 'https://legacy.example.com/v1',
      textApiKey: 'legacy-key',
      textModel: 'legacy-model',
    })
    const settings = await loadIllustrationSettings()
    expect(settings).toEqual({
      textBaseUrl: 'https://legacy.example.com/v1',
      textApiKey: 'legacy-key',
      textModel: 'legacy-model',
    })
    expect(await getKV('illustration')).toEqual(settings)
    expect(await getKV('manga')).toBeUndefined()
  })

  it('没有设置时回退默认值', async () => {
    expect(await loadIllustrationSettings()).toEqual(DEFAULT_ILLUSTRATION_SETTINGS)
  })

  it('保存设置后能读回', async () => {
    await saveIllustrationSettings({
      textBaseUrl: 'https://text.example.com/v1',
      textApiKey: 'key',
      textModel: 'model',
    })
    expect((await loadIllustrationSettings()).textModel).toBe('model')
  })

  it('项目读写、排序、删除', async () => {
    const first = createEmptyProject(1)
    first.title = '第一张'
    first.updatedAt = 1
    const second = createEmptyProject(2)
    second.title = '第二张'
    second.updatedAt = 2
    await putIllustrationProject(first)
    await putIllustrationProject(second)

    expect((await getIllustrationProject(first.id))?.title).toBe('第一张')
    expect((await listIllustrationProjects()).map((project) => project.title)).toEqual([
      '第二张',
      '第一张',
    ])

    await deleteIllustrationProject(first.id)
    expect(await getIllustrationProject(first.id)).toBeUndefined()
  })

  it('恢复时丢弃非法结构名和空 shot，不整条丢项目', async () => {
    const project = createEmptyProject(1)
    project.shots = [
      {
        id: 'ok',
        afterParagraph: 1,
        theme: '合法',
        coreIdea: '核心',
        structure: '概念隐喻',
        characterAction: '小黑搬砖',
        elements: ['砖'],
        labels: ['砖'],
        updatedAt: 1,
      },
    ]
    const db = await getDB()
    await db.put('illustrationProjects', {
      ...project,
      shots: [
        ...project.shots,
        { id: 'bad', theme: '坏', coreIdea: '坏', structure: '金字塔', characterAction: 'x', updatedAt: 1 },
        { id: 'empty', theme: '', coreIdea: '', structure: 'Workflow', characterAction: '', updatedAt: 1 },
      ],
    } as never)

    const loaded = await listIllustrationProjects()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].shots.map((shot) => shot.id)).toEqual(['ok'])
  })
})
