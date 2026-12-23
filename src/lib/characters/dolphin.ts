import { DEFAULT_GENERATION_OPTIONS } from '../generation/types.ts'
import type { CharacterAsset, CharacterColor, CharacterDraft, CharacterPersona, CharacterShot } from './types.ts'

/** 豚啵啵内置角色的稳定镜头 id；seed 用它把生成图挂回对应镜头。 */
export const DOLPHIN_SHOT_IDS = {
  cover: 'dolphin-cover',
  front: 'dolphin-front',
  side: 'dolphin-side',
  back: 'dolphin-back',
} as const

export const DOLPHIN_STYLE =
  'Clean glossy digital cartoon illustration, thick soft painterly shading. Crisp dark-blue outlines, glossy ocean-blue skin, big sparkling eyes with double white highlights, soft coral-pink cheek blush, bright saturated colors, high-end mascot render, smooth shapes with subtle 3D softness. No paper texture, no sketch lines, no watercolor grain, no rough brush strokes, no photo texture.'

const CHARACTER =
  'An original chibi anthropomorphic baby dolphin character named Tun Bobo (豚啵啵): about 2 heads tall with a big round head and a small body, round dolphin head with a short rounded beak and white lower jaw, smooth glossy ocean-blue skin with a white belly, big dark-navy eyes with double white highlights, soft coral-pink cheek blush, a small rounded dorsal fin behind the head on the back, short rounded flipper-like arms with no fingers, short chubby legs with three-toed feet, and a small two-lobed dolphin tail fluke behind. It wears only a white diaper with light-blue trim and light-blue side tabs, printed on the front with a tiny blue dolphin, one yellow star and two light-blue wavy lines. It is clearly a dolphin, not a human: no human skin, no human hair, no human ears, no human face, no human hands. Default mood: bright, friendly, curious and gently playful.'

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no human child, no human skin, no human hair, no human ears, no extra limbs, no extra fingers, no deformed hands, no sharp teeth, no shirt, no collar, no shoes, no hat, no second character.'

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

export const DOLPHIN_PERSONA: CharacterPersona = {
  personality: '明朗、友好、好奇、爱玩；情绪基线是开朗治愈，遇到职场和家庭小事时会认真吐槽两句。',
  voice: '短句，语气轻快，偶尔自嘲；不端着，不讲大道理，像身边那个爱画画的蓝色小海豚朋友。',
  background: '一只住在人类世界的蓝色小海豚，观察并记录人类在办公室、家庭和日常生活里的小事。',
  boundaries: [
    '不画成人脸、人类头发或人类皮肤',
    '不改变海豚头身比、吻部、背鳍、尾巴和纸尿裤',
    '不出现第二角色（多角色场景按用户提供的配色方案区分）',
    '不涉暴力、血腥和低俗暗示',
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
    description: '眉毛八字下垂，眼睛水汪汪，嘴角向下，双手/双鳍收在胸前。',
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
      'Character model sheet, full-body front view, standing upright on two short legs facing the camera in a neutral relaxed pose, arms slightly away from the body, feet a little apart, the two-lobed dolphin tail peeking from behind, head-to-toe fully visible. Empty hands, no props in this model sheet.',
      CHARACTER,
      'Match the reference exactly: same dolphin head, beak, eyes, cheek blush, dorsal fin behind the head, white diaper with light-blue trim and side tabs, tiny dolphin/star/wave print, tail, body proportions, colors and style.',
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
      'Character model sheet, strict 90-degree side profile view facing left, only one eye and one cheek visible, standing upright in a neutral relaxed pose, arms relaxed at the sides, the short rounded beak pointing left, the small rounded dorsal fin behind the head, the white diaper with light-blue side tab and the two-lobed dolphin tail clearly visible in profile, head-to-toe fully visible. Empty hands, no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same dolphin head, beak, eyes, cheek blush, dorsal fin behind the head, white diaper with light-blue trim and side tabs, tail, body proportions, colors and style.',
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
      'Character model sheet, full-body back view facing directly away from the camera, standing upright in a neutral relaxed pose, arms relaxed at the sides, the smooth ocean-blue back of the head, the small rounded dorsal fin behind the head, the white diaper waistband and back, and the two-lobed dolphin tail clearly visible from behind, head-to-toe fully visible. Empty hands, no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same dolphin head, dorsal fin behind the head, white diaper with light-blue trim, tail, body proportions, colors and style.',
      'Plain pure white background, soft even lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
]

export function buildDolphinDraft(): CharacterDraft {
  return {
    name: '豚啵啵',
    species: '拟人 · Q 版海豚宝宝',
    proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
    face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红、张嘴大笑；头顶后侧小背鳍；默认明朗好奇的笑脸',
    palette: DOLPHIN_PALETTE.map((color) => ({ ...color })),
    outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
    markers:
      '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
    lineStyle: '亮面厚涂卡通，清晰深蓝描边，柔和渐变高光与轻微立体体积，圆润光滑；无纸纹、无彩铅线、无水彩颗粒',
    style: DOLPHIN_STYLE,
    locks: [
      '2 头身大头小身比例',
      '海豚蓝皮肤 + 白色肚皮与白色下颌',
      '深蓝大眼双高光 + 珊瑚粉腮红',
      '后脑小背鳍 + 身后两瓣尾鳍',
      '白色纸尿裤 + 小海豚/黄星/波浪线印花',
      '三趾脚掌与无指鳍状小手',
      '亮面厚涂卡通 + 清晰深蓝描边',
    ],
    flexible: '表情、姿势、手里道具、背景配色、场景',
    acting:
      '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾巴和配色不变；多角色场景只通过身体颜色区分，不加帽子、领结、围裙等额外配饰。',
    notes:
      '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；画面里默认不出现第二角色。',
    tags: ['治愈', '萌系', '拟人', '海豚宝宝', '厚涂', '亮面', 'IP 形象', '贴纸'],
    persona: { ...DOLPHIN_PERSONA, boundaries: [...DOLPHIN_PERSONA.boundaries] },
    expressions: DOLPHIN_EXPRESSIONS.map((item) => ({ ...item })),
    poses: DOLPHIN_POSES.map((item) => ({ ...item })),
    shots: DOLPHIN_SHOTS.map((item) => ({ ...item, referenceIds: [] })),
    generation: {
      ...DEFAULT_GENERATION_OPTIONS,
      consistency: { ...DEFAULT_GENERATION_OPTIONS.consistency },
    },
    threeViewsInitialized: true,
  }
}
