import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDB } from '../lib/db/core'
import type { MainStorePort } from './ports'
import type { GenParams, ImageRecord, TaskRecord } from '../lib/types'

const FACT = { format: 'PNG' as const, pixelSize: [1024, 1024] as [number, number], hasAlpha: true, sha256: 'abc123' }

vi.mock('./store', () => ({
  mainStorePort: {},
}))

vi.mock('../lib/ip-studio/image-facts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/ip-studio/image-facts')>()
  return {
    ...actual,
    computeImageFacts: vi.fn(async () => FACT),
  }
})

vi.mock('../lib/ip-studio/photos', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/ip-studio/photos')>()
  return {
    ...actual,
    prepareIpPhoto: vi.fn(async ({ projectId, role }: { projectId: string; role: 'primary_identity' | 'optional_feature_check' }) => ({
      id: `photo-${role}`,
      projectId,
      blob: new Blob(['photo'], { type: 'image/png' }),
      thumb: new Blob(['thumb'], { type: 'image/png' }),
      mime: 'image/png',
      width: 1024,
      height: 1024,
      role,
      usable: 'pending' as const,
      notes: '',
      sourceRef: 'photo.png',
      createdAt: 1,
      updatedAt: 1,
    })),
  }
})

import { IpStudioStore } from './ipStudioStore'

const PARAMS: GenParams = {
  size: '1024x1024',
  quality: 'high',
  background: 'transparent',
  output_format: 'png',
}

function fakeMain(options: { autoComplete?: boolean } = {}) {
  const tasks: Record<string, TaskRecord> = {}
  const images: Record<string, ImageRecord> = {}
  let seq = 0
  const submitted: Array<{ prompt: string; params: GenParams; refs?: Blob[]; meta?: unknown }> = []
  const main: MainStorePort = {
    isDemo: () => false,
    getSettings: () => ({
      baseUrl: 'http://test/v1',
      apiKey: 'key',
      model: 'gpt-image-1',
      concurrency: 2,
      autoRetry: false,
      defaultParams: PARAMS,
    }),
    getTask: (id) => tasks[id],
    getImage: (id) => images[id],
    log: () => {},
    submitTask: (prompt, params, _count, refs, meta) => {
      seq += 1
      const taskId = `t_${seq}`
      const imageId = `i_${seq}`
      tasks[taskId] = {
        id: taskId,
        prompt,
        params,
        count: 1,
        status: options.autoComplete ? 'completed' : 'running',
        createdAt: Date.now(),
        imageIds: [imageId],
        refImages: refs,
        model: 'gpt-image-1',
        origin: meta?.origin,
        ipId: meta?.ipId,
      }
      images[imageId] = {
        id: imageId,
        taskId,
        prompt,
        params,
        status: 'done',
        progress: 100,
        phase: '完成',
        retryCount: 0,
        createdAt: Date.now(),
        logs: [],
      }
      submitted.push({ prompt, params, refs, meta })
      return { ok: true, taskId }
    },
    cancelTask: () => {},
    getFullImage: async (id) => {
      const image = images[id]
      if (!image) return undefined
      return { ...image, blob: new Blob(['generated'], { type: 'image/png' }), thumbBlob: new Blob(['thumb'], { type: 'image/png' }) }
    },
  }
  return {
    main,
    tasks,
    images,
    submitted,
    complete(taskId: string) {
      const task = tasks[taskId]
      if (task) task.status = 'completed'
    },
  }
}

async function clearDb() {
  const db = await getDB()
  const tx = db.transaction(['ipProjects', 'ipPhotos', 'ipAssets', 'settings'], 'readwrite')
  await tx.objectStore('ipProjects').clear()
  await tx.objectStore('ipPhotos').clear()
  await tx.objectStore('ipAssets').clear()
  await tx.objectStore('settings').clear()
  await tx.done
}

