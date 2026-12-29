/**
 * 风格生图预设：来自 3 条抖音图鉴插画链接的画风提炼 + 一份通用模板。
 * 风格提示词只是可编辑的初始文本，不参与运行时隐藏拼接；拼接顺序见 composeStylePrompt。
 */

export type StyleSize = '1024x1536' | '1024x1024' | '1536x1024'

export interface StylePreset {
  id: string
  name: string
  description: string
  stylePrompt: string
  negativePrompt: string
  /** 只填一个短名词时用来补全图鉴模块的主体模板，{subject} 为占位符 */
  subjectTemplate: string
  /** public 下的参考图路径，用于风格卡缩略图和可选参考图锁定画风 */
  referenceImages: string[]
  defaultSize: StyleSize
  sourceUrl?: string
}

export const DEFAULT_SUBJECT_TEMPLATE =
  '{subject}图鉴：完整形态、去皮去壳状态、剖面与内部结构、植株与花叶、产地与生长环境、生长周期、不同形态展示、前后状态对比、日常应用场景'

export const STYLE_SIZES: Array<{ value: StyleSize; label: string }> = [
  { value: '1024x1536', label: '竖版 2:3（图鉴海报）' },
  { value: '1024x1024', label: '方图 1:1' },
  { value: '1536x1024', label: '横版 3:2' },
]

export const DEFAULT_STYLE_NEGATIVE =
  '照片, 写实摄影, 厚涂油画, 高饱和, 荧光色, 3D渲染, 黏土, 扁平矢量, 现代科技感, 重阴影, 水印, 二维码, 签名, 畸形文字块'

const GENERAL_STYLE_PROMPT = `复古博物图鉴插画，米黄色做旧纸张底，带轻微水渍和纸纤维纹理；细黑墨线勾勒，淡彩水彩与彩铅平涂，低饱和土色系（米白、赭石、苔绿、灰蓝、暗红）；竖版 3:4 整页海报，四周细线内边框；顶部居中手写感中文大标题加「」引号，下方中文副标题和斜体拉丁学名；中央为放大的主体标本，带切面或剖面；左侧排列编号结构示意图、圆形显微放大视窗和细引线标注；右侧为采集、清洗、晾晒、分类的步骤小场景流程图，以及生活应用小方图；底部横向排列生长周期箭头图、不同形态展示和前后状态对比；配小型图标信息行（成分、习性、光照）；排版留白充足，标注文字为细宋体小字；不要照片质感，不要厚涂油画，不要高饱和，不要3D渲染，不要扁平矢量，不要现代科技感，不要水印。`

const JIANGNAN_STYLE_PROMPT = `复古博物图鉴插画，米黄色做旧纸张底，轻微水渍和纸纤维纹理；细黑墨线勾勒，淡彩水彩与彩铅平涂，低饱和土色系（米白、赭石、苔绿、灰蓝、暗紫）；竖版 3:4 整页海报，四周细线内边框；顶部居中手写感中文大标题加「」引号，下方中文别名和斜体拉丁学名；中央为放大的水生食材标本，带切面或剖面；左上画整株植物带水下淤泥和根系剖面；左侧排列编号结构示意图、圆形显微放大视窗和细引线标注；右侧为采集、清洗、去除泥沙、晾晒、分类整理的步骤小场景流程图；底部横向排列生长周期箭头图、不同形态展示和前后状态对比；生活应用区放食材形态、家庭烹饪、传统饮食小方图；小型图标信息行（淀粉、纤维、水、微量元素）；排版留白充足，标注为细宋体小字；不要照片质感，不要厚涂油画，不要高饱和，不要3D渲染，不要扁平矢量，不要水印。`

const APPLE_STYLE_PROMPT = `复古博物图鉴插画，米黄色做旧纸张底，轻微污渍和纸纤维纹理；细黑墨线勾勒，写实水彩与彩铅平涂，低饱和暖色调（米白、赭石、苔绿、浅黄）；竖版 3:4 整页海报，四周细线内边框；顶部居中手写感中文大标题加「」引号，下方中文副标题和斜体拉丁学名；中央为放大的果实主体，带枝叶、整果、切面和薄片；左上画整棵果树和花；左侧放产地小地图与产区、生长条件文字说明；右侧竖排果皮颜色、口感等特征标签和细引线标注，并配果园采收、清洗、切配、摆盘的竖排小场景；底部横向排列成长周期箭头图、不同形态展示和颜色变化对比；小型图标信息行；排版留白充足，标注为细宋体小字；不要照片质感，不要厚涂油画，不要高饱和，不要3D渲染，不要扁平矢量，不要水印。`

