import { describe, expect, it } from 'vitest'
import { MAX_IMAGE_REVERSE_ITEMS, sanitizeImageReverseDraft } from './image-reverse-draft'

function blob(type = 'image/webp') {
  return new Blob(['image'], { type })
}

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ir_1',
    sourceBlob: blob(),
    sourceThumb: blob(),
    prompt: 'a single image prompt',
    status: 'ready',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

describe('sanitizeImageReverseDraft', () => {
  it('保留图片、Prompt、分析和状态', () => {
    const draft = sanitizeImageReverseDraft({
      version: 1,
      items: [item({ analysis: { anchors: ['猫居中'], subject: '一只猫', style: '手绘', lens: '35mm 低机位' } })],
      updatedAt: 2,
    })
    expect(draft?.items).toHaveLength(1)
    expect(draft?.items[0].prompt).toBe('a single image prompt')
    expect(draft?.items[0].analysis?.subject).toBe('一只猫')
    expect(draft?.items[0].analysis?.anchors).toEqual(['猫居中'])
    expect(draft?.items[0].analysis?.lens).toBe('35mm 低机位')
    expect(draft?.items[0].sourceBlob).toBeInstanceOf(Blob)
    expect(draft?.items[0].sourceThumb).toBeInstanceOf(Blob)
  })

  it('丢弃没有 sourceBlob 的项', () => {
    expect(sanitizeImageReverseDraft({ items: [{ ...item(), sourceBlob: undefined }] })).toBeUndefined()
  })

  it('刷新中断的 reversing 标记为 failed，并保留已有 Prompt', () => {
    const draft = sanitizeImageReverseDraft({ items: [item({ status: 'reversing' })] })
    expect(draft?.items[0].status).toBe('failed')
    expect(draft?.items[0].error).toContain('中断')
    expect(draft?.items[0].prompt).toBe('a single image prompt')
  })

  it('sourceThumb 缺失时用 sourceBlob 兜底', () => {
    const draft = sanitizeImageReverseDraft({ items: [item({ sourceThumb: undefined })] })
    expect(draft?.items[0].sourceThumb).toBe(draft?.items[0].sourceBlob)
  })

  it('最多恢复固定数量的图片', () => {
    const draft = sanitizeImageReverseDraft({
      items: Array.from({ length: MAX_IMAGE_REVERSE_ITEMS + 3 }, (_, index) =>
        item({ id: `ir_${index}` }),
      ),
    })
    expect(draft?.items).toHaveLength(MAX_IMAGE_REVERSE_ITEMS)
  })

  it('非法草稿返回 undefined', () => {
    expect(sanitizeImageReverseDraft(null)).toBeUndefined()
    expect(sanitizeImageReverseDraft({ items: 'nope' })).toBeUndefined()
    expect(sanitizeImageReverseDraft({ items: [] })).toBeUndefined()
  })
})
