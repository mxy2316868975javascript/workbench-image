import { describe, expect, it, vi } from 'vitest'
import {
  runXhsPostFlow,
  suggestKeywords,
  type XhsPostPorts,
  type XhsPostProgress,
} from './flow'
import type { XhsNote } from '../xhs'

const NOTE: XhsNote = {
  id: 'note-1',
  title: '搬家后的客厅',
  author: '作者',
  desc: '第一行正文\n第二行正文',
  url: 'https://www.xiaohongshu.com/explore/abc',
  images: [{ url: 'https://img/1' }, { url: 'https://img/2' }],
}

function makeFile(): File {
  return new File(['image'], 'xhs-1.png', { type: 'image/png' })
}

function makePorts(overrides: Partial<XhsPostPorts> = {}) {
  const calls: string[] = []
  const ports: XhsPostPorts = {
    parse: vi.fn(async () => {
      calls.push('parse')
      return { note: NOTE }
    }),
    download: vi.fn(async (_note, _signal, onProgress) => {
      calls.push('download')
      onProgress(1, 2)
      onProgress(2, 2)
      return { files: [makeFile()], failures: [] }
    }),
    resetProject: vi.fn(() => {
      calls.push('reset')
    }),
    importNote: vi.fn(async () => {
      calls.push('import')
      return { ok: true }
    }),
    reverseStyle: vi.fn(async () => {
      calls.push('style')
      return { ok: true }
    }),
    generateArticle: vi.fn(async () => {
      calls.push('article')
      return { ok: true }
    }),
    handoff: vi.fn(async () => {
      calls.push('handoff')
      return { ok: true, projectId: 'ilp-1' }
    }),
    generatePlan: vi.fn(async () => {
      calls.push('plan')
      return { ok: true }
    }),
    ...overrides,
  }
  return { ports, calls }
}

describe('suggestKeywords', () => {
  it('用户输入优先，其次笔记标题、正文首行，最后固定词', () => {
    expect(suggestKeywords(NOTE, '自定义主题')).toBe('自定义主题')
    expect(suggestKeywords(NOTE)).toBe('搬家后的客厅')
    expect(suggestKeywords({ ...NOTE, title: '' })).toBe('第一行正文')
    expect(suggestKeywords({ ...NOTE, title: '', desc: '' })).toBe('小红书图文')
  })
})

describe('runXhsPostFlow', () => {
  it('按顺序跑完整条链路，并用笔记标题作为主题词兜底', async () => {
    const { ports, calls } = makePorts()
    const progress: XhsPostProgress[] = []
    const outcome = await runXhsPostFlow(
      { link: NOTE.url },
      ports,
      (item) => progress.push(item),
      new AbortController().signal,
    )

    expect(calls).toEqual(['reset', 'parse', 'download', 'import', 'style', 'article', 'handoff', 'plan'])
    expect(outcome.status).toBe('done')
    expect(outcome.keywords).toBe('搬家后的客厅')
    expect(outcome.illustrationProjectId).toBe('ilp-1')
    expect(progress.some((item) => item.phase === 'download' && item.detail === '2/2')).toBe(true)
    expect(progress.filter((item) => item.phase === 'download').at(-1)?.status).toBe('done')
    expect(progress.at(-1)).toMatchObject({ phase: 'plan', status: 'done' })
  })

  it('某一步失败后立即停止，不再调用后续动作', async () => {
    const { ports, calls } = makePorts({
      reverseStyle: vi.fn(async () => {
        calls.push('style')
        return { ok: false, error: '风格反推失败' }
      }),
    })
    const progress: XhsPostProgress[] = []
    const outcome = await runXhsPostFlow(
      { link: NOTE.url },
      ports,
      (item) => progress.push(item),
      new AbortController().signal,
    )

    expect(calls).toEqual(['reset', 'parse', 'download', 'import', 'style'])
    expect(outcome.status).toBe('failed')
    expect(outcome.phase).toBe('style')
    expect(outcome.error).toBe('风格反推失败')
    expect(progress.filter((item) => item.phase === 'style').at(-1)?.status).toBe('error')
    expect(progress.some((item) => item.phase === 'handoff')).toBe(false)
  })

  it('从失败阶段续跑时复用笔记和文件，不重置项目', async () => {
    const { ports, calls } = makePorts()
    const outcome = await runXhsPostFlow(
      { link: NOTE.url, startAt: 'import', note: NOTE, files: [makeFile()] },
      ports,
      () => {},
      new AbortController().signal,
    )

    expect(calls).toEqual(['import', 'style', 'article', 'handoff', 'plan'])
    expect(outcome.status).toBe('done')
  })

  it('取消后返回 cancelled，不再继续后续阶段', async () => {
    const controller = new AbortController()
    const { ports, calls } = makePorts({
      parse: vi.fn(async () => {
        calls.push('parse')
        controller.abort()
        return { note: NOTE }
      }),
    })
    const outcome = await runXhsPostFlow({ link: NOTE.url }, ports, () => {}, controller.signal)

    expect(outcome.status).toBe('cancelled')
    expect(calls).toEqual(['reset', 'parse'])
  })
})
