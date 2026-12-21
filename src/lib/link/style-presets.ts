/** 链接拆解画风预设：用明确的正负向描述降低图片模型自由发挥成水彩绘本/信息图的概率。 */
export interface LinkStylePreset {
  id: string
  label: string
  styleNote: string
}

export const DEFAULT_LINK_STYLE_NOTE =
  '干净的手绘插画，清晰描线，柔和配色，完整叙事构图，人物与关键道具齐全，轻微纸张质感；不要水彩晕染、不要彩铅颗粒、不要儿童绘本拼贴感、不要无关杂乱背景。'

export const VINTAGE_SCIENCE_STYLE_NOTE =
  '复古科普手绘：全幅浅米黄旧纸底，轻微纸纤维和做旧淡斑；清晰深色墨线描边（粗黑闭合轮廓线、线宽均匀），彩铅与淡彩平涂，轻量彩铅排线阴影，复古低饱和暖色调（米黄、赭石、灰绿、砖红、藏蓝），主体与多个主题相关小物件成组拼贴成科普小剧场，轮廓清楚、层次分明；不要水彩晕染糊边、不要写实照片、不要写实动物毛发、不要3D、不要厚重油画、不要现代扁平矢量、不要高饱和霓虹色、不要杂乱背景。'

export const LINK_STYLE_PRESETS: LinkStylePreset[] = [
  { id: 'illustration', label: '手绘插画', styleNote: DEFAULT_LINK_STYLE_NOTE },
  { id: 'vintage-science', label: '复古科普手绘', styleNote: VINTAGE_SCIENCE_STYLE_NOTE },
  {
    id: 'manga',
    label: '日系漫画',
    styleNote:
      '日系黑白漫画，清晰黑色线稿，网点阴影，夸张表情与动作，分镜格和速度线；不要水彩晕染、不要彩铅颗粒、不要儿童绘本质感、不要写实照片。',
  },
  {
    id: 'flat',
    label: '扁平矢量',
    styleNote:
      '扁平矢量插画，纯色块，简洁几何造型，干净背景，无纹理；不要水彩、不要彩铅、不要纸张颗粒、不要写实光影、不要线稿。',
  },
  {
    id: 'realistic',
    label: '写实摄影',
    styleNote: '写实摄影风格，自然光影，真实材质和景深，电影感构图；不要卡通、不要漫画线稿、不要插画、不要水彩。',
  },
  {
    id: 'clay',
    label: '3D黏土',
    styleNote:
      '3D黏土玩具风格，圆润体积感，柔和棚拍光影，细腻材质；不要平面插画、不要漫画线稿、不要水彩、不要纸张纹理。',
  },
  {
    id: 'guofeng-watercolor',
    label: '国风治愈水彩',
    styleNote:
      '国风治愈系手绘水彩，细腻棕色线稿，柔和彩铅肌理，暖阳与干净留白，古风圆脸小人物和自然山水，温柔叙事感；不要厚重油画、不要赛博霓虹、不要3D塑料感、不要写实照片、不要高饱和荧光色。',
  },
]

/** 根据 styleNote 精确匹配预设；空值默认对应“手绘插画”预设。 */
export function stylePresetOf(styleNote: string): LinkStylePreset | null {
  const normalized = styleNote.trim()
  if (!normalized) return LINK_STYLE_PRESETS[0] ?? null
  return LINK_STYLE_PRESETS.find((preset) => preset.styleNote === normalized) ?? null
}

/** 仅当用户精确选择「复古科普手绘」预设时启用旧纸与彩铅线稿专属提示词。 */
export function isVintageScienceStyle(styleNote: string): boolean {
  return styleNote.trim() === VINTAGE_SCIENCE_STYLE_NOTE
}
