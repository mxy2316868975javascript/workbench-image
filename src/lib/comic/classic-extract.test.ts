import { describe, expect, it } from 'vitest'
import { buildExtractPages, splitClassicCouplets } from './classic-extract'

const POEM = '人有时运，花有花期。东风未到莫强求，潜龙勿用且藏锋。大鹏一日同风起，扶摇直上九万里。'

describe('splitClassicCouplets', () => {
  it('诗句按逗号拆成上下句，一字不改', () => {
    const pairs = splitClassicCouplets(POEM)
    expect(pairs).toEqual([
      { t1: '人有时运', t2: '花有花期' },
      { t1: '东风未到莫强求', t2: '潜龙勿用且藏锋' },
      { t1: '大鹏一日同风起', t2: '扶摇直上九万里' },
    ])
    for (const pair of pairs) {
      expect(POEM.includes(pair.t1)).toBe(true)
      expect(POEM.includes(pair.t2)).toBe(true)
    }
  })

  it('页数只作为上限', () => {
    expect(splitClassicCouplets(POEM, 2)).toHaveLength(2)
  })

  it('散文按句号和逗号拆，落单的一句放到上格', () => {
    const pairs = splitClassicCouplets('今天很累，但我还是把饭吃了。明天再说吧。')
    expect(pairs).toEqual([
      { t1: '今天很累', t2: '但我还是把饭吃了' },
      { t1: '明天再说吧', t2: '' },
    ])
  })

  it('超长小句按 14 字切块，仍然是原文子串', () => {
    const long = '这是一个明显超过十四个字的超长句子需要被切成多块才能放进大字版心'
    const pairs = splitClassicCouplets(long)
    expect(pairs.length).toBeGreaterThan(1)
    for (const pair of pairs) {
      for (const text of [pair.t1, pair.t2]) {
        if (!text) continue
        expect(Array.from(text).length).toBeLessThanOrEqual(14)
        expect(long.includes(text)).toBe(true)
      }
    }
  })

  it('空文本返回空数组', () => {
    expect(splitClassicCouplets('   ')).toEqual([])
  })
})

describe('buildExtractPages', () => {
  it('把上下句落成页面，画面留空等待模型补', () => {
    const pages = buildExtractPages([{ t1: '人有时运', t2: '花有花期' }])
    expect(pages).toHaveLength(1)
    expect(pages[0].top.line).toBe('人有时运')
    expect(pages[0].bottom.line).toBe('花有花期')
    expect(pages[0].top.visual).toBe('')
  })
})
