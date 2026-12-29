import { DEFAULT_GENERATION_OPTIONS } from '../generation/types.ts'
import type {
  CharacterAsset,
  CharacterCard,
  CharacterColor,
  CharacterDraft,
  CharacterPersona,
  CharacterShot,
} from './types.ts'

/** 豚啵啵内置角色的稳定镜头 id；seed 用它把生成图挂回对应镜头。 */
export const DOLPHIN_SHOT_IDS = {
  cover: 'dolphin-cover',
  front: 'dolphin-front',
  side: 'dolphin-side',
  back: 'dolphin-back',
  threeViewSheet: 'dolphin-three-view-sheet',
  expressionPoseSheet: 'dolphin-expression-pose-sheet',
} as const

export const DOLPHIN_STYLE =
  'Clean glossy digital cartoon illustration, thick soft painterly shading, smooth gradients, crisp dark-blue outlines, glossy ocean-blue skin with soft highlights, big sparkling dark-navy eyes with double white highlights, coral-pink cheek blush, bright saturated colors, high-end mascot render, subtle 3D softness. No paper texture, sketch lines, watercolor grain or photo texture.'

/** 双格重绘默认使用的复古图鉴画风；角色参考图里的亮面 3D 只作角色造型参考。 */
export const DOLPHIN_VINTAGE_REDRAW_STYLE =
  'Vintage natural-history engraving: fine dark-brown ink lines, dense cross-hatching and stippled shading, muted watercolor and gouache washes, aged parchment with subtle fibers and soft warm vignette. Keep desaturated ocean-blue, warm white, coral-pink blush and muted star-yellow accents. No flat vector, glossy 3D, neon colors or photo texture.'

const CHARACTER =
  'An original chibi anthropomorphic baby dolphin character named Tun Bobo (豚啵啵): about 2 heads tall with a big round head and a small body, round dolphin head with a short rounded beak and white lower jaw, smooth glossy ocean-blue skin with a white belly, big dark-navy eyes with double white highlights, soft coral-pink cheek blush, a small rounded dorsal fin high on the back/top of the head (never on the side like an ear), short rounded flipper-like arms with no fingers, short chubby legs with three-toed feet, and a two-lobed dolphin tail fluke always visible behind the body. It wears only a white diaper with light-blue trim and light-blue side tabs, printed on the front with a tiny blue dolphin, one yellow star and two light-blue wavy lines. It is clearly a dolphin, not a human: no human skin, no human hair, no human ears, no human face, no human hands, no fingers. Flippers hold props by clamping, hugging or wrapping, never with fingers. Default mood: bright, friendly, curious and gently playful.'

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no human child, no human skin, no human hair, no human ears, no human fingers, no extra limbs, no extra fingers, no deformed hands, no sharp teeth, no shirt, no collar, no shoes, no hat, no side ear-like fins, no missing dorsal fin, no missing tail, no wrong diaper print, no second character.'

function panel(...parts: string[]): string {
  return parts.join('\n\n')
}

const DOLPHIN_PALETTE: CharacterColor[] = [
  { id: 'dolphin-blue', name: '海豚蓝皮肤', role: 'primary', hex: '#5a9ff0' },
  { id: 'dolphin-white', name: '白色肚皮', role: 'secondary', hex: '#fbfdff' },
  { id: 'dolphin-line', name: '深蓝描边', role: 'primary', hex: '#2a5fb8' },
  { id: 'dolphin-blush', name: '腮红粉', role: 'accent', hex: '#f4a6ab' },
  { id: 'dolphin-diaper', name: '尿裤浅蓝', role: 'secondary', hex: '#a8d4f7' },
  { id: 'dolphin-star', name: '星星黄', role: 'accent', hex: '#f5d76a' },
]

