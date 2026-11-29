import { beforeEach, describe, expect, it } from 'vitest'
import { deleteCustomTemplate, listCustomTemplates, putCustomTemplate } from './templates'
import { deleteComposerDraft, getComposerDraft, putComposerDraft } from './drafts'
import { deleteKV, getKV, setKV } from './kv'
import { restoreAllData } from '../db'
import { DEFAULT_PARAMS, type ComposerDraft } from '../types'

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
      defaultParams: { ...DEFAULT_PARAMS },
    },
    illustrationSettings: {
      textBaseUrl: '/api/relay/v1',
      textModel: 'gpt-4o-mini',
    },
  })
  await deleteComposerDraft()
})

describe('templates/drafts/kv Repository', () => {
  it('模板按创建时间倒序读取并支持删除', async () => {
    await putCustomTemplate({
      id: 'template-old',
      name: '旧模板',
      description: '',
      fields: [],
      body: 'old',
      builtin: false,
      createdAt: 1,
    })
    await putCustomTemplate({
      id: 'template-new',
      name: '新模板',
      description: '',
      fields: [],
      body: 'new',
      builtin: false,
      createdAt: 2,
    })

    expect((await listCustomTemplates()).map((template) => template.id)).toEqual(['template-new', 'template-old'])
    await deleteCustomTemplate('template-old')
    expect((await listCustomTemplates()).map((template) => template.id)).toEqual(['template-new'])
  })

  it('通用 KV 支持结构化数据往返和删除', async () => {
    await setKV('catalog-test', { entries: [1, 2], nested: { ok: true } })
    expect(await getKV<{ entries: number[]; nested: { ok: boolean } }>('catalog-test')).toEqual({
      entries: [1, 2],
      nested: { ok: true },
    })
    await deleteKV('catalog-test')
    expect(await getKV('catalog-test')).toBeUndefined()
  })

  it('composer draft 使用固定 key 保存、读取和删除', async () => {
    const draft: ComposerDraft = {
      version: 1,
      prompt: 'draft prompt',
      params: { ...DEFAULT_PARAMS },
      count: 2,
      refImages: [new Blob(['ref'], { type: 'image/png' })],
      updatedAt: 10,
    }
    await putComposerDraft(draft)
    expect((await getComposerDraft())?.prompt).toBe('draft prompt')
    expect((await getComposerDraft())?.refImages[0]).toBeInstanceOf(Blob)
    await deleteComposerDraft()
    expect(await getComposerDraft()).toBeUndefined()
  })
})
