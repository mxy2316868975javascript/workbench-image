import { describe, expect, it } from 'vitest'
import { estimateDuration } from './estimate'

describe('estimateDuration', () => {
  it('按并发波次和近期耗时估算', () => {
    const result = estimateDuration(1, 1, [30_000])
    expect(result.minSec).toBe(25)
    expect(result.maxSec).toBe(40)
    expect(result.label).toContain('秒')
  })

  it('没有历史耗时使用默认值，并换算成分钟', () => {
    const result = estimateDuration(4, 2)
    expect(result.label).toContain('分钟')
    expect(result.maxSec).toBeGreaterThan(result.minSec)
  })
})
