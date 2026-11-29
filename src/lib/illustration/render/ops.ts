/**
 * 绘制指令：纯函数生成，不依赖 Canvas，方便单测和预览/导出复用。
 * 坐标全部是成品画布像素。
 */
import type {
  AdhdCard,
  ComicPage,
  DoodlePart,
  IllustrationShot,
} from '../../types'
import {
  ADHD_LAYOUT,
  CLASSIC_LAYOUT,
  SINGLE_LAYOUT,
  adhdActionSize,
  classicCaptionSize,
} from './layout'
import {
  buildNaturalTextOp,
  charCount,
  trackedWidth,
  wrapByChars,
  type TextDrawOp,
} from './text'
import { buildDoodlePaths } from './doodles'
import { buildSingleDoodleScene, type ComicSlot } from './scene'

export interface RectOp {
  type: 'rect'
  x: number
  y: number
  w: number
  h: number
  fill?: string
  alpha?: number
  stroke?: string
  lineWidth?: number
}

export interface PathOp {
  type: 'path'
  d: string
  x?: number
  y?: number
  s?: number
  stroke?: string
  width?: number
  fill?: string
  fillOpacity?: number
  alpha?: number
  dx?: number
  dy?: number
}

export interface ImageOp {
  type: 'image'
  key: string
  x: number
  y: number
  w: number
  h: number
  fit: 'contain' | 'cover'
  /** 双格纸底融合：白色区域透出纸色（旧方案，保留兼容） */
  multiply?: boolean
  /** 抠掉 AI 图的纸底/白底，避免成品出现矩形接缝 */
  keyOutBackground?: boolean
  /** 抠底时使用的目标纸色 */
  paperColor?: string
}

export interface StampOp {
  type: 'stamp'
  x: number
  y: number
  width: number
  height: number
  rotate: number
  text: string
  color: string
  textSize: number
  fontFamily?: string
}

export type DrawOp = RectOp | PathOp | TextDrawOp | ImageOp | StampOp

function fontFamilyOf(fontFamily?: string): string {
  return fontFamily?.trim() || SINGLE_LAYOUT.fontFamily
}

function appendDoodlePart(ops: DrawOp[], part: DoodlePart, seed: number): void {
  const paths = buildDoodlePaths(part)
  for (const [index, path] of paths.entries()) {
    const wobble = ((seed * 7 + index * 13) % 5) / 5
    const dx = 0.5 + wobble * 0.7
    const dy = 0.4 + (1 - wobble) * 0.6
    ops.push({
      type: 'path',
      ...path,
      x: part.x ?? 0,
      y: part.y,
      s: part.s ?? 1,
      dx,
      dy,
      alpha: 0.26,
    })
    ops.push({ type: 'path', ...path, x: part.x ?? 0, y: part.y, s: part.s ?? 1 })
  }
}


export interface ClassicPageOptions {
  imageKeys?: Partial<Record<ComicSlot, string>>
}

/** 古风双格大字页：满幅两格 + 顶部居中粗黑大字，无框无标注。 */
export function buildClassicPageOps(page: ComicPage, options: ClassicPageOptions = {}): DrawOp[] {
  const ops: DrawOp[] = []
  for (const [index, slot] of (['top', 'bottom'] as const).entries()) {
    const y = index * CLASSIC_LAYOUT.panelHeight
    const key = options.imageKeys?.[slot]
    if (key) {
      ops.push({
        type: 'image',
        key,
        x: 0,
        y,
        w: CLASSIC_LAYOUT.width,
        h: CLASSIC_LAYOUT.panelHeight,
        fit: 'cover',
      })
    } else {
      // 缺图时留浅纸底，避免预览全白看不出分格
      ops.push({
        type: 'rect',
        x: 0,
        y,
        w: CLASSIC_LAYOUT.width,
        h: CLASSIC_LAYOUT.panelHeight,
        fill: '#F3EDE3',
      })
    }

    const caption = page[slot].line.trim()
    if (caption) {
      ops.push(
        buildNaturalTextOp({
          text: caption,
          x: CLASSIC_LAYOUT.caption.x,
          y: y + CLASSIC_LAYOUT.caption.y,
          size: classicCaptionSize(caption),
          weight: CLASSIC_LAYOUT.caption.weight,
          color: CLASSIC_LAYOUT.caption.color,
          fontFamily: CLASSIC_LAYOUT.fontFamily,
          align: 'center',
        }),
      )
    }
  }
  return ops
}

export interface AdhdCardOptions {
  /** 已解析到的图片 key（taskId:imageId:doneAt）；为空时纯排版 */
  imageKey?: string
  /** 当前第几张，从 1 开始 */
  index: number
  /** 总张数 */
  total: number
  fontFamily?: string
}

