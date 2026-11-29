import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDB } from '../lib/db/core'
import type { MainStorePort } from './ports'
import type { GenParams, ImageRecord, TaskRecord } from '../lib/types'

vi.mock('./store', () => ({
  mainStorePort: {},
}))

vi.mock('../lib/comic/classic-rewrite', () => ({
  rewriteClassicPageCopy: vi.fn(),
}))

vi.mock('../lib/comic/classic-extract', () => ({
  splitClassicCouplets: vi.fn(),
  buildExtractPages: vi.fn(),
  generateClassicVisuals: vi.fn(),
}))

vi.mock('../lib/comic/classic-script', () => ({
  DEFAULT_CLASSIC_PAGES: 6,
  CLASSIC_MAX_CHARS: 14,
  CLASSIC_MIN_CHARS: 6,
  CLASSIC_MODE_LABELS: {
    mixed: '混合',
    contrast: '古今对照',
    couplet: '诗句拆句',
  },
  CLASSIC_TONE_LABELS: {
    wry: '自嘲',
    gentle: '温柔',
    sharp: '犀利',
  },
  CLASSIC_FIGURE_POOL: [{ name: '司马懿', lowPoint: '装病避祸' }],
  generateClassicScript: vi.fn(),
}))

import { generateClassicScript } from '../lib/comic/classic-script'
import { rewriteClassicPageCopy } from '../lib/comic/classic-rewrite'
import {
  buildExtractPages,
  generateClassicVisuals,
  splitClassicCouplets,
} from '../lib/comic/classic-extract'
import { IllustrationStore } from './illustrationStore'

const PARAMS: GenParams = {
  size: '1536x1024',
  quality: 'high',
  background: 'auto',
  output_format: 'png',
}

function fakePage(index: number) {
  return {
    id: `cp_${index}`,
    top: {
      line: `上格大字${index}`,
      visual: `上格画面${index}`,
      updatedAt: index * 2,
    },
    bottom: {
      line: `下格大字${index}`,
      visual: `下格画面${index}`,
      updatedAt: index * 2 + 1,
    },
  }
}

function fakeMain() {
  const tasks: Record<string, TaskRecord> = {}
  const images: Record<string, ImageRecord> = {}
  const submitted: Array<{ refs?: Blob[] }> = []
  let seq = 0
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
        status: 'completed',
        createdAt: Date.now(),
        imageIds: [imageId],
        refImages: refs,
        origin: meta?.origin,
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
      submitted.push({ refs })
      return { ok: true, taskId }
    },
    cancelTask: () => {},
    getFullImage: async (id) => {
      const image = images[id]
      if (!image) return undefined
      return {
        ...image,
        blob: new Blob(['image'], { type: 'image/png' }),
        thumbBlob: new Blob(['thumb'], { type: 'image/png' }),
      }
    },
  }
  return { main, tasks, images, submitted }
}

async function clearDb() {
  const db = await getDB()
  const tx = db.transaction(['illustrationProjects', 'settings'], 'readwrite')
  await tx.objectStore('illustrationProjects').clear()
  await tx.objectStore('settings').clear()
  await tx.done
}

beforeEach(async () => {
  await clearDb()
  vi.mocked(generateClassicScript).mockResolvedValue({
    title: '别再焦虑了',
    pages: [0, 1, 2, 3, 4, 5].map(fakePage),
    publish: {
      title: '别再焦虑了',
      body: '人有时运，花有花期。',
      tags: ['#人生感悟'],
      coverIndex: 0,
    },
    warnings: [],
  })
  vi.mocked(splitClassicCouplets).mockReturnValue([
    { t1: '人有时运', t2: '花有花期' },
    { t1: '东风未到莫强求', t2: '潜龙勿用且藏锋' },
    { t1: '大鹏一日同风起', t2: '扶摇直上九万里' },
    { t1: '别在低谷期焦虑', t2: '先照顾好自己' },
  ])
  vi.mocked(buildExtractPages).mockImplementation((pairs) =>
    pairs.map((pair, index) => ({
      id: `cp_mock_${index}`,
      top: { line: pair.t1, visual: '', updatedAt: index * 2 },
      bottom: { line: pair.t2, visual: '', updatedAt: index * 2 + 1 },
    })),
  )
  vi.mocked(generateClassicVisuals).mockResolvedValue({
    visuals: Array.from({ length: 4 }, (_, index) => ({
      t1: `画面A${index}`,
      t2: `画面B${index}`,
    })),
  })
  vi.mocked(rewriteClassicPageCopy).mockResolvedValue({
    t1: '韩信大运未到的时候',
    t2: '也只能蹭饭被嫌',
    visualA: '新上格画面',
    visualB: '新下格画面',
    mode: 'contrast',
    source: '史记',
    warnings: [],
  })
})

