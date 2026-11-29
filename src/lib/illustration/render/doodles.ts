/**
 * 参数化线稿零件：xhs-kit/doodles.py 的 TypeScript 移植。
 *
 * 坐标基准：局部地面 y=0，主体朝负 y；DoodlePart 的 x/y 是整页绝对坐标，
 * y 表示落地点。所有路径只用 SVG path 字符串，paint 层用 Path2D 绘制。
 */
import type { DoodlePart } from '../../types'

export const DOODLE_INK = '#2E2823'
export const DOODLE_ACCENT = '#B0513F'
export const DOODLE_MUTED = '#A2978C'

export interface DoodlePath {
  d: string
  stroke?: string
  width?: number
  fill?: string
  fillOpacity?: number
}

function n(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return String(Math.round(value * 1000) / 1000)
}

function line(d: string, width = 5, color = DOODLE_INK): DoodlePath {
  return { d, stroke: color, width }
}

function fill(d: string, color: string, opacity = 0.9): DoodlePath {
  return { d, fill: color, fillOpacity: opacity, stroke: color, width: 3 }
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return [
    `M${n(cx - rx)},${n(cy)}`,
    `A${n(rx)},${n(ry)} 0 1,0 ${n(cx + rx)},${n(cy)}`,
    `A${n(rx)},${n(ry)} 0 1,0 ${n(cx - rx)},${n(cy)}`,
    'Z',
  ].join(' ')
}

function circlePath(cx: number, cy: number, r: number): string {
  return ellipsePath(cx, cy, r, r)
}

/** 内置小黑：黑色实心小怪物、白点眼、细腿。 */
function xiaohei(part: DoodlePart): DoodlePath[] {
  const eyes = part.eyes ?? 'dot'
  const arm = part.arm ?? 'down'
  const paths: DoodlePath[] = []
  // 略微不规则的黑豆身体，实心
  paths.push({
    d: 'M-44,0 C-54,-42 -50,-96 -30,-118 C-12,-136 20,-132 36,-112 C52,-92 50,-42 38,0 Z',
    fill: DOODLE_INK,
    fillOpacity: 1,
    stroke: DOODLE_INK,
    width: 4,
  })
  if (eyes === 'closed') {
    paths.push(line('M-22,-78 q9,-8 18,0', 4.5, '#FFFFFF'))
    paths.push(line('M8,-78 q9,-8 18,0', 4.5, '#FFFFFF'))
  } else if (eyes === 'wide') {
    paths.push({ ...line(circlePath(-14, -80, 9), 4, '#FFFFFF'), fill: '#FFFFFF', fillOpacity: 0.12 })
    paths.push({ ...line(circlePath(20, -80, 9), 4, '#FFFFFF'), fill: '#FFFFFF', fillOpacity: 0.12 })
    paths.push({ d: circlePath(-14, -80, 3.5), fill: '#FFFFFF', fillOpacity: 1, stroke: '#FFFFFF', width: 1 })
    paths.push({ d: circlePath(20, -80, 3.5), fill: '#FFFFFF', fillOpacity: 1, stroke: '#FFFFFF', width: 1 })
  } else {
    paths.push({ d: circlePath(-14, -80, 6), fill: '#FFFFFF', fillOpacity: 1, stroke: '#FFFFFF', width: 1 })
    paths.push({ d: circlePath(20, -80, 6), fill: '#FFFFFF', fillOpacity: 1, stroke: '#FFFFFF', width: 1 })
  }
  // 细腿：从黑色身体底部伸出，避免只剩两个点
  paths.push(line('M-22,0 q-2,6 -6,11', 4))
  paths.push(line('M22,0 q2,6 6,11', 4))
  // 细手臂：终点落在黑色身体外，白底上可见
  if (arm === 'up') paths.push(line('M-44,-92 q-30,-18 -28,-52', 4))
  else if (arm === 'front') paths.push(line('M-44,-88 q-30,10 -38,-2', 4))
  else paths.push(line('M-44,-86 q-26,20 -30,48', 4))
  return paths
}

