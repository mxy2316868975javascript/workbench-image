import { describe, expect, it } from 'vitest'
import { buildPartPrompt, pickPartRefs, rebuildPartPrompts, withPartPrompts } from './parts'
import { sanitizeSpec } from './spec'
import type { GarmentPart, GarmentSource } from './types'

function part(patch: Partial<GarmentPart> = {}): GarmentPart {
  return {
    id: 'p1',
    name: '前片',
    nameEn: 'front panel',
    role: '',
    evidence: 'visible',
    enabled: true,
    prompt: '',
    status: 'idle',
    imageIds: [],
    ...patch,
  }
}

const spec = sanitizeSpec({
  category: 'shirt',
  colors: [{ name: '燕麦色', hex: '#d8cbb6', area: '主色' }],
  lining: '',
})

describe('buildPartPrompt', () => {
  it('包含部件名、白底隔离与去标识约束', () => {
    const prompt = buildPartPrompt(part(), spec)
    expect(prompt).toContain('detached front panel')
    expect(prompt).toContain('button-up shirt')
    expect(prompt).toContain('pure white seamless background')
    expect(prompt).toContain('no logo, no brand label, no watermark')
    expect(prompt).toContain('#d8cbb6')
  })

  it('唛头固定为空白标签，不写颜色', () => {
    const prompt = buildPartPrompt(part({ nameEn: 'blank woven label', evidence: 'assumed' }), spec)
    expect(prompt).toContain('completely blank')
    expect(prompt).not.toContain('#d8cbb6')
    expect(prompt).not.toContain('reconstruct it plausibly')
  })

  it('里布未识别时要求纯色无图案', () => {
    const prompt = buildPartPrompt(part({ nameEn: 'lining', evidence: 'inferred' }), spec)
    expect(prompt).toContain('plain matte lining')
    expect(prompt).toContain('no pattern')
  })

  it('假设部件追加合理重建说明', () => {
    const prompt = buildPartPrompt(part({ evidence: 'assumed' }), spec)
    expect(prompt).toContain('not clearly visible')
    expect(prompt).toContain('reconstruct it plausibly')
  })
})

describe('pickPartRefs', () => {
  it('按正面、背面、细节排序并限制数量', () => {
    const blob = new Blob(['x'], { type: 'image/png' })
    const sources: GarmentSource[] = [
      { id: '1', blob, thumb: blob, view: 'detail', name: '细节' },
      { id: '2', blob, thumb: blob, view: 'front', name: '正面' },
      { id: '3', blob, thumb: blob, view: 'back', name: '背面' },
      { id: '4', blob, thumb: blob, view: 'other', name: '其他' },
    ]
    expect(pickPartRefs(sources).map((source) => source.id)).toEqual(['2', '3', '1'])
    expect(pickPartRefs(sources, 1).map((source) => source.id)).toEqual(['2'])
  })
})

describe('Prompt 补齐策略', () => {
  it('withPartPrompts 不覆盖手改内容', () => {
    const parts = withPartPrompts([part({ prompt: '手写' }), part({ id: 'p2' })], spec)
    expect(parts[0].prompt).toBe('手写')
    expect(parts[1].prompt).toContain('detached front panel')
  })

  it('rebuildPartPrompts 全部重算', () => {
    const parts = rebuildPartPrompts([part({ prompt: '手写' })], spec)
    expect(parts[0].prompt).toContain('detached front panel')
  })
})