describe('古风双格 Store', () => {
  it('切到古风模式并保存脚本', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    const project = store.activeProject()!
    store.updateArticle(project.id, '人有时运，花有花期。')
    store.setContentMode('classic')
    expect(store.getState().contentMode).toBe('classic')
    expect(store.getState().contentMode).not.toBe('adhd')
    expect(store.activeProject()?.classic?.template).toBe('classic-v1')

    await store.generateClassicScript(6)
    expect(store.getState().comicError).toBeUndefined()
    expect(store.activeProject()?.classic?.pages).toHaveLength(6)
    expect(store.activeProject()?.classic?.publish?.title).toBe('别再焦虑了')
  })

  it('先提交第 1 页上格，再把它的图片作为其余格子的参考', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.updateArticle(store.activeProject()!.id, '人有时运，花有花期。')
    store.setContentMode('classic')
    await store.generateClassicScript(4)

    await store.generateClassicCells('all')
    expect(store.getState().comicError).toBeUndefined()
    expect(main.submitted).toHaveLength(12)
    expect(main.submitted[0].refs).toBeUndefined()
    expect(main.submitted.slice(1).every((item) => item.refs?.length === 1)).toBe(true)
  })

  it('单格生成：第一格无参考，第二格带第一格参考', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.updateArticle(store.activeProject()!.id, '人有时运，花有花期。')
    store.setContentMode('classic')
    await store.generateClassicScript(4)
    const page = store.activeProject()!.classic!.pages[0]

    const topTask = await store.generateClassicCell(page.id, 'top')
    expect(topTask).toBeTruthy()
    expect(main.submitted[0].refs).toBeUndefined()

    await store.generateClassicCell(page.id, 'bottom')
    expect(main.submitted[1].refs).toHaveLength(1)
    expect(store.activeProject()!.classic!.pages[0].bottom.taskId).toBeTruthy()
  })

  it('保存文案设置：句式、口吻、人物和参考文案', () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.updateClassicConfig({
      copySource: 'imitate',
      copyMode: 'contrast',
      tone: 'sharp',
      figures: ['韩信', '苏秦'],
      referenceCopy: '司马懿大运未到的时候 / 也只能在家装病',
    })
    expect(store.activeProject()!.classic).toMatchObject({
      copySource: 'imitate',
      copyMode: 'contrast',
      tone: 'sharp',
      figures: ['韩信', '苏秦'],
      referenceCopy: '司马懿大运未到的时候 / 也只能在家装病',
    })
  })

  it('单页重写只改目标页，其他页保持原样', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.updateArticle(store.activeProject()!.id, '人有时运，花有花期。')
    store.setContentMode('classic')
    await store.generateClassicScript(6)
    const before = store.activeProject()!.classic!.pages
    const target = before[1]

    await store.rewriteClassicPage(target.id, '换韩信')
    const after = store.activeProject()!.classic!.pages
    expect(after[1].top.line).toBe('韩信大运未到的时候')
    expect(after[1].bottom.line).toBe('也只能蹭饭被嫌')
    expect(after[1].top.visual).toBe('新上格画面')
    expect(after[0].top.line).toBe(before[0].top.line)
    expect(after[2].top.line).toBe(before[2].top.line)
  })

  it('保留原文模式写入固定 captions，只补画面', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.updateArticle(
      store.activeProject()!.id,
      '人有时运，花有花期。东风未到莫强求，潜龙勿用且藏锋。大鹏一日同风起，扶摇直上九万里。别在低谷期焦虑，先照顾好自己。',
    )
    store.setContentMode('classic')
    store.updateClassicConfig({ copySource: 'extract' })
    await store.generateClassicScript(4)

    const pages = store.activeProject()!.classic!.pages
    expect(pages).toHaveLength(4)
    expect(pages[0].top.line).toBe('人有时运')
    expect(pages[0].bottom.line).toBe('花有花期')
    expect(pages[0].top.visual).toBe('画面A0')
    expect(pages[0].top.taskId).toBeUndefined()
  })
})
