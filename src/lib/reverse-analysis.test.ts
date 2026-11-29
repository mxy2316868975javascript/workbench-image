import { describe, expect, it } from 'vitest'
import { MAX_ANCHORS, normalizeAnchors, sanitizeAnalysis } from './reverse-analysis'

describe('sanitizeAnalysis', () => {
  it('旧版七字段分析可以恢复，新字段补空值', () => {
    const analysis = sanitizeAnalysis({
      subject: '一只猫',
      style: '手绘',
      composition: '居中',
      lighting: '柔光',
      color: '暖色',
      text: '',
      negative: '模糊',
    })
    expect(analysis).toMatchObject({
      anchors: [],
      subject: '一只猫',
      style: '手绘',
      composition: '居中',
      lens: '',
      depth: '',
      lighting: '柔光',
      color: '暖色',
      texture: '',
      mood: '',
      postprocess: '',
      text: '',
      negative: '模糊',
    })
  })

  it('保留新增维度并裁剪首尾空白', () => {
    const analysis = sanitizeAnalysis({
      lens: ' 35mm 低机位 ',
      depth: '前景草地，中景人物，背景云海',
      texture: '棉麻与草叶',
      mood: '轻松',
      postprocess: '胶片颗粒',
    })
    expect(analysis?.lens).toBe('35mm 低机位')
    expect(analysis?.depth).toBe('前景草地，中景人物，背景云海')
    expect(analysis?.texture).toBe('棉麻与草叶')
    expect(analysis?.mood).toBe('轻松')
    expect(analysis?.postprocess).toBe('胶片颗粒')
  })

  it('锚点去空、去重并限制数量', () => {
    const analysis = sanitizeAnalysis({
      anchors: [' 主体居中 ', '', '主体居中', '暖色桌布', '云海', '飞艇', '远山', '多余'],
    })
    expect(analysis?.anchors).toEqual(['主体居中', '暖色桌布', '云海', '飞艇', '远山'])
    expect(analysis?.anchors).toHaveLength(MAX_ANCHORS)
  })

  it('只有锚点也算有效分析', () => {
    expect(sanitizeAnalysis({ anchors: ['主体居中'] })).toEqual(
      expect.objectContaining({ anchors: ['主体居中'], subject: '' }),
    )
  })

  it('空对象和空锚点返回 undefined', () => {
    expect(sanitizeAnalysis({})).toBeUndefined()
    expect(sanitizeAnalysis({ anchors: [] })).toBeUndefined()
    expect(sanitizeAnalysis(null)).toBeUndefined()
  })
})

describe('normalizeAnchors', () => {
  it('接受换行或分号分隔的字符串，并去掉列表前缀', () => {
    expect(normalizeAnchors('- 主体居中\n2. 暖色桌布；3、云海')).toEqual(['主体居中', '暖色桌布', '云海'])
  })

  it('非数组非字符串输入返回空数组', () => {
    expect(normalizeAnchors(undefined)).toEqual([])
    expect(normalizeAnchors({ a: 1 })).toEqual([])
  })
})
