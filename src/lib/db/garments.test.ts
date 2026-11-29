import { beforeEach, describe, expect, it } from 'vitest'
import {
  deleteGarmentProject,
  getGarmentProject,
  listGarmentProjects,
  loadGarmentSettings,
  putGarmentProject,
  saveGarmentSettings,
} from './garments'
import { getDB } from './core'
import { createGarmentProject } from '../garment/spec'
import { DEFAULT_GARMENT_SETTINGS } from '../garment/types'

const blob = (text: string) => new Blob([text], { type: 'image/png' })

function projectWithSource(id: string, updatedAt: number) {
  const project = createGarmentProject({ id, now: updatedAt })
  return {
    ...project,
    title: `项目 ${id}`,
    updatedAt,
    sources: [{ id: 's1', blob: blob(id), thumb: blob(id), view: 'front' as const, name: '正面' }],
  }
}

beforeEach(async () => {
  const db = await getDB()
  await db.clear('garmentProjects')
  await db.delete('settings', 'garment-settings')
})

describe('garment repository', () => {
  it('写入后可读取，Blob 保留', async () => {
    const project = projectWithSource('g1', 1000)
    await putGarmentProject(project)
    const restored = await getGarmentProject('g1')
    expect(restored?.title).toBe('项目 g1')
    expect(restored?.sources[0].blob).toBeInstanceOf(Blob)
    expect(restored?.sources[0].view).toBe('front')
  })

  it('列表按更新时间倒序，非法记录被丢弃', async () => {
    await putGarmentProject(projectWithSource('old', 1000))
    await putGarmentProject(projectWithSource('new', 2000))
    const db = await getDB()
    await db.put('garmentProjects', { version: 9, id: 'broken' } as never)
    const list = await listGarmentProjects()
    expect(list.map((project) => project.id)).toEqual(['new', 'old'])
  })

  it('删除后不再返回', async () => {
    await putGarmentProject(projectWithSource('g2', 1000))
    await deleteGarmentProject('g2')
    expect(await getGarmentProject('g2')).toBeUndefined()
    expect(await listGarmentProjects()).toEqual([])
  })
})

describe('garment settings', () => {
  it('没有保存时使用环境默认值', async () => {
    const settings = await loadGarmentSettings()
    expect(settings.baseUrl).toBe(DEFAULT_GARMENT_SETTINGS.baseUrl)
    expect(settings.model).toBe(DEFAULT_GARMENT_SETTINGS.model)
  })

  it('保存后可读回', async () => {
    await saveGarmentSettings({ baseUrl: 'https://example.com/v1', apiKey: 'k', model: 'gemini-4-argon' })
    const settings = await loadGarmentSettings()
    expect(settings).toEqual({ baseUrl: 'https://example.com/v1', apiKey: 'k', model: 'gemini-4-argon' })
  })
})