async function setupProject(main: ReturnType<typeof fakeMain>) {
  const store = new IpStudioStore(main.main)
  await store.init()
  const id = await store.createProject('小满', 'IP-04')
  expect(id).toBeTruthy()
  const project = store.getActiveProject()!
  await store.saveBrief({
    ...project.brief,
    rights: { ...project.brief.rights, likenessConsent: 'confirmed' },
  })
  await store.addPhotos([new File(['x'], 'photo.png', { type: 'image/png' })])
  const photoId = store.getState().photos[0].id
  await store.updatePhoto(photoId, { usable: 'usable' })
  const updated = store.getActiveProject()!
  await store.saveBrief({
    ...updated.brief,
    status: 'ready',
    rights: { ...updated.brief.rights, likenessConsent: 'confirmed' },
  })
  return store
}

beforeEach(async () => {
  await clearDb()
})

describe('IpStudioStore', () => {
  it('创建项目、选择风格并持久化 d1 草案', async () => {
    const main = fakeMain()
    const store = await setupProject(main)
    const project = store.getActiveProject()!
    expect(project.brief.style.id).toBe('IP-04')
    expect(project.currentDraftId).toBeTruthy()
    expect(project.specs[0].versionLabel).toBe('d1')
    await store.selectStyle('IP-01')
    expect(store.getActiveProject()!.brief.style.id).toBe('IP-01')
    expect(store.getActiveProject()!.specs[0].visualLock.styleId).toBe('IP-01')
  })

  it('授权/照片未就绪时 store 层拒绝提交原型', async () => {
    const main = fakeMain()
    const store = new IpStudioStore(main.main)
    await store.init()
    await store.createProject('小满', 'IP-04')
    const taskId = await store.submitPrototype()
    expect(taskId).toBeNull()
    expect(store.getState().error).toContain('肖像授权')
  })

  it('提交原型使用 1–2 张可用照片作为参考图', async () => {
    const main = fakeMain()
    const store = await setupProject(main)
    const taskId = await store.submitPrototype()
    expect(taskId).toBeTruthy()
    expect(main.submitted).toHaveLength(1)
    expect(main.submitted[0].refs).toHaveLength(1)
    expect(main.submitted[0].meta).toMatchObject({ origin: 'ip' })
  })

  it('采用候选、QA 通过后冻结 v1 并生成组图投影', async () => {
    const main = fakeMain()
    const store = await setupProject(main)
    const taskId = (await store.submitPrototype())!
    main.complete(taskId)
    const candidate = await store.adoptPrototypeCandidate()
    expect(candidate).not.toBeNull()
    expect(candidate!.qaStatus).toBe('pending')
    await store.setCandidateQa(candidate!.id, {
      anchor: 'pass',
      styleRules: 'pass',
      framing: 'pass',
      noText: 'pass',
      facts: 'pass',
      alpha: 'pass',
      notes: '',
    })
    const frozenId = await store.approvePrototype()
    expect(frozenId).toBeTruthy()
    const project = store.getActiveProject()!
    expect(project.activeSpecId).toBe(frozenId)
    expect(project.specs.find((spec) => spec.id === frozenId)?.versionLabel).toBe('v1')
    expect(project.releases[0].assetIds).toHaveLength(1)
    expect(store.getState().groupProfiles[0]?.id).toBe(project.id)
  })

  it('风格不支持或全身未确认时拒绝提交资产', async () => {
    const main = fakeMain()
    const store = await setupProject(main)
    await store.selectStyle('IP-01')
    await store.saveBrief({
      ...store.getActiveProject()!.brief,
      status: 'ready',
      rights: { ...store.getActiveProject()!.brief.rights, likenessConsent: 'confirmed' },
    })
    const taskId = (await store.submitPrototype())!
    main.complete(taskId)
    const candidate = (await store.adoptPrototypeCandidate())!
    await store.setCandidateQa(candidate.id, {
      anchor: 'pass',
      styleRules: 'pass',
      framing: 'pass',
      noText: 'pass',
      facts: 'pass',
      alpha: 'pass',
      notes: '',
    })
    await store.approvePrototype()
    await store.addAssetRequest({
      id: 'full-1',
      assetForm: 'full_body',
      variation: '走路',
      targetBackground: 'transparent',
      mutableField: 'pose',
      lowerGarmentConfirmed: true,
    })
    expect(await store.submitAsset('full-1')).toBeNull()
    expect(store.getState().error).toContain('不支持资产形态')
  })

  it('资产只带 approved_anchor 参考图，透明要求失败时进入 rework', async () => {
    const main = fakeMain()
    const store = await setupProject(main)
    const taskId = (await store.submitPrototype())!
    main.complete(taskId)
    const candidate = (await store.adoptPrototypeCandidate())!
    await store.setCandidateQa(candidate.id, {
      anchor: 'pass',
      styleRules: 'pass',
      framing: 'pass',
      noText: 'pass',
      facts: 'pass',
      alpha: 'pass',
      notes: '',
    })
    await store.approvePrototype()
    await store.addAssetRequest({
      id: 'sticker-1',
      assetForm: 'full_body_sticker',
      variation: '微笑',
      targetBackground: 'transparent',
      mutableField: 'expression',
      lowerGarmentConfirmed: true,
    })
    const assetTask = (await store.submitAsset('sticker-1'))!
    expect(store.getState().error).toBeUndefined()
    expect(main.submitted[main.submitted.length - 1].refs).toHaveLength(1)
    main.complete(assetTask)
    // 模拟端点没有真实透明通道
    const factsModule = await import('../lib/ip-studio/image-facts')
    vi.mocked(factsModule.computeImageFacts).mockResolvedValueOnce({
      format: 'PNG',
      pixelSize: [1024, 1024],
      hasAlpha: false,
      sha256: 'nohash',
    })
    const asset = await store.adoptAssetCandidate('sticker-1')
    expect(store.getState().error).toBeUndefined()
    expect(asset?.qaStatus).toBe('rework')
    expect(asset?.alpha).toEqual({ required: true, actual: false })
    const result = store.validateRelease(undefined, true)
    expect(result?.errors.join('\n')).toContain('transparent pixels')
  })

  it('旧版 IP 自动迁移为 legacy 项目并可用于组图', async () => {
    const db = await getDB()
    await db.put('settings', [
      {
        id: 'old-ip',
        name: '旧角色',
        brief: '旧身份',
        appearance: '旧外观',
        outfit: '旧服装',
        colors: '旧配色',
        personality: '旧性格',
        status: 'ready',
        sheetBlob: new Blob(['sheet'], { type: 'image/png' }),
        createdAt: 1,
        updatedAt: 1,
      },
    ], 'reverse-ip-library')
    const main = fakeMain()
    const store = new IpStudioStore(main.main)
    await store.init()
    const project = store.getState().projects.find((item) => item.id === 'old-ip')
    expect(project?.status).toBe('legacy')
    expect(store.getState().groupProfiles.find((profile) => profile.id === 'old-ip')?.legacy).toBe(true)
  })

  it('删除旧版 IP 后刷新不会重新迁移', async () => {
    const db = await getDB()
    await db.put('settings', [
      {
        id: 'old-ip-delete',
        name: '待删除旧角色',
        brief: '旧身份',
        appearance: '旧外观',
        outfit: '旧服装',
        colors: '旧配色',
        personality: '旧性格',
        status: 'ready',
        sheetBlob: new Blob(['sheet'], { type: 'image/png' }),
        createdAt: 1,
        updatedAt: 1,
      },
    ], 'reverse-ip-library')
    const main = fakeMain()
    const first = new IpStudioStore(main.main)
    await first.init()
    expect(first.getState().projects.some((item) => item.id === 'old-ip-delete')).toBe(true)

    await first.deleteProject('old-ip-delete')
    expect(first.getState().projects.some((item) => item.id === 'old-ip-delete')).toBe(false)

    // 重新打开 IP 工坊：旧库条目已清理，不应该把删掉的 IP 再迁移回来
    const second = new IpStudioStore(main.main)
    await second.init()
    expect(second.getState().projects.some((item) => item.id === 'old-ip-delete')).toBe(false)
  })

  it('导入旧版 IP 库 JSON', async () => {
    const main = fakeMain()
    const store = new IpStudioStore(main.main)
    await store.init()
    const sheet =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const count = await store.importLegacyLibrary(
      JSON.stringify({
        characters: [
          {
            id: 'legacy-json',
            name: 'JSON 角色',
            brief: '旧身份',
            appearance: '旧外观',
            outfit: '旧服装',
            colors: '旧配色',
            personality: '旧性格',
            status: 'ready',
            sheet: { mime: 'image/png', dataUrl: sheet },
          },
        ],
      }),
    )
    expect(count).toBe(1)
    expect(store.getState().projects.find((project) => project.id === 'legacy-json')?.status).toBe('legacy')
  })

  it('快速创建：一次调用完成项目、照片、冻结 v1 与组图投影', async () => {
    const main = fakeMain({ autoComplete: true })
    const store = new IpStudioStore(main.main)
    await store.init()
    const id = await store.quickCreateIp({
      name: '小满',
      styleId: 'IP-04',
      photo: new File(['x'], 'photo.png', { type: 'image/png' }),
      consent: true,
    })
    expect(id).toBeTruthy()
    const project = store.getActiveProject()!
    expect(project.id).toBe(id)
    expect(project.brief.status).toBe('ready')
    expect(project.brief.rights.likenessConsent).toBe('confirmed')
    expect(store.getState().photos[0]?.usable).toBe('usable')
    expect(store.getState().photos[0]?.role).toBe('primary_identity')

    const spec = project.specs.find((item) => item.id === project.activeSpecId)!
    expect(spec.kind).toBe('frozen')
    expect(spec.versionLabel).toBe('v1')
    expect(spec.derivedFrom.changeNote).toContain('快速创建')
    const anchor = store.getAsset(spec.approvedAnchor.assetId!)!
    expect(anchor.qaStatus).toBe('pending')
    expect(anchor.notes).toContain('未质检')
    expect(store.getState().groupProfiles.find((profile) => profile.id === id)).toMatchObject({
      legacy: false,
      verified: false,
    })
    expect(store.getState().quick).toMatchObject({ done: true, running: false })
  })

  it('默认冻结仍拒绝未质检候选，allowUnverified 才放行', async () => {
    const main = fakeMain()
    const store = await setupProject(main)
    const taskId = (await store.submitPrototype())!
    main.complete(taskId)
    const candidate = (await store.adoptPrototypeCandidate())!
    expect(candidate.qaStatus).toBe('pending')
    expect(await store.approvePrototype()).toBeNull()
    expect(store.getState().error).toContain('全部 QA')

    const frozenId = await store.approvePrototype({ allowUnverified: true })
    expect(frozenId).toBeTruthy()
    const project = store.getActiveProject()!
    const anchor = store.getAsset(
      project.specs.find((item) => item.id === frozenId)!.approvedAnchor.assetId!,
    )!
    expect(anchor.qaStatus).toBe('pending')
  })

  it('快速创建在未确认授权时直接报错', async () => {
    const main = fakeMain({ autoComplete: true })
    const store = new IpStudioStore(main.main)
    await store.init()
    const id = await store.quickCreateIp({
      name: '小满',
      photo: new File(['x'], 'photo.png', { type: 'image/png' }),
      consent: false,
    })
    expect(id).toBeNull()
    expect(store.getState().quick.error).toContain('授权')
  })
})
