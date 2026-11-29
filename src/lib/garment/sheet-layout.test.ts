import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SHEET_OPTIONS,
  MAX_SHEET_PARTS,
  planGarmentSheet,
  SHEET_SIZE,
} from './sheet-layout'

function within(rect: { x: number; y: number; w: number; h: number }, page: { width: number; height: number }) {
  return rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= page.width && rect.y + rect.h <= page.height
}

describe('planGarmentSheet', () => {
  it('没有部件时仍是 3 行空网格', () => {
    const layout = planGarmentSheet(0)
    expect(layout.parts).toHaveLength(0)
    expect(layout.rows).toBe(3)
    expect(layout.overflow).toBe(0)
    expect(layout.colors).not.toBeNull()
    expect(layout.bom).not.toBeNull()
  })

  it('9 个部件用 3 行，格子在网格内且不重叠', () => {
    const layout = planGarmentSheet(9)
    expect(layout.rows).toBe(3)
    expect(layout.parts).toHaveLength(9)
    for (const slot of layout.parts) {
      expect(slot.x).toBeGreaterThanOrEqual(layout.grid.x)
      expect(slot.x + slot.w).toBeLessThanOrEqual(layout.grid.x + layout.grid.w)
      expect(slot.y + slot.label.h).toBeLessThanOrEqual(layout.grid.y + layout.grid.h)
      expect(slot.label.y).toBeGreaterThan(slot.y + slot.h - 1)
      expect(within(slot, SHEET_SIZE)).toBe(true)
    }
    const first = layout.parts[0]
    const second = layout.parts[1]
    expect(second.x).toBeGreaterThan(first.x + first.w - 1)
    const fourth = layout.parts[3]
    expect(fourth.y).toBeGreaterThan(first.y + first.h)
  })

  it('10 个部件切到 4 行，单个格子变矮', () => {
    const three = planGarmentSheet(9)
    const four = planGarmentSheet(10)
    expect(four.rows).toBe(4)
    expect(four.parts[0].h).toBeLessThan(three.parts[0].h)
  })

  it('超过 12 个只展示 12 个并记录溢出', () => {
    const layout = planGarmentSheet(15)
    expect(layout.parts).toHaveLength(MAX_SHEET_PARTS)
    expect(layout.overflow).toBe(3)
    expect(layout.footer.y + layout.footer.h).toBeLessThanOrEqual(SHEET_SIZE.height)
  })

  it('关闭配色与 BOM 后对应区块为 null', () => {
    const layout = planGarmentSheet(6, { ...DEFAULT_SHEET_OPTIONS, showColors: false, showBom: false })
    expect(layout.colors).toBeNull()
    expect(layout.bom).toBeNull()
    expect(layout.bomColumns).toHaveLength(0)
  })

  it('页面各区块不越过 A4 比例画布', () => {
    const layout = planGarmentSheet(12)
    expect(layout.width / layout.height).toBeCloseTo(1600 / 2263, 4)
    for (const key of ['header', 'cover', 'grid', 'footer'] as const) {
      expect(within(layout[key], SHEET_SIZE)).toBe(true)
    }
  })
})
