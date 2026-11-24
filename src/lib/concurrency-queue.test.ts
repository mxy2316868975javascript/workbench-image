import { describe, expect, it, vi } from 'vitest'
import { ConcurrencyQueue } from './concurrency-queue'

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('ConcurrencyQueue', () => {
  it('遵守动态并发上限，并在任务完成后补位', async () => {
    let concurrency = 2
    let running = 0
    let peak = 0
    const release: Array<() => void> = []
    const queue = new ConcurrencyQueue({ getConcurrency: () => concurrency })

    for (let i = 0; i < 4; i++) {
      queue.enqueue(
        () =>
          new Promise<void>((resolve) => {
            running++
            peak = Math.max(peak, running)
            release.push(() => {
              running--
              resolve()
            })
          }),
      )
    }

    await flush()
    expect(queue.running).toBe(2)
    expect(queue.pending).toBe(2)
    expect(peak).toBe(2)

    release.shift()!()
    await flush()
    expect(queue.running).toBe(2)
    expect(queue.pending).toBe(1)

    while (release.length > 0) release.shift()!()
    await flush()
    while (release.length > 0) release.shift()!()
    await flush()
    expect(queue.running).toBe(0)
    expect(queue.pending).toBe(0)

    concurrency = 1
    queue.enqueue(async () => undefined)
    await flush()
    expect(queue.running).toBe(0)
  })

  it('clear 只清除尚未开始的任务，不影响运行中的任务', async () => {
    const resolve = vi.fn<() => void>()
    const queue = new ConcurrencyQueue({ getConcurrency: () => 1 })
    queue.enqueue(() => new Promise<void>((done) => resolve.mockImplementationOnce(done)))
    queue.enqueue(() => Promise.resolve())
    queue.clear()

    await flush()
    expect(queue.running).toBe(1)
    expect(queue.pending).toBe(0)
    resolve()
    await flush()
    expect(queue.running).toBe(0)
  })

  it('任务抛错也会释放槽位并继续执行后续任务', async () => {
    const second = vi.fn()
    const queue = new ConcurrencyQueue({ getConcurrency: () => 1 })
    queue.enqueue(async () => {
      throw new Error('expected')
    })
    queue.enqueue(second)

    await flush()
    await flush()
    expect(second).toHaveBeenCalledOnce()
    expect(queue.running).toBe(0)
  })
})
