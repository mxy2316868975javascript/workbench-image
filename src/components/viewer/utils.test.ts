import { describe, expect, it } from 'vitest'
import { MAX_SCALE, MIN_SCALE, clampScale, extensionOf, wheelScale, wrapIndex } from './utils'

describe('viewer/utils', () => {
  describe('wrapIndex', () => {
    it('在范围内前进与后退', () => {
      expect(wrapIndex(1, 1, 3)).toBe(2)
      expect(wrapIndex(1, -1, 3)).toBe(0)
    })

    it('越界时循环', () => {
      expect(wrapIndex(0, -1, 3)).toBe(2)
      expect(wrapIndex(2, 1, 3)).toBe(0)
      expect(wrapIndex(0, 5, 3)).toBe(2)
    })

    it('数量为 0 时返回 0', () => {
      expect(wrapIndex(2, 1, 0)).toBe(0)
      expect(wrapIndex(0, -1, 0)).toBe(0)
    })
  })

  describe('clampScale', () => {
    it('限制在允许区间内', () => {
      expect(clampScale(0.1)).toBe(MIN_SCALE)
      expect(clampScale(8)).toBe(MAX_SCALE)
      expect(clampScale(1.5)).toBe(1.5)
    })
  })

  describe('wheelScale', () => {
    it('向上放大、向下缩小', () => {
      expect(wheelScale(1, -1)).toBeCloseTo(1.15)
      expect(wheelScale(1, 1)).toBeCloseTo(0.87)
    })

    it('不会超出缩放区间', () => {
      expect(wheelScale(MAX_SCALE, -1)).toBe(MAX_SCALE)
      expect(wheelScale(MIN_SCALE, 1)).toBe(MIN_SCALE)
    })
  })

  describe('extensionOf', () => {
    it('从 MIME 取扩展名', () => {
      expect(extensionOf('image/png')).toBe('png')
      expect(extensionOf('image/jpeg')).toBe('jpg')
      expect(extensionOf('image/webp')).toBe('webp')
    })

    it('缺失或异常时回退', () => {
      expect(extensionOf(undefined)).toBe('png')
      expect(extensionOf('image/')).toBe('png')
      expect(extensionOf('image/x y')).toBe('png')
      expect(extensionOf(undefined, 'webp')).toBe('webp')
    })
  })
})
