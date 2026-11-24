import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MARGIN,
  STACK_GAP,
  STACK_GAP_MIN,
  clampPosition,
  defaultPosition,
  isDragGesture,
  parseStoredPosition,
  resolveLabelSide,
  resolveStackDirection,
  stackGap,
  verticalOffsets,
} from './geometry'

const VIEWPORT = { width: 1200, height: 900 }
const SIZE = 56
const ITEM = 44

describe('floating/geometry', () => {
  describe('clampPosition', () => {
    it('保持视口内的位置不变', () => {
      expect(clampPosition({ x: 500, y: 400 }, VIEWPORT, SIZE)).toEqual({ x: 500, y: 400 })
    })

    it('把越界位置收回四边', () => {
      expect(clampPosition({ x: -50, y: -20 }, VIEWPORT, SIZE)).toEqual({
        x: DEFAULT_MARGIN,
        y: DEFAULT_MARGIN,
      })
      expect(clampPosition({ x: 2000, y: 2000 }, VIEWPORT, SIZE)).toEqual({
        x: VIEWPORT.width - SIZE - DEFAULT_MARGIN,
        y: VIEWPORT.height - SIZE - DEFAULT_MARGIN,
      })
    })

    it('视口小于按钮时贴左上角', () => {
      expect(clampPosition({ x: 50, y: 50 }, { width: 40, height: 40 }, SIZE)).toEqual({ x: 0, y: 0 })
    })
  })

  describe('defaultPosition', () => {
    it('落在右下角且完整可见', () => {
      const position = defaultPosition(VIEWPORT, SIZE)
      expect(position.x).toBe(VIEWPORT.width - SIZE - 24)
      expect(position.y).toBe(VIEWPORT.height - SIZE - 96)
      expect(position.x + SIZE).toBeLessThanOrEqual(VIEWPORT.width)
      expect(position.y + SIZE).toBeLessThanOrEqual(VIEWPORT.height)
    })

    it('小视口下不会超出边界', () => {
      const position = defaultPosition({ width: 200, height: 200 }, SIZE)
      expect(position.x).toBeGreaterThanOrEqual(DEFAULT_MARGIN)
      expect(position.y).toBeGreaterThanOrEqual(DEFAULT_MARGIN)
      expect(position.x + SIZE).toBeLessThanOrEqual(200)
      expect(position.y + SIZE).toBeLessThanOrEqual(200)
    })
  })

  describe('isDragGesture', () => {
    it('阈值内视为点击', () => {
      expect(isDragGesture({ x: 0, y: 0 }, { x: 2, y: 2 }, 5)).toBe(false)
    })

    it('达到阈值视为拖拽', () => {
      expect(isDragGesture({ x: 0, y: 0 }, { x: 3, y: 4 }, 5)).toBe(true)
      expect(isDragGesture({ x: 0, y: 0 }, { x: 10, y: 0 }, 5)).toBe(true)
    })
  })

  describe('resolveStackDirection', () => {
    it('默认右下角向上展开', () => {
      const position = defaultPosition(VIEWPORT, SIZE)
      expect(resolveStackDirection(position, SIZE, VIEWPORT)).toBe(-1)
    })

    it('靠近顶部时向下展开', () => {
      expect(resolveStackDirection({ x: 500, y: 8 }, SIZE, VIEWPORT)).toBe(1)
    })

    it('上下空间相等时向下', () => {
      const viewport = { width: 1200, height: 200 }
      // FAB 顶部 72、底部 128，上下可用空间都是 72
      expect(resolveStackDirection({ x: 500, y: 72 }, SIZE, viewport)).toBe(1)
    })
  })

  describe('resolveLabelSide', () => {
    it('右半屏标签放在左侧', () => {
      expect(resolveLabelSide({ x: 1100, y: 400 }, VIEWPORT)).toBe(-1)
    })

    it('左半屏标签放在右侧', () => {
      expect(resolveLabelSide({ x: 100, y: 400 }, VIEWPORT)).toBe(1)
    })

    it('中心线归右侧', () => {
      expect(resolveLabelSide({ x: 600, y: 400 }, VIEWPORT)).toBe(1)
    })
  })

  describe('verticalOffsets', () => {
    it('向上展开时第一项最近、间距正确', () => {
      const offsets = verticalOffsets(3, -1, ITEM, STACK_GAP, SIZE)
      expect(offsets).toHaveLength(3)
      expect(offsets[0]).toEqual({ x: 0, y: -62 })
      expect(offsets[1]).toEqual({ x: 0, y: -118 })
      expect(offsets[2]).toEqual({ x: 0, y: -174 })
      expect(offsets[1].y - offsets[0].y).toBe(-(ITEM + STACK_GAP))
    })

    it('向下展开时偏移为正且 x 为 0', () => {
      for (const offset of verticalOffsets(3, 1, ITEM, STACK_GAP, SIZE)) {
        expect(offset.y).toBeGreaterThan(0)
        expect(offset.x).toBe(0)
      }
    })

    it('数量为 0 时返回空数组', () => {
      expect(verticalOffsets(0, -1, ITEM, STACK_GAP, SIZE)).toEqual([])
    })
  })

  describe('stackGap', () => {
    it('空间充足时使用期望间距', () => {
      expect(stackGap(588, 3, ITEM, SIZE)).toBe(STACK_GAP)
    })

    it('空间不足时按可用高度收缩', () => {
      const gap = stackGap(180, 3, ITEM, SIZE)
      expect(gap).toBeGreaterThanOrEqual(STACK_GAP_MIN)
      expect(gap).toBeLessThan(STACK_GAP)
      expect(gap).toBeCloseTo((180 - SIZE / 2 - 3 * ITEM) / 3)
    })

    it('极限空间回落到最小间距', () => {
      expect(stackGap(150, 3, ITEM, SIZE)).toBe(STACK_GAP_MIN)
    })

    it('数量为 0 时返回期望间距', () => {
      expect(stackGap(0, 0, ITEM, SIZE)).toBe(STACK_GAP)
    })
  })

  describe('parseStoredPosition', () => {
    it('解析合法位置', () => {
      expect(parseStoredPosition('{"x":12,"y":34}')).toEqual({ x: 12, y: 34 })
    })

    it('空值、非法 JSON、缺字段、NaN 都返回 null', () => {
      expect(parseStoredPosition(null)).toBeNull()
      expect(parseStoredPosition('')).toBeNull()
      expect(parseStoredPosition('not-json')).toBeNull()
      expect(parseStoredPosition('{"x":12}')).toBeNull()
      expect(parseStoredPosition('{"x":"12","y":34}')).toBeNull()
      expect(parseStoredPosition('{"x":null,"y":34}')).toBeNull()
    })
  })
})