/** 圆角矩形路径：时间胶囊用，RectOp 不支持下圆角。 */
function roundRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const radius = Math.min(r, h / 2, w / 2)
  return [
    `M${x + radius},${y}`,
    `h${w - radius * 2}`,
    `a${radius},${radius} 0 0 1 ${radius},${radius}`,
    `v${h - radius * 2}`,
    `a${radius},${radius} 0 0 1 ${-radius},${radius}`,
    `h${-(w - radius * 2)}`,
    `a${radius},${radius} 0 0 1 ${-radius},${-radius}`,
    `v${-(h - radius * 2)}`,
    `a${radius},${radius} 0 0 1 ${radius},${-radius}`,
    'Z',
  ].join(' ')
}

/** 单行截断：超长要点直接收尾，不换行破坏行高。 */
function clipLine(text: string, maxChars: number): string {
  const chars = Array.from(text.trim())
  if (chars.length <= maxChars) return chars.join('')
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join('')}…`
}

/**
 * ADHD 行动卡：进度页眉 → 下一步行动 → 时间胶囊 → 编号要点 → 可选插画 → 完成标志。
 * 一条信息一个层级，页面上不出现装饰性元素。
 */
export function buildAdhdCardOps(card: AdhdCard, options: AdhdCardOptions): DrawOp[] {
  const fontFamily = fontFamilyOf(options.fontFamily)
  const L = ADHD_LAYOUT
  const ops: DrawOp[] = [
    { type: 'rect', x: 0, y: 0, w: L.width, h: L.height, fill: L.paper },
  ]

  // 页眉：进度条让读者每页都知道还剩几步
  const total = Math.max(1, options.total)
  const segW = (L.header.barW - L.header.gap * (total - 1)) / total
  for (let index = 0; index < total; index += 1) {
    ops.push({
      type: 'rect',
      x: L.padding + index * (segW + L.header.gap),
      y: L.header.y,
      w: segW,
      h: L.header.barH,
      fill: index < options.index ? L.accent : '#E6E6E6',
    })
  }
  ops.push(
    buildNaturalTextOp({
      text: `${options.index} / ${total}`,
      x: L.width - L.padding,
      y: L.header.y - L.header.counterSize * 0.55,
      size: L.header.counterSize,
      weight: 800,
      color: L.ink,
      fontFamily,
      align: 'right',
    }),
  )

  // 标题：第一行永远是下一步动作，最多两行
  const action = card.action.trim() || '先写下第一步'
  const actionSize = adhdActionSize(action)
  const actionLines = wrapByChars(
    action,
    Math.floor((L.width - L.padding * 2) / actionSize),
    L.action.maxLines,
  )
  actionLines.forEach((line, index) => {
    ops.push(
      buildNaturalTextOp({
        text: line,
        x: L.action.x,
        y: L.action.y + index * L.action.lineHeight,
        size: actionSize,
        weight: L.action.weight,
        color: L.ink,
        fontFamily,
      }),
    )
  })

  // 时间胶囊：必须是可执行的具体分钟数
  const timeText = card.timeEstimate.trim()
  if (timeText) {
    const timeW = trackedWidth(timeText, L.time.size, 0) + L.time.paddingX * 2
    ops.push({
      type: 'path',
      d: roundRectPath(L.time.x, L.time.y, timeW, L.time.h, L.time.radius),
      fill: L.ink,
    })
    ops.push(
      buildNaturalTextOp({
        text: timeText,
        x: L.time.x + L.time.paddingX,
        y: L.time.y + (L.time.h - L.time.size) / 2,
        size: L.time.size,
        weight: 600,
        color: '#FFFFFF',
        fontFamily,
      }),
    )
  }

  // 要点：最多 5 条，每条一个动作或一个判断
  const bulletMaxChars = Math.floor((L.art.x - L.padding - 32) / L.bullets.size)
  card.bullets.slice(0, L.bullets.max).forEach((bullet, index) => {
    const y = L.bullets.y + index * L.bullets.lineHeight
    ops.push({
      type: 'rect',
      x: L.bullets.x,
      y: y + L.bullets.size * 0.36,
      w: L.bullets.marker,
      h: L.bullets.marker,
      fill: L.accent,
    })
    ops.push(
      buildNaturalTextOp({
        text: clipLine(bullet, bulletMaxChars),
        x: L.bullets.x + L.bullets.marker + L.bullets.markerGap,
        y,
        size: L.bullets.size,
        weight: 400,
        color: L.ink,
        fontFamily,
      }),
    )
  })

  // 可选插画：只占右下角，不抢文字注意力
  if (options.imageKey) {
    ops.push({
      type: 'image',
      key: options.imageKey,
      x: L.art.x,
      y: L.art.y,
      w: L.art.w,
      h: L.art.h,
      fit: 'cover',
      keyOutBackground: true,
      paperColor: L.paper,
    })
  }

  // 完成标志：做完这步能得到什么
  ops.push({
    type: 'rect',
    x: L.padding,
    y: L.done.ruleY,
    w: L.width - L.padding * 2,
    h: 2,
    fill: '#E6E6E6',
  })
  const done = card.done.trim()
  ops.push(
    buildNaturalTextOp({
      text: '✓ 完成后：',
      x: L.done.x,
      y: L.done.y,
      size: L.done.accentSize,
      weight: 600,
      color: L.muted,
      fontFamily,
    }),
  )
  if (done) {
    ops.push(
      buildNaturalTextOp({
        text: clipLine(done, L.done.maxChars),
        x: L.done.x,
        y: L.done.y + 44,
        size: L.done.size,
        weight: 800,
        color: L.ink,
        fontFamily,
      }),
    )
  }

  ops.push(
    buildNaturalTextOp({
      text: `一次只做一步 · ${options.index} / ${total}`,
      x: L.footer.x,
      y: L.footer.y,
      size: L.footer.size,
      weight: 400,
      color: L.footer.color,
      fontFamily,
    }),
  )

  return ops
}

export interface SinglePageOptions {
  imageKey?: string
  fontFamily?: string
  footer?: string
}

/** 单张正文配图：白底 → 插画 → 分隔线 → 标题/核心观点/标注。 */
export function buildSinglePageOps(
  shot: Pick<IllustrationShot, 'theme' | 'coreIdea' | 'labels'>,
  options: SinglePageOptions = {},
): DrawOp[] {
  const fontFamily = fontFamilyOf(options.fontFamily)
  const layout = SINGLE_LAYOUT
  const ops: DrawOp[] = [
    { type: 'rect', x: 0, y: 0, w: layout.width, h: layout.height, fill: layout.paper },
  ]

  if (options.imageKey) {
    ops.push({
      type: 'image',
      key: options.imageKey,
      x: layout.art.x,
      y: layout.art.y,
      w: layout.art.w,
      h: layout.art.h,
      fit: 'contain',
      keyOutBackground: true,
      paperColor: layout.paper,
    })
  } else {
    buildSingleDoodleScene().forEach((part, index) => appendDoodlePart(ops, part, index + 101))
  }

  ops.push({ type: 'rect', x: layout.padding, y: layout.dividerY, w: layout.width - layout.padding * 2, h: 1, fill: layout.divider })
  ops.push(
    buildNaturalTextOp({
      text: shot.theme,
      x: layout.title.x,
      y: layout.title.y,
      size: layout.title.size,
      weight: layout.title.weight,
      color: layout.text,
      fontFamily,
    }),
  )
  const coreLines = wrapByChars(shot.coreIdea, layout.coreIdea.maxChars, layout.coreIdea.maxLines)
  coreLines.forEach((line, index) => {
    ops.push(
      buildNaturalTextOp({
        text: line,
        x: layout.coreIdea.x,
        y: layout.coreIdea.y + index * layout.coreIdea.lineHeight,
        size: layout.coreIdea.size,
        color: layout.text,
        fontFamily,
      }),
    )
  })
  if (shot.labels.length > 0) {
    ops.push(
      buildNaturalTextOp({
        text: shot.labels.map((label) => `· ${label}`).join('  '),
        x: layout.labels.x,
        y: layout.labels.y,
        size: layout.labels.size,
        color: layout.muted,
        fontFamily,
      }),
    )
  }
  ops.push(
    buildNaturalTextOp({
      text: options.footer?.trim() || '正文配图',
      x: layout.footer.x,
      y: layout.footer.y,
      size: layout.footer.size,
      color: layout.footer.color,
      fontFamily,
    }),
  )
  return ops
}

export interface OutputWarning {
  level: 'blocker' | 'warn'
  message: string
}

/** 单张页面校验：标题长度、正文行数、标注长度。 */
export function validateSinglePage(
  shot: Pick<IllustrationShot, 'theme' | 'coreIdea' | 'labels'>,
): OutputWarning[] {
  const warnings: OutputWarning[] = []
  if (charCount(shot.theme) > SINGLE_LAYOUT.title.maxChars) {
    warnings.push({ level: 'warn', message: `标题 ${charCount(shot.theme)} 字，可能超出标题区` })
  }
  if (charCount(shot.coreIdea) > SINGLE_LAYOUT.coreIdea.maxChars * SINGLE_LAYOUT.coreIdea.maxLines) {
    warnings.push({ level: 'warn', message: '核心观点超过两行，导出时会截断' })
  }
  const labelsLength = shot.labels.join('  ').length
  if (labelsLength > SINGLE_LAYOUT.labels.maxChars) {
    warnings.push({ level: 'warn', message: '标注总长度偏长，可能超出底部文案区' })
  }
  return warnings
}
