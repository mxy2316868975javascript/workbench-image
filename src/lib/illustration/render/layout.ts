/**
 * 成品母版版式。
 *
 * 单张配图：1600×900，标题 + 16:9 插画 + 核心观点/标注。
 * 古风双格：1080×1440，上下两格满幅、顶部粗黑大字。
 * ADHD 卡片：1080×1440，进度页眉 + 行动标题 + 时间胶囊 + 最多 5 条要点 + 完成标志。
 */

export const SINGLE_LAYOUT = {
  width: 1600,
  height: 900,
  paper: '#FFFFFF',
  text: '#171512',
  muted: '#8A8178',
  ink: '#2E2823',
  divider: '#E8E2DA',
  accent: '#B0513F',
  fontFamily:
    '"Hiragino Sans GB","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif',
  padding: 80,
  title: { x: 80, y: 46, size: 46, weight: 600, tracking: -0.02, maxChars: 22 },
  art: { x: 80, y: 108, w: 1440, h: 560 },
  dividerY: 684,
  coreIdea: { x: 80, y: 706, size: 30, tracking: 0, maxChars: 34, maxLines: 2, lineHeight: 40 },
  labels: { x: 80, y: 802, size: 24, tracking: 0, maxChars: 44 },
  footer: { x: 80, y: 852, size: 18, tracking: 0.06, color: '#8A8178' },
} as const

/**
 * 古风双格大字：1080×1440，上下两格满幅、无框无分隔；
 * 每格顶部居中一句粗黑大字，插画铺满整格。
 */
export const CLASSIC_LAYOUT = {
  width: 1080,
  height: 1440,
  panelHeight: 720,
  fontFamily:
    '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif',
  caption: {
    x: 540,
    y: 36,
    color: '#111111',
    weight: 800,
    /** 按字数降档：短句用大字号，长句自动收小 */
    shortSize: 72,
    mediumSize: 64,
    longSize: 56,
    shortMax: 8,
    mediumMax: 11,
  },
} as const

/**
 * ADHD 行动卡：1080×1440。
 * 一条信息一个层级，最高对比，无装饰性渐变；插画只占右下角小区域。
 */
export const ADHD_LAYOUT = {
  width: 1080,
  height: 1440,
  paper: '#FFFFFF',
  ink: '#111111',
  muted: '#8A8A8A',
  accent: '#F5C518',
  accentInk: '#111111',
  rule: '#111111',
  fontFamily:
    '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif',
  padding: 80,
  /** 页眉：5 段进度条 + 「3 / 5」 */
  header: { y: 72, barW: 360, barH: 16, gap: 8, counterSize: 56, counterRight: 80 },
  /** 行动标题：最多 2 行，超过 16 字降档 */
  action: { x: 80, y: 208, size: 84, smallSize: 68, weight: 800, lineHeight: 104, maxLines: 2 },
  /** 时间胶囊：黑底白字，宽度按文字自适应 */
  time: { x: 80, y: 420, h: 64, paddingX: 28, size: 40, radius: 32 },
  /** 要点：编号方块 + 文字，最多 5 条 */
  bullets: { x: 80, y: 556, size: 32, lineHeight: 62, marker: 12, markerGap: 22, max: 5 },
  /** 可选插画区域：放在文字右侧下方，不抢主标题 */
  art: { x: 700, y: 540, w: 300, h: 300 },
  /** 完成标志：虚线 + 「✓ 完成后：」 */
  done: { x: 80, y: 1300, ruleY: 1252, size: 36, accentSize: 32, maxChars: 20 },
  footer: { x: 80, y: 1384, size: 16, color: '#8A8A8A' },
} as const

export function classicCaptionSize(text: string): number {
  const chars = Array.from(text.trim()).length
  if (chars <= CLASSIC_LAYOUT.caption.shortMax) return CLASSIC_LAYOUT.caption.shortSize
  if (chars <= CLASSIC_LAYOUT.caption.mediumMax) return CLASSIC_LAYOUT.caption.mediumSize
  return CLASSIC_LAYOUT.caption.longSize
}

/** 行动标题按字数降档：超过 16 字自动收小，不换第三行。 */
export function adhdActionSize(text: string): number {
  return Array.from(text.trim()).length > 16
    ? ADHD_LAYOUT.action.smallSize
    : ADHD_LAYOUT.action.size
}

export type SingleLayout = typeof SINGLE_LAYOUT
