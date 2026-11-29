import { describe, expect, it } from 'vitest'
import { createZip, crc32 } from './zip'

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

async function toBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}

function u16(data: Uint8Array, offset: number): number {
  return data[offset] | (data[offset + 1] << 8)
}

function u32(data: Uint8Array, offset: number): number {
  return (data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16) | (data[offset + 3] << 24)) >>> 0
}

function centralNames(data: Uint8Array): string[] {
  const decoder = new TextDecoder()
  const names: string[] = []
  for (let i = 0; i + 4 <= data.length; i++) {
    if (u32(data, i) !== 0x02014b50) continue
    const nameLength = u16(data, i + 28)
    names.push(decoder.decode(data.subarray(i + 46, i + 46 + nameLength)))
  }
  return names
}

describe('createZip', () => {
  it('写入 store-only 条目、UTF-8 文件名和中央目录', async () => {
    const zip = createZip([
      { name: 'demo-illustrations/01-两个断点.png', data: bytes('PNG-A') },
      { name: 'demo-illustrations/02-颜色分工.png', data: bytes('PNG-B') },
    ])
    const data = await toBytes(zip)

    expect(u32(data, 0)).toBe(0x04034b50)
    expect(u16(data, 6) & 0x0800).toBe(0x0800)
    expect(centralNames(data)).toEqual([
      'demo-illustrations/01-两个断点.png',
      'demo-illustrations/02-颜色分工.png',
    ])
    expect(u32(data, data.length - 22)).toBe(0x06054b50)
    expect(u16(data, data.length - 12)).toBe(2)
  })

  it('CRC32 使用标准多项式', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926)
  })

  it('空 zip 也有中央目录结尾', async () => {
    const data = await toBytes(createZip([]))
    expect(data.length).toBe(22)
    expect(u32(data, 0)).toBe(0x06054b50)
    expect(u16(data, 8)).toBe(0)
  })
})
