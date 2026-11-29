import { describe, expect, it } from 'vitest'
import { parseGarmentAnalysis, prepareAnalysisRequest } from './analysis'
import type { GarmentSource } from './types'

const VALID = JSON.stringify({
  spec: {
    category: '衬衫',
    categoryNote: '有翻领和门襟',
    silhouette: 'H 型',
    fabrics: ['棉'],
    colors: [{ name: '白色', hex: '#f5f5f0', area: '主色' }],
    unknowns: ['里布未拍到'],
    summary: '基础款白衬衫',
  },
  parts: [
    { name: '前片', role: '门襟与省道', evidence: 'visible' },
    { name: '领子', role: '翻领', evidence: '清晰可见' },
  ],
  warnings: ['未拍到背面'],
})

describe('parseGarmentAnalysis', () => {
  it('解析 spec、部件与警告', () => {
    const result = parseGarmentAnalysis(VALID)
    expect(result.spec.category).toBe('shirt')
    expect(result.spec.colors[0].hex).toBe('#f5f5f0')
    expect(result.parts[0].evidence).toBe('visible')
    expect(result.parts.find((part) => part.name === '后片')?.evidence).toBe('assumed')
    expect(result.warnings).toEqual(['未拍到背面'])
  })

  it('兼容 markdown 围栏', () => {
    const result = parseGarmentAnalysis(`\`\`\`json\n${VALID}\n\`\`\``)
    expect(result.spec.summary).toBe('基础款白衬衫')
  })

  it('非法 JSON 与缺少 spec 都给出可重试错误', () => {
    expect(() => parseGarmentAnalysis('不是 JSON')).toThrow(/不是合法 JSON/)
    expect(() => parseGarmentAnalysis(JSON.stringify({ parts: [] }))).toThrow(/缺少 spec/)
    expect(() => parseGarmentAnalysis('')).toThrow(/没有返回/)
  })

  it('信息过少时拒绝，避免空拆解', () => {
    expect(() =>
      parseGarmentAnalysis(JSON.stringify({ spec: { category: 'shirt' }, parts: [] })),
    ).toThrow(/信息过少/)
  })
})

describe('prepareAnalysisRequest', () => {
  const source = (view: GarmentSource['view'], id: string): GarmentSource => {
    const blob = new Blob([`img-${id}`], { type: 'image/png' })
    return { id, blob, thumb: blob, view, name: id }
  }

  it('按视角生成标签并限制图片数量', async () => {
    const sources = [
      source('front', 'a'),
      source('back', 'b'),
      source('detail', 'c'),
      source('detail', 'd'),
      source('detail', 'e'),
      source('detail', 'f'),
      source('detail', 'g'),
    ]
    const request = await prepareAnalysisRequest(sources)
    expect(request.images).toHaveLength(6)
    expect(request.droppedCount).toBe(1)
    expect(request.text).toContain('图1（正面）')
    expect(request.text).toContain('图2（背面）')
    expect(request.text).toContain('未提交')
  })

  it('没有图片时直接报错', async () => {
    await expect(prepareAnalysisRequest([])).rejects.toThrow(/至少一张/)
  })
})
