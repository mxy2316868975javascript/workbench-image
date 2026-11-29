import { describe, expect, it } from 'vitest'
import {
  buildPartsFromAnalysis,
  countGarmentParts,
  createGarmentProject,
  defaultGarmentTitle,
  GARMENT_PARTS,
  normalizeCategory,
  normalizeEvidence,
  sanitizeGarmentProject,
  sanitizeSpec,
} from './spec'

describe('normalizeCategory', () => {
  it('把中文品类归到六个枚举值', () => {
    expect(normalizeCategory('连帽卫衣')).toBe('hoodie')
    expect(normalizeCategory('羊毛大衣')).toBe('coat')
    expect(normalizeCategory('牛仔夹克')).toBe('jacket')
    expect(normalizeCategory('针织开衫')).toBe('knit')
    expect(normalizeCategory('棉质衬衫')).toBe('shirt')
    expect(normalizeCategory('短袖 T 恤')).toBe('tshirt')
    expect(normalizeCategory('外套')).toBe('jacket')
  })

  it('无法识别时回退到衬衫', () => {
    expect(normalizeCategory('未知')).toBe('shirt')
    expect(normalizeCategory(undefined)).toBe('shirt')
  })
})

describe('normalizeEvidence', () => {
  it('兼容中文与英文证据词', () => {
    expect(normalizeEvidence('visible')).toBe('visible')
    expect(normalizeEvidence('清晰可见')).toBe('visible')
    expect(normalizeEvidence('由背面图推定')).toBe('inferred')
    expect(normalizeEvidence('assumed')).toBe('assumed')
    expect(normalizeEvidence(undefined)).toBe('assumed')
  })
})

describe('sanitizeSpec', () => {
  it('补默认值并过滤非法颜色', () => {
    const spec = sanitizeSpec({
      category: '卫衣',
      colors: [{ name: '黑色', hex: '#111111', area: '主色' }, { name: '坏值', hex: 'black' }],
      fabrics: ['棉', '棉', '  '],
    })
    expect(spec.category).toBe('hoodie')
    expect(spec.colors).toHaveLength(2)
    expect(spec.colors[1].hex).toBe('#cccccc')
    expect(spec.fabrics).toEqual(['棉'])
  })

  it('空输入返回完整默认 spec', () => {
    const spec = sanitizeSpec(undefined)
    expect(spec.category).toBe('shirt')
    expect(spec.seams).toEqual([])
    expect(spec.unknowns).toEqual([])
  })
})

