import { describe, expect, it } from 'vitest'
import { ADHD_LAYOUT, CLASSIC_LAYOUT, SINGLE_LAYOUT, adhdActionSize, classicCaptionSize } from './layout'
import { wrapByChars } from './text'
import { buildDoodlePaths, DOODLE_KINDS } from './doodles'
import {
  buildAdhdCardOps,
  buildClassicPageOps,
  buildSinglePageOps,
  validateSinglePage,
} from './ops'
import type { AdhdCard, ComicPage } from '../../types'

function page(patch: Partial<ComicPage> = {}): ComicPage {
  return {
    id: 'p1',
    top: { line: '人有时运', visual: '', updatedAt: 1 },
    bottom: { line: '花有花期', visual: '', updatedAt: 1 },
    ...patch,
  }
}

function card(patch: Partial<AdhdCard> = {}): AdhdCard {
  return {
    id: 'c1',
    action: '打开终端装依赖',
    timeEstimate: '约 15 分钟',
    bullets: ['打开终端', '运行 npm ci'],
    done: '本地能打开页面',
    updatedAt: 1,
    ...patch,
  }
}

describe('单张页面指令', () => {
  it('标题、核心观点、标注都在固定文案区', () => {
    const ops = buildSinglePageOps({
      theme: '两个断点',
      coreIdea: '静态规则进入动态系统时，断点会显形。',
      labels: ['规则', '断点', '系统'],
    })
    const texts = ops.filter((op) => op.type === 'text')
    expect(texts[0]).toMatchObject({
      text: '两个断点',
      x: SINGLE_LAYOUT.title.x,
      y: SINGLE_LAYOUT.title.y,
      size: SINGLE_LAYOUT.title.size,
    })
    expect(texts.some((op) => op.text.includes('静态规则'))).toBe(true)
    expect(texts.some((op) => op.text.includes('规则'))).toBe(true)
    expect(ops.some((op) => op.type === 'path')).toBe(true)
  })

  it('有图片 key 时插画区用图片', () => {
    const ops = buildSinglePageOps(
      { theme: '标题', coreIdea: '一句话', labels: [] },
      { imageKey: 't1:i1:1' },
    )
    expect(ops).toContainEqual(
      expect.objectContaining({
        type: 'image',
        key: 't1:i1:1',
        x: SINGLE_LAYOUT.art.x,
        w: SINGLE_LAYOUT.art.w,
        keyOutBackground: true,
        paperColor: SINGLE_LAYOUT.paper,
      }),
    )
  })

  it('标题过长会给出警告而不是自动缩字号', () => {
    const warnings = validateSinglePage({
      theme: '这是一个明显超过标题区容量的很长很长的标题文字',
      coreIdea: '一句话',
      labels: [],
    })
    expect(warnings.some((item) => item.message.includes('标题'))).toBe(true)
  })

  it('底部文案按字素换行，最多两行', () => {
    const lines = wrapByChars('一二三四五六七八九十', 4, 2)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe('一二三四')
    expect(lines[1].length).toBeLessThanOrEqual(4)
  })
})

describe('参数化零件', () => {
  it('所有 kind 都能生成路径，ground 可以省略 x', () => {
    for (const kind of DOODLE_KINDS) {
      const paths = buildDoodlePaths({ kind, x: 100, y: 200 })
      expect(paths.length, kind).toBeGreaterThan(0)
    }
    expect(buildDoodlePaths({ kind: 'ground', y: 600 })[0].d).toContain('M140,600')
  })

  it('非法 kind 返回空数组，不抛错', () => {
    expect(buildDoodlePaths({ kind: 'not-a-part', x: 0, y: 0 })).toEqual([])
  })
})

