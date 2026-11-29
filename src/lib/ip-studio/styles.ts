/**
 * 六种个人 IP 风格规范。
 *
 * 来源：https://github.com/DoraRabbitYan/personal-ip-image-pack
 * 文件：references/style-specs.yaml、STYLE_LIBRARY.md
 * 上游仓库未声明 LICENSE；此处按用户要求逐字复制文本规则，版权归原作者。
 *
 * 内置参考图在 style-asset-rights.yaml 中全部为 pending_clearance，
 * 因此本项目固定 reference_mode = text_spec_only，不把任何风格参考图传给生图端点。
 */
import type { IpAssetForm, IpStyleCapabilities, IpStyleId, IpStyleSpec } from './types'
import { IP_STYLE_IDS } from './types'

export interface IpStyleRightsEntry {
  id: string
  styleId: IpStyleId
  status: 'pending_clearance' | 'cleared' | 'blocked'
  sourceType: string
  originalCreator: string
  originalSourceUrls: string[]
  licenseOrPermission: string
  permittedUses: string[]
  reviewedOn: string
}

export const STYLE_RIGHTS_LEDGER: IpStyleRightsEntry[] = [
  {
    id: 'IP-01-style-06',
    styleId: 'IP-01',
    status: 'pending_clearance',
    sourceType: 'user-supplied provenance not recorded',
    originalCreator: '',
    originalSourceUrls: [],
    licenseOrPermission: '',
    permittedUses: [],
    reviewedOn: '',
  },
  {
    id: 'IP-02-style-02',
    styleId: 'IP-02',
    status: 'pending_clearance',
    sourceType: 'Pinterest discovery URLs; original creator and license unverified',
    originalCreator: '',
    originalSourceUrls: [
      'https://www.pinterest.com/pin/1477812372733273/',
      'https://www.pinterest.com/pin/702350504410790514/',
      'https://www.pinterest.com/pin/937804322388383480/',
      'https://www.pinterest.com/pin/621426448611786782/',
    ],
    licenseOrPermission: '',
    permittedUses: [],
    reviewedOn: '',
  },
  {
    id: 'IP-03-style-01',
    styleId: 'IP-03',
    status: 'pending_clearance',
    sourceType: 'Pinterest discovery URLs and local anchor; original creator and license unverified',
    originalCreator: '',
    originalSourceUrls: [
      'https://www.pinterest.com/pin/543246773822417935/',
      'https://www.pinterest.com/pin/68749917422/',
      'https://www.pinterest.com/pin/877076096196053179/',
      'https://www.pinterest.com/pin/877076096188247832/',
    ],
    licenseOrPermission: '',
    permittedUses: [],
    reviewedOn: '',
  },
  {
    id: 'IP-04-style-05',
    styleId: 'IP-04',
    status: 'pending_clearance',
    sourceType: 'user-supplied provenance not recorded',
    originalCreator: '',
    originalSourceUrls: [],
    licenseOrPermission: '',
    permittedUses: [],
    reviewedOn: '',
  },
  {
    id: 'IP-05-style-04',
    styleId: 'IP-05',
    status: 'pending_clearance',
    sourceType: 'user-supplied provenance not recorded',
    originalCreator: '',
    originalSourceUrls: [],
    licenseOrPermission: '',
    permittedUses: [],
    reviewedOn: '',
  },
  {
    id: 'IP-06-style-03',
    styleId: 'IP-06',
    status: 'pending_clearance',
    sourceType: 'Pinterest discovery URLs; original creator and license unverified',
    originalCreator: '',
    originalSourceUrls: [
      'https://www.pinterest.com/pin/547609635962829429/',
      'https://www.pinterest.com/pin/113012271896842403/',
      'https://www.pinterest.com/pin/1105211564826719057/',
      'https://www.pinterest.com/pin/953003971164165291/',
    ],
    licenseOrPermission: '',
    permittedUses: [],
    reviewedOn: '',
  },
]

