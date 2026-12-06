/**
 * 拼豆色板：常见拼豆色的近似值，用于本地取色和采购清单。
 * 色号在色板内固定，不随图片内容变化；不同品牌的实际色号请以商家色卡为准。
 */
import type { PaletteColor, PerlerPalette, PerlerPaletteId } from './types.ts'

const MASTER: PaletteColor[] = [
  { code: 'P01', name: '黑色', hex: '#141414' },
  { code: 'P02', name: '白色', hex: '#FFFFFF' },
  { code: 'P03', name: '米白', hex: '#F7EFD9' },
  { code: 'P04', name: '浅灰', hex: '#D6D7D8' },
  { code: 'P05', name: '中灰', hex: '#9AA0A6' },
  { code: 'P06', name: '深灰', hex: '#555B63' },
  { code: 'P07', name: '石墨', hex: '#2E3338' },
  { code: 'P08', name: '正红', hex: '#D62F2F' },
  { code: 'P09', name: '深红', hex: '#8C1B21' },
  { code: 'P10', name: '朱红', hex: '#F04A3C' },
  { code: 'P11', name: '玫红', hex: '#D6357E' },
  { code: 'P12', name: '粉色', hex: '#F58FBF' },
  { code: 'P13', name: '浅粉', hex: '#F9C3D8' },
  { code: 'P14', name: '橙色', hex: '#F07C22' },
  { code: 'P15', name: '浅橙', hex: '#F8A94E' },
  { code: 'P16', name: '杏色', hex: '#F6C58E' },
  { code: 'P17', name: '亮黄', hex: '#FFD23F' },
  { code: 'P18', name: '金黄', hex: '#E7B23C' },
  { code: 'P19', name: '柠檬黄', hex: '#FFF07A' },
  { code: 'P20', name: '草绿', hex: '#93D24F' },
  { code: 'P21', name: '荧光绿', hex: '#7DFF4F' },
  { code: 'P22', name: '绿色', hex: '#38A33E' },
  { code: 'P23', name: '深绿', hex: '#176A2C' },
  { code: 'P24', name: '墨绿', hex: '#0A3D1D' },
  { code: 'P25', name: '青绿', hex: '#199C8B' },
  { code: 'P26', name: '浅蓝', hex: '#8FD3F0' },
  { code: 'P27', name: '天蓝', hex: '#4FA9E8' },
  { code: 'P28', name: '蓝色', hex: '#2563C4' },
  { code: 'P29', name: '藏蓝', hex: '#12305E' },
  { code: 'P30', name: '紫色', hex: '#6F42A8' },
  { code: 'P31', name: '浅紫', hex: '#C3A6E0' },
  { code: 'P32', name: '深紫', hex: '#4A2A78' },
  { code: 'P33', name: '深棕', hex: '#33200F' },
  { code: 'P34', name: '棕色', hex: '#6B4526' },
  { code: 'P35', name: '浅棕', hex: '#A9764B' },
  { code: 'P36', name: '肤色', hex: '#F3C9A6' },
  { code: 'P37', name: '肤色阴影', hex: '#DDA37C' },
  { code: 'P38', name: '肤色深影', hex: '#B87A56' },
  { code: 'P39', name: '米黄', hex: '#E8D5B7' },
  { code: 'P40', name: '陶土', hex: '#B65B3A' },
  { code: 'P41', name: '橄榄', hex: '#6E7A2E' },
  { code: 'P42', name: '薄荷', hex: '#B8E6C1' },
  { code: 'P43', name: '雾蓝', hex: '#7E95B5' },
  { code: 'P44', name: '酒红', hex: '#5E1622' },
  { code: 'P45', name: '焦糖', hex: '#C98A4B' },
  { code: 'P46', name: '象牙', hex: '#FBF3DD' },
  { code: 'P47', name: '银灰', hex: '#B9BEC4' },
  { code: 'P48', name: '炭黑', hex: '#0B0B0C' },
]

/** 按 1 基编号取色，避免直接写数组下标 */
function pick(indices: number[]): PaletteColor[] {
  return indices.map((index) => {
    const color = MASTER[index - 1]
    if (!color) throw new Error(`拼豆色板缺少编号 ${index}`)
    return color
  })
}

const MINI_12 = pick([1, 2, 5, 8, 9, 12, 17, 22, 23, 34, 36, 37])

const ESSENTIAL_24 = pick([1, 2, 4, 5, 6, 8, 9, 10, 12, 14, 17, 18, 20, 22, 23, 24, 26, 28, 29, 30, 33, 34, 36, 37])

const STANDARD_36 = pick([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33,
  34, 36, 37, 38,
])

export const PERLER_PALETTES: Record<PerlerPaletteId, PerlerPalette> = {
  mini12: {
    id: 'mini12',
    label: '极简 12 色',
    description: '钥匙扣、小杯垫，采购最省',
    colors: MINI_12,
  },
  essential24: {
    id: 'essential24',
    label: '精简 24 色',
    description: '默认档，单板和头像够用',
    colors: ESSENTIAL_24,
  },
  standard36: {
    id: 'standard36',
    label: '标准 36 色',
    description: '肤色和渐变更稳，适合 40 格以上',
    colors: STANDARD_36,
  },
  rich48: {
    id: 'rich48',
    label: '丰富 48 色',
    description: '细节最多，适合 58 格以上的展示画',
    colors: MASTER,
  },
}

export const PERLER_PALETTE_OPTIONS = (Object.values(PERLER_PALETTES) as PerlerPalette[]).map((palette) => ({
  id: palette.id,
  label: palette.label,
  count: palette.colors.length,
}))

export function getPerlerPalette(id: PerlerPaletteId): PerlerPalette {
  return PERLER_PALETTES[id] ?? PERLER_PALETTES.standard36
}
