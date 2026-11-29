import { describe, expect, it } from 'vitest'
import { fitAspectSize } from '../image-utils'

describe('fitAspectSize', () => {
  it('1536x1024 左右补到 16:9', () => {
    expect(fitAspectSize(1536, 1024, 16 / 9)).toEqual({ width: 1820, height: 1024 })
  })

  it('已经是 16:9 时不变', () => {
    expect(fitAspectSize(1536, 864, 16 / 9)).toEqual({ width: 1536, height: 864 })
    expect(fitAspectSize(1920, 1080, 16 / 9)).toEqual({ width: 1920, height: 1080 })
  })

  it('方形图也补左右，不裁剪', () => {
    expect(fitAspectSize(1024, 1024, 16 / 9)).toEqual({ width: 1820, height: 1024 })
  })

  it('比 16:9 更宽的图补上下', () => {
    expect(fitAspectSize(1920, 1000, 16 / 9)).toEqual({ width: 1920, height: 1080 })
  })

  it('非法参数抛错', () => {
    expect(() => fitAspectSize(0, 100, 16 / 9)).toThrow('正数')
    expect(() => fitAspectSize(100, 100, 0)).toThrow('正数')
  })
})