export const DOLPHIN_FAMILY_VARIANTS = [
  { id: 'dad', role: '爸爸', colorName: '深海蓝', hex: '#1F4E8C' },
  { id: 'mom', role: '妈妈', colorName: '柔粉', hex: '#F4A6C0' },
  { id: 'grandpa', role: '爷爷', colorName: '石板灰蓝', hex: '#6B7C93' },
  { id: 'grandma', role: '奶奶', colorName: '淡紫', hex: '#B79CE0' },
  { id: 'maternal-grandma', role: '姥姥', colorName: '暖杏橙', hex: '#E8A25C' },
  { id: 'maternal-grandpa', role: '姥爷', colorName: '深青绿', hex: '#2F6F6A' },
  { id: 'older-cousin', role: '堂兄', colorName: '青柠绿', hex: '#9BC53D' },
  { id: 'younger-cousin', role: '堂弟', colorName: '薄荷绿', hex: '#6FCB9F' },
  { id: 'older-sister', role: '姐姐', colorName: '珊瑚红', hex: '#E0604F' },
  { id: 'younger-sister', role: '妹妹', colorName: '鹅黄', hex: '#F2C94C' },
] as const

export const DOLPHIN_STYLE_MODES = {
  brand: {
    label: '品牌资产（头像 / 主页背景 / 收尾图 / 封面主视觉）',
    style: 'glossy',
    styleText: DOLPHIN_STYLE,
  },
  comic: {
    label: '漫画 / 链接重绘',
    style: 'vintage',
    styleText: DOLPHIN_VINTAGE_REDRAW_STYLE,
  },
} as const

export const DOLPHIN_NEGATIVE_PROMPT =
  '人类皮肤、人类头发、人类脸、人类手指、人类耳朵、多余肢体、多余手指、头侧耳状鳍、背鳍缺失、尾鳍缺失、纸尿裤印花错误、衣服、鞋子、帽子、单人镜头出现第二角色、文字、字母、水印、签名、照片质感。'

export const DOLPHIN_VINTAGE_NEGATIVE_PROMPT = '平涂矢量、亮面3D、霓虹高饱和、照片质感、光滑塑料感。'

export const DOLPHIN_PERSONA: CharacterPersona = {
  personality: '明朗、友好、好奇、爱玩，情绪基线开朗治愈；遇到职场和家庭小事会认真吐槽两句，但不讲大道理。',
  voice: '短句、轻快、偶尔自嘲；像身边爱画画的蓝色小海豚朋友，不端着；常用“啵啵一下”“记下了”“今天也在观察人类”。',
  background:
    '一只住在人类世界的蓝色小海豚，观察并记录人类在办公室、家庭和日常生活里的小事；与账号「豚啵啵」同一身份，英文名 Tun Bobo，不设人类年龄和性别。',
  boundaries: [
    '不画成人脸、人类头发、人类皮肤或人类手指',
    '不改变 2 头身比例、吻部、背鳍、尾鳍、蓝白配色',
    '纸尿裤本体和印花固定，不被配饰遮挡或替换',
    '多角色场景主角固定天蓝，配角只换身体颜色，不加服饰配饰',
    '不涉暴力、血腥、低俗、政治宗教敏感内容',
    '科普内容不编造事实，医疗/金融/法律不做绝对化建议，不出现二维码或站外引流',
  ],
}

export const DOLPHIN_EXPRESSIONS: CharacterAsset[] = [
  {
    id: 'dolphin-expr-happy',
    name: '开心大笑',
    description: '眼睛弯成月牙，张嘴大笑露出粉色舌头，脸颊腮红明显。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-shocked',
    name: '惊讶',
    description: '眼睛瞪圆，嘴巴张成 O 型，头顶冒出小汗滴，身体微微后仰。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-worried',
    name: '委屈',
    description: '眉毛八字下垂，眼睛水汪汪，嘴角向下，双鳍收在胸前。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-focused',
    name: '认真',
    description: '眉毛压低，眼睛专注看前方，嘴巴抿紧，身体前倾像在思考。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-sleepy',
    name: '困倦',
    description: '眼皮半垂，嘴巴微张，身体软塌塌，尾巴垂在身后。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-proud',
    name: '得意',
    description: '眼睛弯成月牙，嘴角一侧上扬，抬头挺胸，双鳍叉在腰侧。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-shy',
    name: '害羞',
    description: '双颊腮红加深，眼睛看向一侧，双鳍贴在脸颊边，身体微微蜷起，嘴角抿成小弧线。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-curious',
    name: '好奇',
    description: '眼睛睁大带星星高光，眉毛一高一低，头微微歪向一侧，嘴巴微张成小圆，身体前倾。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-speechless',
    name: '无语',
    description: '眼睛半睁平视，眉毛不动，嘴角抿平，双鳍自然下垂，像在看一件很离谱的事。',
    imageId: null,
  },
  {
    id: 'dolphin-expr-angry',
    name: '生气',
    description: '眉毛压低，眼睛瞪圆，脸颊鼓起，双鳍叉腰，头顶冒出小气团，嘴巴抿紧。',
    imageId: null,
  },
]

