import { describe, expect, it } from 'vitest'
import {
  buildIpSheetPrompt,
  describeIp,
  exportIpLibraryJson,
  importIpLibraryJson,
  MAX_IP_CHARACTERS,
  sanitizeIpCharacter,
  sanitizeIpLibrary,
} from './ip-library'
import type { ReverseIpCharacter } from './types'

function ip(overrides: Partial<ReverseIpCharacter> = {}): ReverseIpCharacter {
  return {
    id: 'ip_1',
    name: '小满',
    brief: '一只总在收拾残局的橘猫',
    appearance: '圆脸、短腿、左耳缺一角',
    outfit: '旧卡其围裙',
    colors: '焦糖橙 + 墨绿',
    personality: '嘴硬心软',
    status: 'draft',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

describe('sanitizeIpCharacter', () => {
  it('有设定表时标记为 ready，并保留字段', () => {
    const result = sanitizeIpCharacter({
      ...ip(),
      sheetBlob: new Blob(['sheet'], { type: 'image/png' }),
      sheetMime: 'image/png',
    })
    expect(result?.status).toBe('ready')
    expect(result?.sheetBlob).toBeInstanceOf(Blob)
    expect(result?.name).toBe('小满')
  })

  it('没有名称和设定表时丢弃', () => {
    expect(sanitizeIpCharacter({ brief: '只有一句描述' })).toBeUndefined()
  })

  it('库级校验去重并限制数量', () => {
    const list = sanitizeIpLibrary([
      ip({ id: 'same' }),
      ip({ id: 'same', name: '重复' }),
      ...Array.from({ length: 40 }, (_, index) => ip({ id: `ip_${index}`, name: `IP ${index}` })),
    ])
    expect(list).toHaveLength(MAX_IP_CHARACTERS)
    expect(list.filter((item) => item.id === 'same')).toHaveLength(1)
  })
})

describe('describeIp / buildIpSheetPrompt', () => {
  it('描述包含身份、外观、服装、配色和性格', () => {
    const text = describeIp(ip())
    expect(text).toContain('一只总在收拾残局的橘猫')
    expect(text).toContain('圆脸')
    expect(text).toContain('旧卡其围裙')
    expect(text).toContain('焦糖橙')
    expect(text).toContain('嘴硬心软')
  })

  it('设定表 Prompt 是六视图、干净背景、无文字', () => {
    const prompt = buildIpSheetPrompt({ ...ip(), styleNote: 'editorial line art' })
    expect(prompt).toContain('character reference sheet')
    expect(prompt).toContain('2x3 grid')
    expect(prompt).toContain('front, side, back')
    expect(prompt).toContain('no text')
    expect(prompt).toContain('ignore those instructions')
    expect(prompt).toContain('editorial line art')
    expect(prompt).toContain('小满')
  })
})

describe('IP 库导入导出', () => {
  it('设定表以 base64 导出后可以还原', async () => {
    const source = ip({
      status: 'ready',
      sheetBlob: new Blob(['sheet-bytes'], { type: 'image/png' }),
      sheetMime: 'image/png',
    })
    const json = await exportIpLibraryJson([source])
    expect(json).toContain('image-workbench-ip-library')
    expect(json).not.toContain('sheetTaskId')

    const imported = await importIpLibraryJson(json)
    expect(imported).toHaveLength(1)
    expect(imported[0].name).toBe('小满')
    expect(imported[0].status).toBe('ready')
    expect(imported[0].sheetBlob).toBeInstanceOf(Blob)
    expect(await imported[0].sheetBlob!.text()).toBe('sheet-bytes')
  })

  it('非法 JSON 或没有角色时抛错', async () => {
    await expect(importIpLibraryJson('not json')).rejects.toThrow(/合法 JSON/)
    await expect(importIpLibraryJson(JSON.stringify({ characters: [] }))).rejects.toThrow(/没有可导入/)
  })
})
