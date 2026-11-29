import { describe, expect, it } from 'vitest'
import {
  deleteReverseProject,
  loadReverseProject,
  saveReverseProject,
} from './reverse'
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

})