export const IP_STYLES: IpStyleSpec[] = [
  {
    id: 'IP-01',
    displayName: '简笔涂鸦头像',
    referenceGroup: 'IP-01-style-06',
    referenceAssets: [
      'assets/style-library/assets/references/style-06/ref-01.png',
      'assets/style-library/assets/references/style-06/ref-02.png',
      'assets/style-library/assets/references/style-06/ref-03.png',
      'assets/style-library/assets/references/style-06/ref-04.png',
    ],
    visualSummary:
      '圆形大头、极简五官、粗而柔软的黑色手绘线、粉色腮红和一个低饱和点缀色。信息少，但表情直接、缩小后仍容易辨认。',
    bestFor: '头像、肩像、半身表情贴纸。',
    capabilities: {
      defaultPrototype: 'avatar',
      supportedForms: ['avatar', 'bust_sticker'],
      conditionalForms: [],
      unsupportedForms: ['full_body', 'full_body_sticker', 'outfit_variant', 'scene_card'],
    },
    defaults: {
      aspectRatio: '1:1',
      background: 'white_or_transparent',
    },
    renderRules: [
      '圆形大头、小脖子、小肩膀；可画到半身。',
      '五官压缩为点或短线，小鼻子、小嘴巴。',
      '使用粗而柔软的黑色线条、圆润线头、轻微颗粒和不规则断笔。',
      '以白色为主，保留粉色腮红，只加入一种低饱和点缀色。',
    ],
    negativeRules: ['写实人体', '复杂阴影或背景', '光滑矢量描边', '精致动漫五官', '文字、签名、水印'],
    qa: [
      '头像或肩像轮廓在缩小后仍可辨。',
      '五官保持点/短线的极简程度。',
      '线条粗细、圆润感和手绘不规则感一致。',
      '除肤色、黑线、粉色腮红外只出现一个低饱和点缀色。',
    ],
  },
  {
    id: 'IP-02',
    displayName: '清透扁平肖像',
    referenceGroup: 'IP-02-style-02',
    referenceAssets: [
      'assets/style-library/assets/references/style-02/ref-01.jpg',
      'assets/style-library/assets/references/style-02/ref-02.jpg',
      'assets/style-library/assets/references/style-02/ref-03.jpg',
    ],
    visualSummary:
      '几乎没有描边，以干净的大色块和两级以内的平面明暗塑造人物；头部放大、五官简化，整体清透、现代。',
    bestFor: '头像、半身贴纸、个人品牌封面卡。',
    conditionalNote: '全身人物需要先确认能否保持角色一致性。',
    capabilities: {
      defaultPrototype: 'avatar',
      supportedForms: ['avatar', 'bust_sticker', 'cover_card'],
      conditionalForms: ['full_body'],
      unsupportedForms: ['outfit_variant'],
    },
    defaults: {
      aspectRatio: '1:1',
      background: 'user_brand_flat_or_light_blue_green',
    },
    renderRules: [
      '几乎无描边，只用干净、边缘明确的大色块塑造人物。',
      '头部明显放大；眼睛是夸张黑色椭圆，鼻子是小色块，嘴巴是简单弧线。',
      '头发由 5–8 块流畅、连贯的大形状构成，不画发丝或尖锐碎片。',
      '脸部、脖子和头发最多两级平面明暗，阴影边缘清晰。',
    ],
    negativeRules: [
      '写实皮肤或空气感光影',
      '细密发丝',
      '三维渲染',
      '低多边形切面',
      '常规精致动漫脸',
      '渐变、文字、签名、水印',
    ],
    qa: [
      '看起来是平面卡通，不是半写实动漫或低多边形人物。',
      '头发是 5–8 块连贯大形状。',
      '眼睛为黑色椭圆，鼻嘴高度简化。',
      '每个区域不超过两级明暗，且没有渐变。',
    ],
    variants: {
      mature: {
        selectionRequired: true,
        referenceAssets: ['assets/style-library/assets/references/style-02/ref-04.jpg'],
      },
    },
  },
  {
    id: 'IP-03',
    displayName: '粉蜡笔撞色肖像',
    referenceGroup: 'IP-03-style-01',
    referenceAssets: [
      'assets/style-library/assets/references/style-01/ref-01.jpg',
      'assets/style-library/assets/references/style-01/ref-02.jpg',
      'assets/style-library/assets/references/style-01/ref-03.jpg',
      'assets/style-library/assets/references/style-01/ref-04.jpg',
      'assets/style-library/assets/references/style-01/approved-anchor.png',
    ],
    visualSummary:
      '头部占比较大，以厚重、不透明的粉蜡笔或油画棒色块直接塑形；颗粒、断裂和涂抹感明显，配色大胆。',
    bestFor: '头像、半身表情贴纸、全身人物和动作贴纸。',
    capabilities: {
      defaultPrototype: 'avatar',
      supportedForms: ['avatar', 'bust_sticker', 'full_body', 'full_body_sticker'],
      conditionalForms: [],
      unsupportedForms: ['outfit_variant'],
    },
    defaults: {
      aspectRatio: '1:1',
      background: 'white_with_sparse_colored_marks',
    },
    renderRules: [
      '头部约占画面三分之二，脸型圆润夸张。',
      '眼睛是醒目的圆形色块；鼻子是短小色点；嘴巴是简单实心图形。',
      '发型保留人物锁定的分缝和外轮廓，但由粗大、厚重、连贯的油画棒色块构成。',
      '脸、头发、衣服和双手直接由不透明粉蜡笔或油画棒笔触塑形，保留干刷、断裂和涂抹。',
      '使用高饱和撞色；背景优先白色，只加少量与调色板一致的手绘符号。',
    ],
    negativeRules: [
      '常规动漫脸或写实眼睛',
      '真实皮肤、鼻唇、牙齿、发丝或摄影光影',
      '平滑数字渐变或先画光滑人物再叠颗粒',
      '半写实肖像',
      '满版彩色背景',
      '文字、签名、水印',
    ],
    qa: [
      '头部约占画面三分之二，而不是普通半身比例。',
      '眼睛是圆形色块，不含写实反光、睫毛或复杂眼部结构。',
      '每个区域都由厚重油画棒直接构成，而不是滤镜效果。',
      '人物锁定的发型轮廓和发色被保留，没有继承样例人物特征。',
    ],
  },
  {
    id: 'IP-04',
    displayName: '彩铅换装小人',
    referenceGroup: 'IP-04-style-05',
    referenceAssets: [
      'assets/style-library/assets/references/style-05/ref-01.png',
      'assets/style-library/assets/references/style-05/ref-02.png',
      'assets/style-library/assets/references/style-05/ref-03.png',
      'assets/style-library/assets/references/style-05/ref-04.png',
    ],
    visualSummary:
      '约 2.5–3.5 头身的完整 Q 版人物，服装、袜子、鞋子和配饰清楚；使用柔灰色彩铅轮廓、纸张颗粒和低饱和糖果色。',
    bestFor: '全身立绘、全身贴纸、换装、生活动作和头像裁切。',
    capabilities: {
      defaultPrototype: 'full_body',
      supportedForms: ['full_body', 'full_body_sticker', 'outfit_variant', 'avatar'],
      conditionalForms: [],
      unsupportedForms: ['scene_card'],
    },
    defaults: {
      aspectRatio: '4:5',
      background: 'transparent_or_clean_solid',
    },
    renderRules: [
      '使用约 2.5–3.5 头身的紧凑全身人物，完整展示服装、袜子、鞋子和配饰。',
      '小眼睛、小嘴巴、圆脸颊与克制表情。',
      '使用柔和灰色彩铅轮廓、纸张纤维和毛茸颗粒。',
      '使用低饱和糖果色，穿搭来自人物锁定项或本轮已确认的换装方案。',
    ],
    negativeRules: ['写实修长比例', '坚硬纯黑矢量轮廓', '光滑三维渲染', '拥挤场景', '文字、签名、水印'],
    qa: [
      '人物从头顶到鞋底完整出现，没有裁切。',
      '头身比例、服装、袜子、鞋子和配饰符合角色设定。',
      '轮廓是柔灰彩铅而非硬黑矢量线。',
      '纸张/彩铅颗粒存在，但人物保持清晰可辨。',
    ],
  },
  {
    id: 'IP-05',
    displayName: '治愈手帐小剧场',
    referenceGroup: 'IP-05-style-04',
    referenceAssets: [
      'assets/style-library/assets/references/style-04/ref-01.png',
      'assets/style-library/assets/references/style-04/ref-02.png',
      'assets/style-library/assets/references/style-04/ref-03.png',
      'assets/style-library/assets/references/style-04/ref-04.png',
    ],
    visualSummary:
      '极简点状五官、淡腮红、松弛细线和克制自然色。人物与一个必要的微型场景元素共同表达清楚的小故事，并保留大量留白。',
    bestFor: '单人贴纸、微场景卡、连续日常场景。',
    capabilities: {
      defaultPrototype: 'scene_card',
      supportedForms: ['bust_sticker', 'full_body_sticker', 'scene_card'],
      conditionalForms: [],
      unsupportedForms: ['outfit_variant'],
    },
    defaults: {
      aspectRatio: '4:5',
      background: 'scene_card_or_transparent_for_sticker',
    },
    renderRules: [
      '小人物使用极简点状五官、淡腮红、松弛细线和简单平涂。',
      '每张 scene_card 只安排一个与主题有关的微型场景元素。',
      '使用 2–4 种克制自然色或主题色，并保留大面积留白。',
      '角色主锚点清楚，场景元素服务于一个可读的小故事。',
    ],
    negativeRules: [
      '常规 Q 版大眼',
      '商业吉祥物光泽',
      '复杂电影场景或强烈三维纵深',
      '写实光影',
      '无关道具堆积',
      '文字、签名、水印',
    ],
    qa: [
      '只有一个有意义的场景元素，没有道具堆砌。',
      '主色数量为 2–4，且留白充足。',
      '线条保持松弛、细而手绘，不像商业吉祥物。',
      '人物与微型场景共同表达清晰单一的情境。',
    ],
  },
  {
    id: 'IP-06',
    displayName: '粗线撞色漫画',
    referenceGroup: 'IP-06-style-03',
    referenceAssets: [
      'assets/style-library/assets/references/style-03/ref-01.jpg',
      'assets/style-library/assets/references/style-03/ref-02.jpg',
      'assets/style-library/assets/references/style-03/ref-03.jpg',
      'assets/style-library/assets/references/style-03/ref-04.jpg',
    ],
    visualSummary:
      '极粗且统一的黑色轮廓、图形化漫画五官、强烈深色发型块面和两到三种高饱和主色，缩略图状态下依然醒目。',
    bestFor: '头像、半身贴纸、海报和封面卡。',
    conditionalNote: '全身人物需要先确认能否保持角色一致性。',
    capabilities: {
      defaultPrototype: 'avatar',
      supportedForms: ['avatar', 'bust_sticker', 'cover_card'],
      conditionalForms: ['full_body'],
      unsupportedForms: ['outfit_variant', 'scene_card'],
    },
    defaults: {
      aspectRatio: '1:1',
      background: 'high_saturation_flat',
    },
    renderRules: [
      '使用极粗且统一的黑色轮廓，头发形成强烈的深色块面外形。',
      '使用大而图形化的漫画五官和直接有趣的表情。',
      '使用高饱和两到三色体系和纯色海报背景。',
      '可使用一个与用户有关的简洁符号作为记忆点，但不加入文字。',
    ],
    negativeRules: ['细腻彩铅或浅淡水彩', '写实光影或复杂渐变', '混乱线宽', '过多装饰', '文字、签名、水印'],
    qa: [
      '黑色轮廓极粗且线宽统一。',
      '发型是清楚的深色块面，而不是细碎发丝。',
      '画面只使用两到三种主色且背景为纯色。',
      '五官与表情具有直接漫画感，不混入彩铅、水彩或写实光影。',
    ],
  },
]