function cat(part: DoodlePart): DoodlePath[] {
  const eyes = part.eyes ?? 'dot'
  const scarf = part.scarf !== false
  const arm = part.arm ?? 'down'
  const tail = part.tail ?? 'curl'
  const mouth = part.mouth !== false
  const paths: DoodlePath[] = []
  if (tail === 'curl') paths.push(line('M40,-34 q66,6 52,-56 q-8,-30 -34,-24', 5))
  else paths.push(line('M40,-30 q58,20 40,64', 5))
  paths.push(line(ellipsePath(0, -48, 45, 45), 5))
  paths.push(line('M-27,-4 q13,-9 27,-1', 4.5))
  paths.push(line('M0,-3 q14,-8 27,1', 4.5))
  if (arm === 'up') paths.push(line('M-40,-64 q-30,-18 -26,-52', 4.5))
  else if (arm === 'front') paths.push(line('M-40,-58 q-26,10 -34,-2', 4.5))
  else paths.push(line('M-42,-56 q-12,22 -10,38', 4.5))
  paths.push(line('M-38,-158 L-44,-200 L-6,-176', 5))
  paths.push(line('M38,-158 L44,-200 L6,-176', 5))
  paths.push(line(circlePath(0, -128, 50), 5))
  if (eyes === 'dot') {
    paths.push({ d: circlePath(-18, -134, 5), fill: DOODLE_INK, fillOpacity: 1, stroke: DOODLE_INK, width: 1 })
    paths.push({ d: circlePath(18, -134, 5), fill: DOODLE_INK, fillOpacity: 1, stroke: DOODLE_INK, width: 1 })
  } else if (eyes === 'closed') {
    paths.push(line('M-26,-132 q8,-7 16,0', 4.5))
    paths.push(line('M10,-132 q8,-7 16,0', 4.5))
  } else {
    paths.push(line(circlePath(-18, -135, 8), 4))
    paths.push(line(circlePath(18, -135, 8), 4))
    paths.push({ d: circlePath(-18, -135, 3), fill: DOODLE_INK, fillOpacity: 1, stroke: DOODLE_INK, width: 1 })
    paths.push({ d: circlePath(18, -135, 3), fill: DOODLE_INK, fillOpacity: 1, stroke: DOODLE_INK, width: 1 })
  }
  paths.push(line('M-5,-112 q5,5 10,0', 3.6))
  if (mouth) {
    paths.push(line('M0,-108 v6', 3.4))
    paths.push(line('M0,-102 q-6,7 -11,2', 3.4))
    paths.push(line('M0,-102 q6,7 11,2', 3.4))
  }
  paths.push(line('M-48,-120 q-16,-4 -26,-10', 3, DOODLE_MUTED))
  paths.push(line('M48,-120 q16,-4 26,-10', 3, DOODLE_MUTED))
  if (scarf) {
    paths.push(fill('M-42,-92 q42,16 84,0 l-6,17 q-36,13 -72,0 z', DOODLE_ACCENT))
    paths.push(fill('M22,-80 q16,10 12,30 q-12,6 -20,-6', DOODLE_ACCENT))
  }
  return paths
}

function catLying(): DoodlePath[] {
  return [
    line('M-96,-30 q-6,-46 40,-52 q52,-8 96,4 q34,8 30,44', 5),
    line('M-96,-30 q60,14 166,0', 4),
    line('M-70,-146 L-78,-186 L-38,-166', 5),
    line('M98,-140 L112,-178 L70,-166', 5),
    line('M-52,-64 q-10,-58 32,-64 q44,-6 50,44 q4,34 -34,38 q-40,4 -48,-18 z', 5),
    line('M-26,-104 q7,-7 14,0', 4.5),
    line('M8,-104 q7,-7 14,0', 4.5),
    line('M-2,-84 q6,4 11,0', 3.4),
    line('M-60,-88 q-16,-2 -26,-8', 3, DOODLE_MUTED),
    line('M56,-88 q16,-2 26,-8', 3, DOODLE_MUTED),
    fill('M-40,-58 q44,12 84,0 l-4,14 q-38,10 -76,0 z', DOODLE_ACCENT),
  ]
}

function calendar(part: DoodlePart): DoodlePath[] {
  const paths: DoodlePath[] = [
    line('M-70,0 H70 V-150 H-70 Z', 5),
    line('M-70,-118 H70', 4),
    line('M-34,-150 v-16', 4),
    line('M34,-150 v-16', 4),
  ]
  for (let i = 0; i < 3; i++) paths.push(line(`M-52,${-96 + i * 34} H52`, 3.2, DOODLE_MUTED))
  if (part.mark !== false) {
    paths.push(line(circlePath(30, -24, 12), 4, DOODLE_ACCENT))
  }
  return paths
}

function clock(): DoodlePath[] {
  return [
    line(circlePath(0, -46, 40), 5),
    line('M-30,-80 q-6,-24 14,-30', 4),
    line('M30,-80 q6,-24 -14,-30', 4),
    line('M-24,-10 l-10,14', 4),
    line('M24,-10 l10,14', 4),
    line('M0,-46 v-24', 4),
    line('M0,-46 l18,8', 4),
  ]
}

function door(): DoodlePath[] {
  return [
    line('M-95,0 V-300 H95 V0', 5),
    line('M-70,-24 V-272 H70 V-24', 4),
    { d: circlePath(52, -140, 6), fill: DOODLE_INK, fillOpacity: 1, stroke: DOODLE_INK, width: 1 },
  ]
}

function chair(): DoodlePath[] {
  return [
    line('M-40,-160 q0,-10 10,-10 h60 q10,0 10,10 v70 h-80 z', 5),
    line('M-46,-90 h92', 5),
    line('M-40,-90 l-6,90', 5),
    line('M40,-90 l6,90', 5),
    line('M-34,-90 l-4,90', 4),
    line('M34,-90 l4,90', 4),
  ]
}

