import { describe, expect, it } from 'vitest'
import { readImageSizeFromBytes, sha256Hex, sniffImageFormat } from './image-facts'

const PNG_1X1 = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
)

describe('图片事实', () => {
  it('识别 PNG 魔数和真实尺寸', () => {
    expect(sniffImageFormat(PNG_1X1)).toBe('PNG')
    expect(readImageSizeFromBytes(PNG_1X1)).toEqual([1, 1])
  })

  it('非图片字节返回 UNKNOWN', () => {
    expect(sniffImageFormat(new Uint8Array([1, 2, 3, 4]))).toBe('UNKNOWN')
    expect(readImageSizeFromBytes(new Uint8Array([1, 2, 3, 4]))).toBeUndefined()
  })

  it('SHA-256 输出 64 位十六进制', async () => {
    const hash = await sha256Hex(new Blob([PNG_1X1], { type: 'image/png' }))
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })
})
