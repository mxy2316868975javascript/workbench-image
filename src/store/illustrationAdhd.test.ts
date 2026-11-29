import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDB } from '../lib/db/core'
import type { MainStorePort } from './ports'
import type { GenParams, ImageRecord, TaskRecord } from '../lib/types'

vi.mock('./store', () => ({
  mainStorePort: {},
}))

vi.mock('../lib/illustration/adhd-script', () => ({
  DEFAULT_ADHD_CARDS: 5,
  MAX_ADHD_CARDS: 10,
  MIN_ADHD_CARDS: 3,
  generateAdhdDeck: vi.fn(),
}))

import { generateAdhdDeck } from '../lib/illustration/adhd-script'
import { IllustrationStore } from './illustrationStore'

const PARAMS: GenParams = {
  size: '1536x1024',
  quality: 'high',
  background: 'auto',
  output_format: 'png',
}

function fakeMain() {
  const tasks: Record<string, TaskRecord> = {}
  const images: Record<string, ImageRecord> = {}
  const submitted: Array<{ prompt: string; refs?: Blob[]; meta?: Record<string, unknown> }> = []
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
      submitted.push({ prompt, refs, meta: meta as Record<string, unknown> | undefined })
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
  vi.mocked(generateAdhdDeck).mockResolvedValue({
    template: 'adhd-v1',
    title: '把项目跑起来',
    nextAction: '打开终端',
    scriptGeneratedAt: 10,
    cards: [
      {
        id: 'a1',
        action: '装依赖',
        timeEstimate: '约 5 分钟',
        bullets: ['打开终端', '运行 npm ci'],
        done: '依赖装好',
        updatedAt: 1,
      },
      {
        id: 'a2',
        action: '跑测试',
        timeEstimate: '约 10 分钟',
        bullets: ['运行 npm test'],
        done: '测试全绿',
        updatedAt: 2,
      },
    ],
  })
})

describe('ADHD 卡片 Store', () => {
  it('切到 ADHD 时懒创建空容器，并互斥古风双格', () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.setContentMode('classic')
    expect(store.getState().contentMode).toBe('classic')

    store.setContentMode('adhd')
    expect(store.getState().contentMode).toBe('adhd')
    expect(store.activeProject()?.adhd).toMatchObject({ template: 'adhd-v1', cards: [] })
  })

  it('生成脚本写入 adhd，不覆盖古风双格数据', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    const project = store.activeProject()!
    store.setContentMode('classic')
    store.updateArticle(project.id, '把项目跑起来')

    await store.generateAdhdScript(5)
    const next = store.activeProject()!
    expect(next.adhd?.cards).toHaveLength(2)
    expect(next.adhd?.nextAction).toBe('打开终端')
    expect(next.classic).toMatchObject({ template: 'classic-v1', pages: [] })
    expect(store.getState().contentMode).toBe('adhd')
  })

  it('单卡编辑只改目标卡并更新时间戳', () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.setContentMode('adhd')
    store.addAdhdCard()
    store.addAdhdCard()
    const cards = store.activeProject()!.adhd!.cards
    expect(cards).toHaveLength(2)

    store.updateAdhdCard(cards[0].id, { action: '打开编辑器', timeEstimate: '约 2 分钟' })
    const updated = store.activeProject()!.adhd!.cards
    expect(updated[0].action).toBe('打开编辑器')
    expect(updated[1].action).toBe('')
    expect(updated[0].updatedAt).toBeGreaterThan(0)
  })

  it('删除卡片后保留其余顺序', () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.setContentMode('adhd')
    store.addAdhdCard()
    store.addAdhdCard()
    const [first, second] = store.activeProject()!.adhd!.cards
    store.removeAdhdCard(first.id)
    expect(store.activeProject()!.adhd!.cards.map((card) => card.id)).toEqual([second.id])
  })

  it('生成插画提交 count=1 任务并写回 taskId', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.setContentMode('adhd')
    store.addAdhdCard()
    const card = store.activeProject()!.adhd!.cards[0]
    store.updateAdhdCard(card.id, {
      action: '装依赖',
      visual: '一个人对着终端',
    })

    const taskId = await store.generateAdhdCardImage(card.id)
    expect(taskId).toBe('t_1')
    expect(main.submitted).toHaveLength(1)
    expect(main.submitted[0].prompt).toContain('action card')
    expect(main.submitted[0].prompt).toContain('一个人对着终端')
    expect(main.submitted[0].meta).toMatchObject({
      origin: 'illustration',
      illustrationShotId: card.id,
    })
    expect(store.activeProject()!.adhd!.cards[0].taskId).toBe('t_1')
  })

  it('没有画面描述时拒绝生成插画', async () => {
    const main = fakeMain()
    const store = new IllustrationStore(main.main)
    store.createProject()
    store.setContentMode('adhd')
    store.addAdhdCard()
    const card = store.activeProject()!.adhd!.cards[0]

    expect(await store.generateAdhdCardImage(card.id)).toBeNull()
    expect(main.submitted).toHaveLength(0)
    expect(store.getState().comicError).toContain('画面描述')
  })
})
