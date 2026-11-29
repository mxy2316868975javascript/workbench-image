/**
 * 双格页面的槽位与单张配图的默认参数化插画。
 * 坐标是整页绝对坐标。
 */
import type { DoodlePart } from '../../types'

export type ComicSlot = 'top' | 'bottom'

/** 单张配图的默认插画：小黑站在画面中下部。 */
export function buildSingleDoodleScene(): DoodlePart[] {
  return [
    { kind: 'xiaohei', x: 800, y: 650, s: 2.8, eyes: 'dot' },
    { kind: 'ground', y: 654, cx: 800, rx: 360, w: 4 },
  ]
}