const PROVINCE_FLOWER_STYLE_PROMPT = `复古博物图鉴插画，米黄色做旧纸张底，轻微污渍和纸纤维纹理；细黑墨线勾勒，淡彩水彩与彩铅平涂，低饱和但较浓的东方色彩（米白、暗红、粉紫、淡黄、苔绿）；竖版 3:4 整页海报，四周细线内边框；顶部居中手写感中文大标题，下方中文别名和斜体拉丁学名；中央为放大的花朵主体，带枝叶和花蕊剖面；左上画整株花木；左侧排列编号解剖小图、圆形显微放大视窗和细引线标注；右上角竖排印章式牌匾写省份与省花，右侧写象征意义并配三幅竖排的园林和传统绘画小场景；底部横向排列生命历程箭头图，下方分栏展示花蕾状态和时间状态对比；生长环境区配山水小景和光照、气候、属性图标；排版留白充足，标注为细宋体小字；不要照片质感，不要厚涂油画，不要高饱和，不要3D渲染，不要扁平矢量，不要水印。`

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'vintage-encyclopedia',
    name: '通用·复古博物图鉴',
    description: '三条链接共用的版式与画风：做旧纸底、墨线淡彩、标题 + 主体标本 + 四周科普模块。',
    stylePrompt: GENERAL_STYLE_PROMPT,
    negativePrompt: DEFAULT_STYLE_NEGATIVE,
    subjectTemplate: DEFAULT_SUBJECT_TEMPLATE,
    referenceImages: ['/style-refs/general/01.jpg', '/style-refs/apple-collection/01.jpg'],
    defaultSize: '1024x1536',
  },
  {
    id: 'jiangnan-shuibaxian',
    name: '江南水八仙',
    description: '水乡湿地食材图鉴：整株带水下根系剖面、采集处理步骤、地方饮食小场景。',
    stylePrompt: JIANGNAN_STYLE_PROMPT,
    negativePrompt: DEFAULT_STYLE_NEGATIVE,
    subjectTemplate:
      '{subject}图鉴：整株带水下根系、完整食材、去皮去壳状态、切面与内部结构、产地与生长环境、生长周期、不同形态展示、前后状态对比、采集处理步骤与地方饮食场景',
    referenceImages: ['/style-refs/jiangnan-shuibaxian/01.jpg', '/style-refs/jiangnan-shuibaxian/02.jpg'],
    defaultSize: '1024x1536',
    sourceUrl: 'https://www.douyin.com/note/7587355584878873913',
  },
  {
    id: 'apple-collection',
    name: '苹果合集',
    description: '果实写实水彩图鉴：整棵果树、产地小地图、果皮特征标签与竖排处理场景。',
    stylePrompt: APPLE_STYLE_PROMPT,
    negativePrompt: DEFAULT_STYLE_NEGATIVE,
    subjectTemplate:
      '{subject}图鉴：整棵果树与花、完整果实与枝叶、切面与果核、产地与生长条件、生长周期、不同形态与颜色变化、前后状态对比、采收与食用场景',
    referenceImages: ['/style-refs/apple-collection/01.jpg', '/style-refs/apple-collection/02.jpg'],
    defaultSize: '1024x1536',
    sourceUrl: 'https://www.douyin.com/note/7589691254117648063',
  },
  {
    id: 'province-flowers',
    name: '各省省花',
    description: '花木图鉴海报：竖排印章牌匾、象征意义与园林小景、花蕾与时间状态对比。',
    stylePrompt: PROVINCE_FLOWER_STYLE_PROMPT,
    negativePrompt: DEFAULT_STYLE_NEGATIVE,
    subjectTemplate:
      '{subject}图鉴：整株花木、花朵与花蕊剖面、花苞与叶片、产地与生长环境、生命历程、花蕾状态与时间状态对比、园林与传统绘画场景',
    referenceImages: ['/style-refs/province-flowers/01.jpg', '/style-refs/province-flowers/02.jpg'],
    defaultSize: '1024x1536',
    sourceUrl: 'https://www.douyin.com/note/7587718288394915135',
  },
]

export function stylePresetById(id: string): StylePreset | undefined {
  return STYLE_PRESETS.find((preset) => preset.id === id)
}

const MAX_SIMPLE_SUBJECT_LENGTH = 12
const DETAILED_SUBJECT_PATTERN = /[：:，,。；;、\n]/

/**
 * 单主体自动补全：只填一个短名词（如「龙眼」）时按当前风格模板补全图鉴模块；
 * 已写长句或带标点的详细主体原样返回，避免覆盖用户自己写的结构。
 */
export function expandStyleSubject(input: { subject: string; presetId?: string | null; autoExpand: boolean }): string {
  const subject = input.subject.trim()
  if (!subject || !input.autoExpand) return subject
  if (subject.length > MAX_SIMPLE_SUBJECT_LENGTH || DETAILED_SUBJECT_PATTERN.test(subject)) return subject
  const template = (input.presetId ? stylePresetById(input.presetId)?.subjectTemplate : '') || DEFAULT_SUBJECT_TEMPLATE
  return template.replaceAll('{subject}', subject)
}

/** 按「画风 → 主体 → 补充要求」固定顺序拼接正向提示词，空段自动跳过。 */
export function composeStylePrompt(input: { stylePrompt: string; subject: string; extra?: string }): string {
  const lines: string[] = []
  const style = input.stylePrompt.trim()
  const subject = input.subject.trim()
  const extra = (input.extra ?? '').trim()
  if (style) lines.push(`画风：${style}`)
  if (subject) lines.push(`主体：${subject}`)
  if (extra) lines.push(`补充要求：${extra}`)
  return lines.join('\n')
}