describe('buildPartsFromAnalysis', () => {
  it('以品类预设为骨架，模型只补证据和角色', () => {
    const parts = buildPartsFromAnalysis('shirt', [
      { name: '大身前片', role: '前身结构', evidence: 'visible' },
      { name: '领子', role: '翻领', evidence: '清晰可见' },
    ])
    expect(parts.map((part) => part.name)).toEqual(GARMENT_PARTS.shirt.map((part) => part.name))
    expect(parts[0].nameEn).toBe('front panel')
    expect(parts[0].evidence).toBe('visible')
    expect(parts[0].role).toBe('前身结构')
    expect(parts[2].evidence).toBe('visible')
    expect(parts.find((part) => part.name === '后片')?.evidence).toBe('assumed')
  })

  it('同义部件合并到预设，证据取最强、描述取最长', () => {
    const parts = buildPartsFromAnalysis('shirt', [
      { name: '领子', role: '', evidence: 'assumed' },
      { name: '翻领与底领座', role: '立体翻折结构', evidence: 'visible' },
      { name: '左胸贴袋', role: '胸袋', evidence: 'visible' },
      { name: '袖克夫', role: '收口', evidence: 'visible' },
    ])
    expect(parts.map((part) => part.name)).toEqual(GARMENT_PARTS.shirt.map((part) => part.name))
    const collar = parts.find((part) => part.name === '领子')
    expect(collar?.evidence).toBe('visible')
    expect(collar?.role).toBe('立体翻折结构')
    expect(parts.find((part) => part.name === '口袋')?.evidence).toBe('visible')
    expect(parts.find((part) => part.name === '袖口')?.evidence).toBe('visible')
  })

  it('宝剑头袖叉归到袖口，不会抢走袖子', () => {
    const parts = buildPartsFromAnalysis('shirt', [
      { name: '一片式长袖', role: '装袖', evidence: 'visible' },
      { name: '宝剑头袖叉', role: '袖口开衩', evidence: 'visible' },
    ])
    expect(parts.find((part) => part.name === '袖子')?.evidence).toBe('visible')
    expect(parts.find((part) => part.name === '袖口')?.role).toBe('袖口开衩')
  })

  it('未匹配的额外部件不追加，保持预设骨架', () => {
    const parts = buildPartsFromAnalysis('coat', [
      { name: '自定义装饰', role: '', evidence: 'inferred' },
    ])
    expect(parts).toHaveLength(GARMENT_PARTS.coat.length)
    expect(parts.some((part) => part.name === '自定义装饰')).toBe(false)
  })

  it('袖口不会被「袖」误匹配', () => {
    const parts = buildPartsFromAnalysis('jacket', [{ name: '袖', role: '', evidence: 'visible' }])
    const sleeve = parts.find((part) => part.name === '袖子')
    const cuff = parts.find((part) => part.name === '袖口')
    expect(sleeve?.evidence).toBe('visible')
    expect(cuff?.evidence).toBe('assumed')
  })
})

describe('sanitizeGarmentProject', () => {
  const blob = new Blob(['x'], { type: 'image/png' })

  it('恢复中断的拆解与生成状态', () => {
    const project = sanitizeGarmentProject({
      version: 1,
      id: 'g_1',
      title: '测试',
      sources: [{ id: 's1', blob, view: 'front', name: '正面' }],
      source: undefined,
      analysisStatus: 'analyzing',
      parts: [{ id: 'p1', name: '前片', nameEn: 'front panel', status: 'generating', imageIds: [] }],
      variants: [{ id: 'v1', name: '换色', preset: 'color', status: 'generating', changes: [{ field: '颜色', to: '蓝色' }] }],
      params: {},
    })
    expect(project?.analysisStatus).toBe('failed')
    expect(project?.analysisError).toContain('中断')
    expect(project?.parts[0].status).toBe('failed')
    expect(project?.variants[0].status).toBe('failed')
    expect(project?.sources[0].view).toBe('front')
  })

  it('版本不符或缺少图片记录时拒绝', () => {
    expect(sanitizeGarmentProject({ version: 2, id: 'g_1' })).toBeUndefined()
    expect(sanitizeGarmentProject({ version: 1, id: 'g_1', sources: [{ id: 's1' }] })?.sources).toEqual([])
  })
})

describe('createGarmentProject 与标题', () => {
  it('默认参数为 1024 方图', () => {
    const project = createGarmentProject({ id: 'g_1', now: 1 })
    expect(project.params.size).toBe('1024x1024')
    expect(project.analysisStatus).toBe('idle')
    expect(project.title).toBe('未命名服装')
  })

  it('按品类与日期生成标题', () => {
    const spec = sanitizeSpec({ category: 'coat' })
    expect(defaultGarmentTitle(spec, new Date(2026, 10, 26).getTime())).toBe('大衣拆解 1126')
  })
})

describe('countGarmentParts', () => {
  it('统计完成与证据等级', () => {
    const parts = buildPartsFromAnalysis('tshirt', [{ name: '前片', evidence: 'visible' }])
    parts[0] = { ...parts[0], status: 'done', imageIds: ['i1'] }
    const stats = countGarmentParts(parts)
    expect(stats.total).toBe(parts.length)
    expect(stats.done).toBe(1)
    expect(stats.visible).toBe(1)
    expect(stats.assumed).toBe(parts.length - 1)
  })
})