const STYLE_BY_ID = new Map<IpStyleId, IpStyleSpec>(IP_STYLES.map((style) => [style.id, style]))

export function isIpStyleId(value: unknown): value is IpStyleId {
  return typeof value === 'string' && (IP_STYLE_IDS as readonly string[]).includes(value)
}

export function getIpStyle(styleId: IpStyleId): IpStyleSpec {
  const style = STYLE_BY_ID.get(styleId)
  if (!style) throw new Error(`未知 IP 风格：${styleId}`)
  return style
}

export function getStyleRights(styleId: IpStyleId): IpStyleRightsEntry {
  const entry = STYLE_RIGHTS_LEDGER.find((item) => item.styleId === styleId)
  if (!entry) throw new Error(`风格缺少素材权利记录：${styleId}`)
  return entry
}

/** 内置参考图未清权时只允许文字规范，这是上游的硬性权利门禁。 */
export function styleReferenceMode(styleId: IpStyleId): 'text_spec_only' | 'cleared' {
  return getStyleRights(styleId).status === 'cleared' ? 'cleared' : 'text_spec_only'
}

export function styleCapabilities(styleId: IpStyleId): IpStyleCapabilities {
  return getIpStyle(styleId).capabilities
}

export type IpFormSupport = 'supported' | 'conditional' | 'unsupported'

export function getFormSupport(styleId: IpStyleId, form: IpAssetForm): IpFormSupport {
  const capabilities = styleCapabilities(styleId)
  if (capabilities.supportedForms.includes(form)) return 'supported'
  if (capabilities.conditionalForms.includes(form)) return 'conditional'
  return 'unsupported'
}

export function styleSupportedForms(styleId: IpStyleId): {
  supported: IpAssetForm[]
  conditional: IpAssetForm[]
  unsupported: IpAssetForm[]
  defaultPrototype: IpAssetForm
} {
  const capabilities = styleCapabilities(styleId)
  return {
    supported: [...capabilities.supportedForms],
    conditional: [...capabilities.conditionalForms],
    unsupported: [...capabilities.unsupportedForms],
    defaultPrototype: capabilities.defaultPrototype,
  }
}

export function styleDefaultBackground(styleId: IpStyleId): string {
  return getIpStyle(styleId).defaults.background
}

export function styleDefaultAspectRatio(styleId: IpStyleId): string {
  return getIpStyle(styleId).defaults.aspectRatio
}