export const DOLPHIN_POSES: CharacterAsset[] = [
  {
    id: 'dolphin-pose-wave',
    name: '挥手',
    description: '一只鳍举高挥手，另一只鳍弯在胸前，一脚向前，张嘴笑。',
    imageId: null,
  },
  {
    id: 'dolphin-pose-akimbo',
    name: '叉腰',
    description: '双鳍叉在腰侧，双脚分开站立，抬头挺胸，表情自信。',
    imageId: null,
  },
  {
    id: 'dolphin-pose-run',
    name: '小跑',
    description: '身体前倾，双鳍摆动，短腿迈步，尾巴在身后翘起，表情着急或兴奋。',
    imageId: null,
  },
  {
    id: 'dolphin-pose-sit',
    name: '坐姿',
    description: '坐在椅子上或地上，短腿向前，双鳍放在腿上，尾巴从身侧露出。',
    imageId: null,
  },
  {
    id: 'dolphin-pose-lie',
    name: '趴姿',
    description: '趴在地上，双鳍贴在脸颊两侧，短腿向后翘起，尾巴轻摆，抬头看向前方。',
    imageId: null,
  },
  {
    id: 'dolphin-pose-jump',
    name: '跳跃',
    description: '双鳍向上张开，双腿离地跳起，尾鳍向后摆动，身体腾空成弧线，张嘴兴奋大笑。',
    imageId: null,
  },
  {
    id: 'dolphin-pose-point',
    name: '指人',
    description: '一只鳍抬起指向侧前方，另一只鳍叉腰或自然下垂，身体微侧，眼神看向所指方向。',
    imageId: null,
  },
  {
    id: 'dolphin-pose-hold-cup',
    name: '端茶',
    description: '双鳍夹住一只小茶杯托在胸前，身体微微前倾，表情放松或微笑。',
    imageId: null,
  },
]

function shot(input: {
  id: string
  purpose: string
  prompt: string
  size: string
  role: 'cover' | 'reference'
  view: 'front' | 'side' | 'back' | null
}): CharacterShot {
  return {
    ...input,
    promptMode: 'full',
    negativePrompt: null,
    seed: null,
    referenceIds: [],
  }
}