function bed(): DoodlePath[] {
  return [
    line('M-200,-120 q0,-12 12,-12 h380 q12,0 12,12 v120 h-404 z', 5),
    line('M-200,-120 q0,-90 12,-90 h60 q12,0 12,90', 5),
    line('M-150,-14 q120,26 300,4', 4),
    line('M-200,-60 h404', 4, DOODLE_MUTED),
  ]
}

function table(): DoodlePath[] {
  return [
    line('M-90,-96 h180', 5),
    line('M-80,-96 v-8 h160 v8', 4),
    line('M-72,-96 l-10,96', 5),
    line('M72,-96 l10,96', 5),
  ]
}

function cup(part: DoodlePart): DoodlePath[] {
  const paths: DoodlePath[] = [
    line('M-18,-36 h36 l-5,36 h-26 z', 4.5),
    line('M18,-28 q14,4 0,18', 4),
    line('M-14,-36 q14,6 28,0', 3.6),
  ]
  if (part.steam !== false) {
    paths.push(line('M-8,-44 q6,-10 0,-18', 3, DOODLE_MUTED))
    paths.push(line('M8,-44 q-6,-10 0,-18', 3, DOODLE_MUTED))
  }
  return paths
}

function yarn(): DoodlePath[] {
  return [
    line(circlePath(0, -46, 46), 5),
    line('M-44,-30 q34,26 84,4', 3.6),
    line('M-40,-60 q40,20 78,-12', 3.6),
    line('M-30,-84 q34,26 60,10', 3.6),
    line('M34,-16 q40,10 52,-16 q6,-16 -10,-18', 3.6),
  ]
}

function bubble(part: DoodlePart): DoodlePath[] {
  const paths: DoodlePath[] = [
    line(
      'M-90,-40 q-18,-70 60,-76 q110,-8 118,54 q6,54 -76,58 q-22,2 -34,22 q-8,10 -14,2 q-6,-10 2,-22',
      4.5,
    ),
  ]
  if (part.empty === false) {
    const dots = Math.max(1, Math.min(5, Math.round(part.dots ?? 3)))
    for (let index = 0; index < dots; index++) {
      paths.push({
        d: circlePath(-24 + index * 24, -34, 5),
        fill: DOODLE_INK,
        fillOpacity: 1,
        stroke: DOODLE_INK,
        width: 1,
      })
    }
  }
  return paths
}

function box(): DoodlePath[] {
  return [
    line('M-56,0 V-84 H56 V0 Z', 5),
    line('M-56,-96 H56', 5),
    line('M-26,-70 H26', 4),
  ]
}

function windowFrame(): DoodlePath[] {
  return [
    line('M-90,0 V-170 H90 V0 Z', 5),
    line('M0,-170 V0', 4),
    line('M-90,-85 H90', 4),
    line('M-90,-18 H90', 4),
  ]
}

function cloud(): DoodlePath[] {
  return [
    line(
      'M-56,0 q-24,-2 -24,-22 q0,-22 24,-24 q4,-24 32,-24 q26,0 30,24 q26,2 24,24 q-2,22 -26,22 z',
      4,
      DOODLE_MUTED,
    ),
  ]
}

function paperSheet(): DoodlePath[] {
  return [
    line('M-40,0 V-56 H40 V0 Z', 4.5),
    line('M-26,-44 H26', 3.2, DOODLE_MUTED),
    line('M-26,-32 H26', 3.2, DOODLE_MUTED),
    line('M-26,-20 H6', 3.2, DOODLE_MUTED),
  ]
}

/** 零件局部路径；ground/paper/img 由 upper 层单独处理。 */
export function buildDoodlePaths(part: DoodlePart): DoodlePath[] {
  switch (part.kind) {
    case 'xiaohei':
      return xiaohei(part)
    case 'cat':
      return cat(part)
    case 'cat_lying':
      return catLying()
    case 'calendar':
      return calendar(part)
    case 'clock':
      return clock()
    case 'door':
      return door()
    case 'chair':
      return chair()
    case 'bed':
      return bed()
    case 'table':
      return table()
    case 'cup':
      return cup(part)
    case 'yarn':
      return yarn()
    case 'bubble':
      return bubble(part)
    case 'box':
      return box()
    case 'window':
      return windowFrame()
    case 'cloud':
      return cloud()
    case 'paper':
      return paperSheet()
    case 'ground':
      return [
        line(
          `M${n((part.cx ?? 540) - (part.rx ?? 400))},${n(part.y)} q${n(part.rx ?? 400)},-14 ${n(
            2 * (part.rx ?? 400),
          )},0`,
          part.w ?? 4,
          DOODLE_MUTED,
        ),
      ]
    default:
      return []
  }
}

export const DOODLE_KINDS = [
  'xiaohei',
  'cat',
  'cat_lying',
  'calendar',
  'clock',
  'door',
  'chair',
  'bed',
  'table',
  'cup',
  'yarn',
  'bubble',
  'box',
  'window',
  'cloud',
  'ground',
  'paper',
] as const

export type DoodleKind = (typeof DOODLE_KINDS)[number]

export function isDoodleKind(value: string): value is DoodleKind {
  return (DOODLE_KINDS as readonly string[]).includes(value)
}