describe('古风双格版式', () => {
  it('两格满幅、顶部居中大字，没有黑框和标注', () => {
    const ops = buildClassicPageOps(page(), {
      imageKeys: { top: 't1:i1:0', bottom: 't2:i2:0' },
    })
    const images = ops.filter((op) => op.type === 'image')
    expect(images).toHaveLength(2)
    expect(images[0]).toMatchObject({ x: 0, y: 0, w: 1080, h: 720, fit: 'cover' })
    expect(images[1]).toMatchObject({ x: 0, y: 720, w: 1080, h: 720, fit: 'cover' })

    const texts = ops.filter((op) => op.type === 'text')
    expect(texts).toHaveLength(2)
    expect(texts[0]).toMatchObject({
      x: CLASSIC_LAYOUT.caption.x,
      y: CLASSIC_LAYOUT.caption.y,
      align: 'center',
      weight: CLASSIC_LAYOUT.caption.weight,
    })
    expect(texts[1]).toMatchObject({
      x: CLASSIC_LAYOUT.caption.x,
      y: CLASSIC_LAYOUT.panelHeight + CLASSIC_LAYOUT.caption.y,
    })
    expect(ops.some((op) => op.type === 'rect' && 'stroke' in op && op.stroke)).toBe(false)
  })

  it('缺图时留浅纸底，仍画大字', () => {
    const ops = buildClassicPageOps(page())
    expect(ops.filter((op) => op.type === 'rect')).toHaveLength(2)
    expect(ops.filter((op) => op.type === 'text')).toHaveLength(2)
  })

  it('字号按字数分三档', () => {
    expect(classicCaptionSize('人有时运')).toBe(72)
    expect(classicCaptionSize('大鹏一日同风起扶摇')).toBe(64)
    expect(classicCaptionSize('这是一个超过十一个字的长句子')).toBe(56)
  })
})

describe('ADHD 行动卡版式', () => {
  it('白底 + 进度条，并在右上角重述进度', () => {
    const ops = buildAdhdCardOps(card(), { index: 3, total: 5 })
    expect(ops[0]).toMatchObject({
      type: 'rect',
      x: 0,
      y: 0,
      w: 1080,
      h: 1440,
      fill: ADHD_LAYOUT.paper,
    })
    expect(ops.filter((op) => op.type === 'text').map((op) => op.text)).toContain('3 / 5')
  })

  it('下一步行动在前，时间胶囊有数字', () => {
    const ops = buildAdhdCardOps(card(), { index: 1, total: 5 })
    const texts = ops.filter((op) => op.type === 'text')
    const actionIndex = texts.findIndex((op) => op.text.includes('打开终端'))
    const timeIndex = texts.findIndex((op) => op.text === '约 15 分钟')
    expect(actionIndex).toBeGreaterThanOrEqual(0)
    expect(timeIndex).toBeGreaterThan(actionIndex)
    expect(ops.some((op) => op.type === 'path' && op.fill === ADHD_LAYOUT.ink)).toBe(true)
  })

  it('要点最多 5 条，超出部分不绘制', () => {
    const many = card({
      bullets: ['一', '二', '三', '四', '五', '六', '七'],
    })
    const ops = buildAdhdCardOps(many, { index: 1, total: 5 })
    const texts = ops.filter((op) => op.type === 'text').map((op) => op.text)
    expect(texts).toContain('五')
    expect(texts).not.toContain('六')
  })

  it('有 imageKey 时画右下角插画，没有时不产生 image 指令', () => {
    const plain = buildAdhdCardOps(card(), { index: 1, total: 5 })
    expect(plain.some((op) => op.type === 'image')).toBe(false)

    const withImage = buildAdhdCardOps(card(), { index: 1, total: 5, imageKey: 't1:i1:1' })
    expect(withImage.find((op) => op.type === 'image')).toMatchObject({
      key: 't1:i1:1',
      x: ADHD_LAYOUT.art.x,
      y: ADHD_LAYOUT.art.y,
      w: ADHD_LAYOUT.art.w,
      h: ADHD_LAYOUT.art.h,
      fit: 'cover',
    })
  })

  it('标题超过 16 字自动降档，不换第三行', () => {
    expect(adhdActionSize('打开终端装依赖')).toBe(ADHD_LAYOUT.action.size)
    expect(adhdActionSize('把这一长串明显超过十六个字的行动说明')).toBe(
      ADHD_LAYOUT.action.smallSize,
    )
  })

  it('完成标志在页脚之前', () => {
    const ops = buildAdhdCardOps(card(), { index: 2, total: 5 })
    const texts = ops.filter((op) => op.type === 'text').map((op) => op.text)
    expect(texts).toContain('✓ 完成后：')
    expect(texts).toContain('本地能打开页面')
    expect(texts.some((op) => op.startsWith('一次只做一步'))).toBe(true)
  })
})