export const DOLPHIN_SHOTS: CharacterShot[] = [
  shot({
    id: DOLPHIN_SHOT_IDS.cover,
    purpose: '封面 / 主视觉',
    size: '1024x1024',
    role: 'cover',
    view: null,
    prompt: panel(
      DOLPHIN_STYLE,
      'Character key visual, full-body three-quarter view with the body turned slightly to the left, one flipper raised high in a cheerful wave, the other flipper bent near the chest, one foot stepping forward, the two-lobed dolphin tail fluke visible behind on the right, looking at the viewer with a big open-mouth smile.',
      CHARACTER,
      'Plain pure white background, soft even studio lighting, subtle soft ground shadow under the feet, centered.',
      NO_TEXT,
      '1:1 square.',
    ),
  }),
  shot({
    id: DOLPHIN_SHOT_IDS.front,
    purpose: '三视图 · 正面',
    size: '1024x1536',
    role: 'reference',
    view: 'front',
    prompt: panel(
      DOLPHIN_STYLE,
      'Character model sheet, full-body front view, standing upright on two short legs facing the camera in a neutral relaxed pose, arms slightly away from the body, feet a little apart, the two-lobed dolphin tail peeking from behind, head-to-toe fully visible. Empty flippers, no props in this model sheet.',
      CHARACTER,
      'Match the reference exactly: same dolphin head, beak, eyes, cheek blush, dorsal fin high on the back/top of the head, white diaper with light-blue trim and side tabs, tiny dolphin/star/wave print, tail, body proportions, colors and style.',
      'Plain pure white background, soft even lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
  shot({
    id: DOLPHIN_SHOT_IDS.side,
    purpose: '三视图 · 侧面',
    size: '1024x1536',
    role: 'reference',
    view: 'side',
    prompt: panel(
      DOLPHIN_STYLE,
      'Character model sheet, strict 90-degree side profile view facing left, only one eye and one cheek visible, standing upright in a neutral relaxed pose, arms relaxed at the sides, the short rounded beak pointing left, the small rounded dorsal fin high on the back/top of the head, the white diaper with light-blue side tab and the two-lobed dolphin tail clearly visible in profile, head-to-toe fully visible. Empty flippers, no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same dolphin head, beak, eyes, cheek blush, dorsal fin high on the back/top of the head, white diaper with light-blue trim and side tabs, tail, body proportions, colors and style.',
      'Plain pure white background, soft even lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
  shot({
    id: DOLPHIN_SHOT_IDS.back,
    purpose: '三视图 · 背面',
    size: '1024x1536',
    role: 'reference',
    view: 'back',
    prompt: panel(
      DOLPHIN_STYLE,
      'Character model sheet, full-body back view facing directly away from the camera, standing upright in a neutral relaxed pose, arms relaxed at the sides, the smooth ocean-blue back of the head, the small rounded dorsal fin high on the back/top of the head, the white diaper waistband and back, and the two-lobed dolphin tail clearly visible from behind, head-to-toe fully visible. Empty flippers, no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same dolphin head, dorsal fin high on the back/top of the head, white diaper with light-blue trim, tail, body proportions, colors and style.',
      'Plain pure white background, soft even lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
  shot({
    id: DOLPHIN_SHOT_IDS.threeViewSheet,
    purpose: '三视图与细节设定板',
    size: '1536x1024',
    role: 'reference',
    view: null,
    prompt: panel(
      DOLPHIN_STYLE,
      'Create a clean character model and detail reference sheet on one landscape page, using the reference image as the exact same character and exact same glossy cartoon art style. Three full-body views of this same character in a row: front view, strict 90-degree side view facing left, and back view — each standing upright in a neutral relaxed pose with empty flippers, head-to-toe fully visible, identical scale and lighting. Add small close-up vignettes beside them: head and double-highlight eyes, small dorsal fin behind the head, two-lobed tail fluke, three-toed feet, and the diaper front print with tiny blue dolphin, yellow star and two wavy lines.',
      CHARACTER,
      'Match the reference image exactly in every view: same dolphin head, beak, white lower jaw, white belly, glossy ocean-blue skin with soft highlights, cheek blush, dorsal fin, two-lobed tail, three-toed feet, no-finger flippers, diaper trim and exact print, body proportions and clean glossy cartoon rendering. Plain pure white background, even spacing, no captions or labels.',
      NO_TEXT,
      '3:2 horizontal.',
    ),
  }),
  shot({
    id: DOLPHIN_SHOT_IDS.expressionPoseSheet,
    purpose: '表情动作设定板',
    size: '1536x1024',
    role: 'reference',
    view: null,
    prompt: panel(
      DOLPHIN_STYLE,
      'Create a character expression and pose sheet on one landscape page, using the reference image as the exact same character and exact same glossy cartoon art style: the top half is a clean 4x2 grid of eight head-and-shoulders portraits with identical scale and lighting; the bottom half is a clean 3x2 grid of six full-body poses, evenly spaced, identical scale.',
      CHARACTER,
      'Expressions, left to right then top to bottom: 1 happy open-mouth laugh with crescent eyes and pink tongue; 2 shocked wide eyes and O-shaped mouth with a small sweat drop; 3 wronged teary eyes and downturned mouth with flippers held at chest; 4 focused lowered brows, tight mouth and leaning forward; 5 sleepy half-lidded eyes and slack posture; 6 proud crescent eyes and one-sided smirk, chest out and flippers on hips; 7 shy deep cheek blush, eyes glancing aside, flippers tucked beside cheeks; 8 curious big starry eyes, one eyebrow raised, head tilted and small O mouth.',
      'Poses, left to right then top to bottom: 1 waving one flipper high; 2 standing with both flippers on hips; 3 trotting forward with swinging flippers and tail raised; 4 sitting down with flippers resting on legs and tail curled beside the body; 5 lying on the belly with flippers beside cheeks and feet kicked up behind; 6 jumping into the air with flippers spread wide and tail trailing behind. Keep face, body proportions, glossy ocean-blue colors, white belly, diaper and exact print identical in every cell. Plain pure white background, no grid lines, no captions.',
      NO_TEXT,
      '3:2 horizontal.',
    ),
  }),
]

export function buildDolphinDraft(): CharacterDraft {
  return {
    name: '豚啵啵',
    species: '拟人 · Q 版海豚宝宝',
    proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
    face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红；头顶后侧小背鳍；默认明朗好奇的笑脸',
    palette: DOLPHIN_PALETTE.map((color) => ({ ...color })),
    outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
    markers:
      '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
    lineStyle:
      '复古图鉴铜版画墨线与水彩淡彩：棕黑细墨线、交叉排线和点刻阴影、低饱和海豚蓝/暖白/珊瑚粉/旧金黄，保留皮肤柔和高光但不用厚涂卡通和 3D 光泽',
    style: DOLPHIN_VINTAGE_REDRAW_STYLE,
    locks: [
      '2 头身大头小身比例',
      '海豚蓝皮肤 + 白色肚皮与白色下颌',
      '深蓝大眼双高光 + 珊瑚粉腮红',
      '后脑上方小背鳍，不画成头侧耳鳍',
      '身后两瓣尾鳍，至少部分可见',
      '白色纸尿裤 + 小海豚/黄星/波浪线印花',
      '三趾脚掌与无指鳍状小手，双鳍夹/抱/托道具',
      '造型锁只锁角色设计，画风可按渠道切换',
    ],
    flexible:
      '表情、姿势、镜头景别与视角、不遮挡纸尿裤的临时道具、海洋小生物、泡泡/水滴精灵、其他颜色海豚配角、背景配色与场景',
    acting:
      '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾鳍、蓝白配色、纸尿裤本体与印花不变；无手指，用双鳍夹、抱、托、卷住道具。单人主题插画可加不遮挡纸尿裤和印花的临时道具（潜水镜、围巾、雨伞、小书包等），不穿成年人类服装。多角色/家庭场景：主角豚啵啵固定天蓝原样，其他角色同造型同比例，只换身体颜色（深海蓝、柔粉、石板灰蓝、淡紫、暖杏橙、深青绿、青柠绿、薄荷绿、珊瑚红、鹅黄），不加帽子/领结/围裙/眼镜等配饰，不用体型区分；配角不抢主体。',
    notes:
      '豚啵啵是账号主 IP，英文名 Tun Bobo，中性萌宠；始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚+黄星+两条波浪线；默认漫画/重绘用复古图鉴墨线淡彩，头像/主页背景/收尾图/封面等品牌资产用亮面厚涂，两套画风只共用造型锁；临时配饰不能遮挡纸尿裤本体与印花；家族配色见 DOLPHIN_FAMILY_VARIANTS。',
    tags: ['治愈', '萌系', '拟人', '海豚宝宝', '复古图鉴', '墨线淡彩', 'IP 形象', '贴纸'],
    redrawUseOwnStyle: false,
    persona: { ...DOLPHIN_PERSONA, boundaries: [...DOLPHIN_PERSONA.boundaries] },
    expressions: DOLPHIN_EXPRESSIONS.map((item) => ({ ...item })),
    poses: DOLPHIN_POSES.map((item) => ({ ...item })),
    shots: DOLPHIN_SHOTS.map((item) => ({ ...item, referenceIds: [] })),
    generation: {
      ...DEFAULT_GENERATION_OPTIONS,
      negativePrompt: DOLPHIN_NEGATIVE_PROMPT,
      consistency: { ...DEFAULT_GENERATION_OPTIONS.consistency },
    },
    threeViewsInitialized: true,
  }
}

const LEGACY_DOLPHIN_PROFILE = {
  name: '豚啵啵',
  species: '拟人 · Q 版海豚宝宝',
  proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
  face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红、张嘴大笑；头顶后侧小背鳍；默认明朗好奇的笑脸',
  outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
  markers:
    '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
  lineStyle: '亮面厚涂卡通，清晰深蓝描边，柔和渐变高光与轻微立体体积，圆润光滑；无纸纹、无彩铅线、无水彩颗粒',
  flexible: '表情、姿势、手里道具、背景配色、场景',
  acting:
    '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾巴和配色不变；多角色场景只通过身体颜色区分，不加帽子、领结、围裙等额外配饰。',
  notes:
    '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；画面里默认不出现第二角色。',
}

const LEGACY_DOLPHIN_SHOTS = ['dolphin-cover', 'dolphin-front', 'dolphin-side', 'dolphin-back']

/** 只有未被用户改过的旧版亮面内置豚啵啵角色卡才允许自动升级。 */
export function isUnmodifiedLegacyDolphin(card: CharacterCard): boolean {
  for (const [key, value] of Object.entries(LEGACY_DOLPHIN_PROFILE)) {
    if ((card as unknown as Record<string, unknown>)[key] !== value) return false
  }
  if (card.tags.includes('复古图鉴') || card.tags.includes('墨线淡彩')) return false
  if (card.shots.map((shot) => shot.id).join(',') !== LEGACY_DOLPHIN_SHOTS.join(',')) return false
  if (
    card.expressions.map((item) => item.id).join(',') !==
    'dolphin-expr-happy,dolphin-expr-shocked,dolphin-expr-worried,dolphin-expr-focused,dolphin-expr-sleepy'
  ) {
    return false
  }
  if (
    card.poses.map((item) => item.id).join(',') !==
    'dolphin-pose-wave,dolphin-pose-akimbo,dolphin-pose-run,dolphin-pose-sit'
  ) {
    return false
  }
  return true
}

const GLOSSY_DOLPHIN_V3_PROFILE = {
  name: '豚啵啵',
  species: '拟人 · Q 版海豚宝宝',
  proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
  face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红；头顶后侧小背鳍；默认明朗好奇的笑脸',
  outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
  markers:
    '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
  lineStyle: '亮面厚涂卡通，清晰深蓝描边，柔和渐变高光与轻微立体体积，圆润光滑；无纸纹、无彩铅线、无水彩颗粒',
  style: DOLPHIN_STYLE,
  flexible:
    '表情、姿势、镜头景别与视角、临时配饰（潜水镜、围巾、睡帽、雨伞、小书包等）、海洋小生物、泡泡/水滴精灵、其他颜色海豚或拟人伙伴与一次性配角、水花气泡光影、背景配色与场景',
  acting:
    '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾鳍、蓝白配色、纸尿裤本体与印花不变。可按文案加入临时配饰和场景型装扮道具，但不能遮挡或替换纸尿裤本体，不加成年人类服装。允许按语义出现海洋小生物、泡泡/水滴精灵、其他颜色的海豚或拟人伙伴和一次性配角，配角不抢主体并保持亮面厚涂卡通画法。多角色场景用体型、配色和位置区分。',
  notes:
    '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；临时配饰和配角可按文案出现但不能改变本体结构与识别锚点；亮面厚涂卡通是统一画风。',
}
const GLOSSY_DOLPHIN_V3_LOCKS = [
  '2 头身大头小身比例',
  '海豚蓝皮肤 + 白色肚皮与白色下颌',
  '深蓝大眼双高光 + 珊瑚粉腮红',
  '后脑小背鳍 + 身后两瓣尾鳍',
  '白色纸尿裤 + 小海豚/黄星/波浪线印花',
  '三趾脚掌与无指鳍状小手',
  '亮面厚涂卡通 + 清晰深蓝描边',
]

/** 旧版亮面 v3 内置卡是否未被用户修改；是才能安全升级为默认复古图鉴。 */
export function isUnmodifiedGlossyDolphin(card: CharacterCard): boolean {
  for (const [key, value] of Object.entries(GLOSSY_DOLPHIN_V3_PROFILE)) {
    if ((card as unknown as Record<string, unknown>)[key] !== value) return false
  }
  if (card.locks.join('|') !== GLOSSY_DOLPHIN_V3_LOCKS.join('|')) return false
  if (card.tags.join(',') !== '治愈,萌系,拟人,海豚宝宝,厚涂,亮面,IP 形象,贴纸') return false
  if (card.redrawUseOwnStyle !== true) return false
  return true
}

/** 升级旧版内置卡时只改文本默认值，保留用户已生成的封面与参考图。 */
export function dolphinVintageProfilePatch(): Partial<CharacterDraft> {
  const draft = buildDolphinDraft()
  return {
    lineStyle: draft.lineStyle,
    style: draft.style,
    locks: [...draft.locks],
    acting: draft.acting,
    notes: draft.notes,
    tags: [...draft.tags],
    redrawUseOwnStyle: false,
  }
}

const VINTAGE_DOLPHIN_STYLE = DOLPHIN_VINTAGE_REDRAW_STYLE

const VINTAGE_DOLPHIN_PROFILE = {
  name: '豚啵啵',
  species: '拟人 · Q 版海豚宝宝',
  proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
  face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红；头顶后侧小背鳍；默认明朗好奇的笑脸',
  outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
  markers:
    '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
  lineStyle:
    '复古博物图鉴铜版画墨线与水彩淡彩：棕黑细墨线、交叉排线和点刻阴影、低饱和海豚蓝/暖白/珊瑚粉/旧金黄，保留皮肤柔和高光但不用厚涂卡通和 3D 光泽',
  style: VINTAGE_DOLPHIN_STYLE,
  flexible:
    '表情、姿势、镜头景别与视角、临时配饰（潜水镜、围巾、睡帽、雨伞、小书包等）、海洋小生物、泡泡/水滴精灵、其他颜色海豚或拟人伙伴与一次性配角、水花气泡光影、背景配色与场景',
  acting:
    '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾鳍、蓝白配色、纸尿裤本体与印花不变。可按文案加入临时配饰和场景型装扮道具，但不能遮挡或替换纸尿裤本体，不加成年人类服装。允许按语义出现海洋小生物、泡泡/水滴精灵、其他颜色的海豚或拟人伙伴和一次性配角，配角不抢主体并保持复古图鉴画法。多角色场景用体型、配色和位置区分。',
  notes:
    '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；临时配饰和配角可按文案出现但不能改变本体结构与识别锚点；复古图鉴墨线淡彩是统一画风。',
}

/** 上一轮未修改的复古图鉴 v2 内置卡也需要自动升级到基于用户原图的 v3。 */
export function isUnmodifiedVintageDolphin(card: CharacterCard): boolean {
  for (const [key, value] of Object.entries(VINTAGE_DOLPHIN_PROFILE)) {
    if ((card as unknown as Record<string, unknown>)[key] !== value) return false
  }
  if (card.tags.join(',') !== '治愈,萌系,拟人,海豚宝宝,复古图鉴,墨线淡彩,IP 形象,贴纸') return false
  if (
    card.shots.map((shot) => shot.id).join(',') !==
    'dolphin-cover,dolphin-three-view-sheet,dolphin-expression-pose-sheet'
  ) {
    return false
  }
  if (
    card.expressions.map((item) => item.id).join(',') !==
    'dolphin-expr-happy,dolphin-expr-shocked,dolphin-expr-worried,dolphin-expr-focused,dolphin-expr-sleepy,dolphin-expr-proud,dolphin-expr-shy,dolphin-expr-curious'
  ) {
    return false
  }
  if (
    card.poses.map((item) => item.id).join(',') !==
    'dolphin-pose-wave,dolphin-pose-akimbo,dolphin-pose-run,dolphin-pose-sit,dolphin-pose-lie,dolphin-pose-jump'
  ) {
    return false
  }
  return true
}

const CURRENT_V3_DOLPHIN_PROFILE = {
  name: '豚啵啵',
  species: '拟人 · Q 版海豚宝宝',
  proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
  face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红；头顶后侧小背鳍；默认明朗好奇的笑脸',
  outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
  markers:
    '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
  lineStyle:
    '复古图鉴铜版画墨线与水彩淡彩：棕黑细墨线、交叉排线和点刻阴影、低饱和海豚蓝/暖白/珊瑚粉/旧金黄，保留皮肤柔和高光但不用厚涂卡通和 3D 光泽',
  style: DOLPHIN_VINTAGE_REDRAW_STYLE,
  flexible:
    '表情、姿势、镜头景别与视角、临时配饰（潜水镜、围巾、睡帽、雨伞、小书包等）、海洋小生物、泡泡/水滴精灵、其他颜色海豚或拟人伙伴与一次性配角、水花气泡光影、背景配色与场景',
  acting:
    '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾鳍、蓝白配色、纸尿裤本体与印花不变。可按文案加入临时配饰和场景型装扮道具，但不能遮挡或替换纸尿裤本体，不加成年人类服装。允许按语义出现海洋小生物、泡泡/水滴精灵、其他颜色的海豚或拟人伙伴和一次性配角，配角不抢主体并保持复古图鉴墨线淡彩画法。多角色场景用体型、配色和位置区分。',
  notes:
    '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；临时配饰和配角可按文案出现但不能改变本体结构与识别锚点；默认使用复古图鉴墨线淡彩，角色参考图的亮面 3D 只约束造型与配色。',
}

const CURRENT_V3_DOLPHIN_LOCKS = [
  '2 头身大头小身比例',
  '海豚蓝皮肤 + 白色肚皮与白色下颌',
  '深蓝大眼双高光 + 珊瑚粉腮红',
  '后脑小背鳍 + 身后两瓣尾鳍',
  '白色纸尿裤 + 小海豚/黄星/波浪线印花',
  '三趾脚掌与无指鳍状小手',
  '复古图鉴铜版画墨线 + 低饱和淡彩',
]

const CURRENT_V3_DOLPHIN_SHOT_IDS = ['dolphin-cover', 'dolphin-three-view-sheet', 'dolphin-expression-pose-sheet']
const CURRENT_V3_DOLPHIN_EXPRESSION_IDS = [
  'dolphin-expr-happy',
  'dolphin-expr-shocked',
  'dolphin-expr-worried',
  'dolphin-expr-focused',
  'dolphin-expr-sleepy',
  'dolphin-expr-proud',
  'dolphin-expr-shy',
  'dolphin-expr-curious',
]
const CURRENT_V3_DOLPHIN_POSE_IDS = [
  'dolphin-pose-wave',
  'dolphin-pose-akimbo',
  'dolphin-pose-run',
  'dolphin-pose-sit',
  'dolphin-pose-lie',
  'dolphin-pose-jump',
]

/** 上一轮复古图鉴 v3 未修改的豚啵啵卡，可安全升级到 v4 完整设定。 */
export function isUnmodifiedCurrentDolphin(card: CharacterCard): boolean {
  for (const [key, value] of Object.entries(CURRENT_V3_DOLPHIN_PROFILE)) {
    if ((card as unknown as Record<string, unknown>)[key] !== value) return false
  }
  if (card.tags.join(',') !== '治愈,萌系,拟人,海豚宝宝,复古图鉴,墨线淡彩,IP 形象,贴纸') return false
  if (card.locks.join('|') !== CURRENT_V3_DOLPHIN_LOCKS.join('|')) return false
  if (card.shots.map((shot) => shot.id).join(',') !== CURRENT_V3_DOLPHIN_SHOT_IDS.join(',')) return false
  if (card.expressions.map((item) => item.id).join(',') !== CURRENT_V3_DOLPHIN_EXPRESSION_IDS.join(',')) {
    return false
  }
  if (card.poses.map((item) => item.id).join(',') !== CURRENT_V3_DOLPHIN_POSE_IDS.join(',')) return false
  if (card.redrawUseOwnStyle !== false) return false
  return true
}
