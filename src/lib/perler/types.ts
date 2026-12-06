/** 拼豆工具的公共类型与配置归一化；不依赖 DOM，可直接被 Node 测试引用。 */

export type PerlerPaletteId = 'essential24' | 'standard36' | 'rich48'

export type PerlerBeadSizeMm = 2.6 | 5

export type PerlerView = 'compare' | 'beads' | 'pattern'

export interface PerlerConfig {
  /** 输出网格边长，1:1 正方形，单位是豆子颗数 */
  grid: number
  paletteId: PerlerPaletteId
  /** 只影响成品尺寸展示，不参与取色 */
  beadSizeMm: PerlerBeadSizeMm
  /** 轻微提饱和/对比，抵消网格化后的发灰 */
  enhance: boolean
  /** Floyd–Steinberg 抖动；拼豆默认关闭，避免杂点 */
  dither: boolean
  /** 少于该数量的颜色并入最近色，避免为几颗豆买整包 */
  rareMergeMin: number
  /** 预览时是否画豆孔 */
  showBeadHoles: boolean
}

export const PERLER_GRID_MIN = 24
export const PERLER_GRID_MAX = 128
export const PERLER_GRID_PRESETS = [32, 50, 64, 80, 96] as const

export const DEFAULT_PERLER_CONFIG: PerlerConfig = {
  grid: 64,
  paletteId: 'standard36',
  beadSizeMm: 5,
  enhance: true,
  dither: false,
  rareMergeMin: 4,
  showBeadHoles: true,
}

export interface PaletteColor {
  /** 稳定的色号，同一色板内不随图片变化 */
  code: string
  name: string
  /** #RRGGBB */
  hex: string
}

export interface PerlerPalette {
  id: PerlerPaletteId
  label: string
  description: string
  colors: PaletteColor[]
}

export interface UsedColor extends PaletteColor {
  /** 在色板数组里的下标，渲染时直接查表 */
  index: number
  count: number
}

export interface PerlerResult {
  grid: number
  /** 长度 = grid²，值是色板下标 */
  cells: Uint8Array
  palette: PaletteColor[]
  /** 按用量降序，只包含实际用到的颜色 */
  used: UsedColor[]
  total: number
  sizeCm: number
  /** 按 29×29 标准底板估算的块数 */
  boardCount: number
}

export interface PerlerProjectSummary {
  colors: number
  beads: number
}

const PALETTE_IDS: PerlerPaletteId[] = ['essential24', 'standard36', 'rich48']

export function isPerlerPaletteId(value: unknown): value is PerlerPaletteId {
  return typeof value === 'string' && (PALETTE_IDS as string[]).includes(value)
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** 读取旧记录或用户输入时统一收口，坏字段回退默认值，不阻塞页面。 */
export function normalizePerlerConfig(raw: unknown): PerlerConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...DEFAULT_PERLER_CONFIG }
  const record = raw as Record<string, unknown>
  return {
    grid: clampInt(record.grid, PERLER_GRID_MIN, PERLER_GRID_MAX, DEFAULT_PERLER_CONFIG.grid),
    paletteId: isPerlerPaletteId(record.paletteId) ? record.paletteId : DEFAULT_PERLER_CONFIG.paletteId,
    beadSizeMm: record.beadSizeMm === 2.6 ? 2.6 : 5,
    enhance: typeof record.enhance === 'boolean' ? record.enhance : DEFAULT_PERLER_CONFIG.enhance,
    dither: typeof record.dither === 'boolean' ? record.dither : DEFAULT_PERLER_CONFIG.dither,
    rareMergeMin: clampInt(record.rareMergeMin, 0, 40, DEFAULT_PERLER_CONFIG.rareMergeMin),
    showBeadHoles:
      typeof record.showBeadHoles === 'boolean' ? record.showBeadHoles : DEFAULT_PERLER_CONFIG.showBeadHoles,
  }
}
