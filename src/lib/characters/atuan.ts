import { DEFAULT_GENERATION_OPTIONS } from '../generation/types.ts'
import type { CharacterAsset, CharacterColor, CharacterDraft, CharacterPersona, CharacterShot } from './types.ts'

/** 阿团内置角色的稳定镜头 id；seed 用它把生成图挂回对应镜头。 */
export const ATUAN_SHOT_IDS = {
  cover: 'atuan-cover',
  front: 'atuan-front',
  side: 'atuan-side',
  back: 'atuan-back',
  expression: 'atuan-expression',
  outfit: 'atuan-outfit',
  props: 'atuan-props',
  poses: 'atuan-poses',
  comic: 'atuan-comic',
} as const

export const ATUAN_STYLE =
  'Warm hand-drawn Chinese picture-book illustration for a chibi comic IP. Soft dark-brown line art with a slight hand-drawn wobble, flat cel shading with light watercolor wash, muted earthy palette, subtle rice-paper grain and vintage print texture, gentle warm light, clean composition.'

const CHARACTER =
  'An original chibi ancient-Chinese girl named Atuan: about 2.5 heads tall, big round head, chubby cheeks, small pouty mouth, half-lidded droopy deadpan eyes, thin soft eyebrows, a tiny light-brown tear mole under her left eye, straight blunt bangs, dark brown-black hair in two high round buns, each bun pinned with a five-petal flower and a long tassel ribbon. She wears a cross-collar hanfu with wide sleeves, cream trim and a tiny floral pattern, a sash tied at the waist, a long skirt and cloth shoes. Default mood: sleepy, lazy, quietly resigned.'

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no extra limbs, no deformed hands, no second character.'

function panel(...parts: string[]): string {
  return parts.join('\n\n')
}

const ATUAN_PALETTE: CharacterColor[] = [
  { id: 'atuan-hair', name: '墨发', role: 'primary', hex: '#33251f' },
  { id: 'atuan-skin', name: '暖肤', role: 'secondary', hex: '#f7dcc6' },
  { id: 'atuan-green', name: '灰绿衣裙', role: 'primary', hex: '#7e9789' },
  { id: 'atuan-red', name: '砖红点缀', role: 'accent', hex: '#a8543f' },
  { id: 'atuan-pink', name: '藕粉点缀', role: 'accent', hex: '#dca09b' },
  { id: 'atuan-paper', name: '宣纸底', role: 'secondary', hex: '#e8d6b6' },
]

export const ATUAN_PERSONA: CharacterPersona = {
  personality: '懒散怕麻烦，嘴硬心软；平时能躺不坐，遇到正事会突然靠谱。',
  voice: '短句，先叹气再开口；少用感叹号；口头禅是「算了」「麻烦」「再睡一会儿」。',
  background: '古代小镇书塾里打杂的少女，靠抄书、跑腿和替人看摊换饭吃；低魔日常世界，没有金手指。',
  boundaries: [
    '不卖萌式大笑，不灌鸡汤',
    '不主动热情，不突然变外向',
    '不涉暴力、血腥和低俗暗示',
    '不打破第四面墙，不出现现代网络梗',
  ],
}

export const ATUAN_EXPRESSIONS: CharacterAsset[] = [
  {
    id: 'atuan-expr-sleepy',
    name: '没睡醒',
    description: '眼皮半垂，眼神散焦，嘴角自然下垂，整个人还没上线。',
    imageId: null,
  },
  {
    id: 'atuan-expr-deadpan',
    name: '无语',
    description: '半睁眼直视前方，眉毛不动，嘴角抿平，像在看一件很蠢的事。',
    imageId: null,
  },
  {
    id: 'atuan-expr-pout',
    name: '生气鼓脸',
    description: '脸颊鼓起，眉毛压低，眼睛瞪圆但仍带困意，嘴巴抿成一条线。',
    imageId: null,
  },
  {
    id: 'atuan-expr-hungry',
    name: '饿',
    description: '眼睛盯着食物发直，嘴巴微张，嘴角有一点口水，手不自觉往前伸。',
    imageId: null,
  },
  {
    id: 'atuan-expr-broke',
    name: '穷哭',
    description: '眼角挂泪，眉毛八字下垂，嘴巴扁着，像在算还剩几个铜板。',
    imageId: null,
  },
  {
    id: 'atuan-expr-shocked',
    name: '震惊',
    description: '眼睛突然睁大，瞳孔缩小，嘴巴张成小圆，呆毛竖起。',
    imageId: null,
  },
  {
    id: 'atuan-expr-wronged',
    name: '委屈',
    description: '眼角含泪，嘴角向下撇，脸颊微鼓，眼神向上瞟。',
    imageId: null,
  },
  {
    id: 'atuan-expr-hopeful',
    name: '期待',
    description: '眼睛发亮，双手在胸前合十，嘴角小幅上扬，身体微微前倾。',
    imageId: null,
  },
  {
    id: 'atuan-expr-smug',
    name: '小得意',
    description: '眼睛眯成一条缝，嘴角单边上挑，下巴微抬，肩膀放松。',
    imageId: null,
  },
]

export const ATUAN_POSES: CharacterAsset[] = [
  {
    id: 'atuan-pose-desk',
    name: '趴桌',
    description: '整个人趴在矮桌上，脸贴着手臂，另一只手还搭在书页上。',
    imageId: null,
  },
  {
    id: 'atuan-pose-hug-knees',
    name: '抱膝坐',
    description: '坐在地上抱住双膝，下巴搁在膝盖上，身体缩成一团。',
    imageId: null,
  },
  {
    id: 'atuan-pose-read',
    name: '托腮看书',
    description: '坐在矮桌前单手托腮，另一只手翻书，眼神没离开纸面。',
    imageId: null,
  },
  {
    id: 'atuan-pose-yawn',
    name: '打哈欠',
    description: '站着伸懒腰打哈欠，一手捂嘴，一手举过头顶，身体后仰。',
    imageId: null,
  },
  {
    id: 'atuan-pose-basket',
    name: '抱篮子',
    description: '双手抱着竹篮，身体微微后仰保持平衡，脚步有点晃。',
    imageId: null,
  },
  {
    id: 'atuan-pose-trip',
    name: '绊倒',
    description: '被石头绊到，身体前倾，双臂乱挥，布包飞在半空，表情惊慌。',
    imageId: null,
  },
]

interface ShotInput {
  id: string
  purpose: string
  prompt: string
  size: string
  role: 'cover' | 'reference'
  view: 'front' | 'side' | 'back' | null
}

function shot(input: ShotInput): CharacterShot {
  return {
    ...input,
    promptMode: 'full',
    negativePrompt: null,
    seed: null,
    referenceIds: [],
    candidateCount: 1,
  }
}

/** 与 artifacts/ip/atuan 图片包一致的 9 个镜头。 */
export const ATUAN_SHOTS: CharacterShot[] = [
  shot({
    id: ATUAN_SHOT_IDS.cover,
    purpose: '封面 / 主视觉',
    size: '1024x1536',
    role: 'cover',
    view: null,
    prompt: panel(
      ATUAN_STYLE,
      'Character key visual, full-body three-quarter standing pose, slightly slouched, holding a thread-bound book under one arm, looking at the viewer with a sleepy unimpressed stare.',
      CHARACTER,
      'Outfit palette: dusty green with cream accents.',
      'Plain warm rice-paper beige background with a soft vignette, generous empty space above her head for a title, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.front,
    purpose: '三视图 · 正面',
    size: '1024x1536',
    role: 'reference',
    view: 'front',
    prompt: panel(
      ATUAN_STYLE,
      'Character model sheet, full-body front view, standing straight in a neutral relaxed pose, arms slightly away from the body, feet a little apart, head-to-toe fully visible, facing the camera. Both hands are empty and relaxed at her sides; no book and no props in this model sheet.',
      CHARACTER,
      'Match the reference exactly: same face, hairstyle, hair ornaments, outfit, colors, accessories and body proportions. Outfit palette: dusty green with cream accents.',
      'Plain light warm-gray background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.side,
    purpose: '三视图 · 侧面',
    size: '1024x1536',
    role: 'reference',
    view: 'side',
    prompt: panel(
      ATUAN_STYLE,
      'Character model sheet, full-body side profile view facing left, standing straight in a neutral relaxed pose, arms slightly away from the body, head-to-toe fully visible. Both hands are empty and relaxed at her sides; no book and no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same face, hairstyle, hair ornaments, outfit, colors, accessories and body proportions. Outfit palette: dusty green with cream accents.',
      'Plain light warm-gray background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.back,
    purpose: '三视图 · 背面',
    size: '1024x1536',
    role: 'reference',
    view: 'back',
    prompt: panel(
      ATUAN_STYLE,
      'Character model sheet, full-body back view facing away from the camera, standing straight in a neutral relaxed pose, arms slightly away from the body, head-to-toe fully visible, the two hair buns and tassel ribbons clearly visible from behind. Both hands are empty and relaxed at her sides; no book and no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same hairstyle, hair ornaments, outfit, colors, accessories and body proportions. Outfit palette: dusty green with cream accents.',
      'Plain light warm-gray background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.expression,
    purpose: '表情设定集',
    size: '1536x1024',
    role: 'reference',
    view: null,
    prompt: panel(
      ATUAN_STYLE,
      'Character expression sheet: a clean 3x3 grid of nine head-and-shoulders portraits of the same character, identical scale, identical lighting, evenly spaced on a plain warm rice-paper background.',
      CHARACTER,
      'Expressions, left to right then top to bottom: 1 sleepy half-lidded, 2 deadpan unimpressed, 3 annoyed pout, 4 hungry staring at food, 5 broke and teary, 6 shocked wide eyes, 7 wronged teary pout, 8 hopeful with praying hands, 9 tiny smug smirk.',
      'Keep the face shape, bangs, two buns, flower pins and tassels identical in every cell. Match the references exactly.',
      'No text, no labels, no numbers, no grid lines, no watermark, no extra characters.',
      '3:2 horizontal.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.outfit,
    purpose: '服装设定集',
    size: '1536x1024',
    role: 'reference',
    view: null,
    prompt: panel(
      ATUAN_STYLE,
      'Character outfit sheet: three full-body front views of the same character standing in a row, evenly spaced, same face, hairstyle, hair ornaments and 2.5-head proportions.',
      CHARACTER,
      'Left outfit: dusty green hanfu with cream trim. Middle outfit: brick-red hanfu with cream trim and a dark sash. Right outfit: lotus-pink hanfu with a pale green sash. All three share the cross collar, wide sleeves, long skirt and cloth shoes.',
      'Plain warm rice-paper background, soft even lighting, full body head-to-toe visible in each version. Match the references exactly for the character design. No held props in this outfit sheet; hands are empty.',
      'No text, no labels, no numbers, no watermark, no border, no extra characters.',
      '3:2 horizontal.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.props,
    purpose: '标志物 / 道具设定',
    size: '1536x1024',
    role: 'reference',
    view: null,
    prompt: panel(
      ATUAN_STYLE,
      'Prop and accessory design sheet for this character, eight objects arranged in a neat 4x2 grid on a warm rice-paper background, soft shadows, muted earthy palette.',
      'Objects: a pair of five-petal flower hairpins with long tassels; a thread-bound Chinese book; a round silk fan; a small paper lantern; a woven bamboo basket; a bundle wrapped in floral cloth; a string of copper coins; a tiny cloth pouch.',
      'Show the objects only, no character. Keep the same palette and line style as the reference image.',
      'No text, no labels, no numbers, no watermark, no border, no hands, no extra objects.',
      '3:2 horizontal.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.poses,
    purpose: '动作 / 姿势库',
    size: '1536x1024',
    role: 'reference',
    view: null,
    prompt: panel(
      ATUAN_STYLE,
      'Character pose sheet: a clean 3x2 grid of six full-body poses of the same character on a plain warm rice-paper background, evenly spaced, identical scale.',
      CHARACTER,
      'Poses, left to right then top to bottom: 1 sitting at a low desk reading a book; 2 slumped face-down on the desk; 3 sitting on the floor hugging her knees; 4 standing and yawning behind a round fan; 5 carrying a bamboo basket with both hands; 6 tripping over a stone, arms flailing, cloth bundle flying.',
      'Keep the face, bangs, two buns, flower pins, tassels, outfit and 2.5-head proportions identical in every pose. Match the references exactly. Outfit palette: dusty green with cream accents.',
      'No text, no labels, no numbers, no grid lines, no watermark, no extra characters.',
      '3:2 horizontal.',
    ),
  }),
  shot({
    id: ATUAN_SHOT_IDS.comic,
    purpose: '双格漫画样张',
    size: '1024x1536',
    role: 'reference',
    view: null,
    prompt: panel(
      ATUAN_STYLE,
      'A vertical two-panel meme comic page, two stacked panels of equal height separated by a thin cream gutter, warm ancient-Chinese domestic interior, rice-paper texture, muted earthy colors.',
      CHARACTER,
      'Top panel: the girl sits at a low wooden desk reading a thread-bound book, deadpan and sleepy, scrolls and a brush holder nearby. Bottom panel: she has shoved the book under a wobbling table leg and lies slumped on the desk with her cheek on her arms, eyes half closed, thoroughly done with everything.',
      'Each panel has an empty cream caption band across the top, left blank for later typography; the illustration must not enter the band. Keep the same character, outfit, hairstyle and proportions in both panels. Match the references exactly.',
      'No text, no letters, no numbers, no speech bubbles, no watermark, no logo, no extra characters, no extra panels.',
      '2:3 vertical.',
    ),
  }),
]

/** 内置示例角色：阿团，Q 版古风摆烂少女。 */
export function buildAtuanDraft(): CharacterDraft {
  return {
    name: '阿团',
    species: '人类 · Q 版古风少女',
    proportion: '约 2.5 头身，头大脸圆，肩窄，四肢短圆，小手小脚',
    face: '圆脸、肉感脸颊、齐刘海、深棕黑发；半睁的下垂眼、细眉、小嘴微抿；左眼下方一颗浅褐泪痣；默认没睡醒的丧萌表情',
    palette: ATUAN_PALETTE.map((color) => ({ ...color })),
    outfit: '交领右衽短襦、宽袖、及踝长裙，腰封打结；灰绿、砖红、藕粉三套常用配色，米白细边与小花暗纹；软底布鞋',
    markers: '左右各一的高丸子头；每侧五瓣花簪 + 长流苏发带；齐刘海；半睁眼；圆脸',
    lineStyle: '细软深褐线稿，轻微手绘抖动；平涂为主，少量水彩晕染与纸纹颗粒；低饱和暖色，无厚涂高光',
    style: ATUAN_STYLE,
    locks: [
      '左右各一的高丸子头与齐刘海',
      '半睁下垂眼与圆脸肉颊',
      '每侧五瓣花簪 + 流苏发带',
      '2.5 头身短圆四肢',
      '暖米色宣纸底与低饱和土色',
      '面部保持丧萌，不卖萌式大笑；身体可以夸张',
    ],
    flexible: '表情幅度、姿势、手里道具、服装配色与纹样、场景',
    acting:
      '脸保持丧萌，不卖萌式大笑；身体允许夸张的肢体喜剧；先定情境和道具，再定重心和手；手要露出来并抓住道具；不要站桩，用 3/4 侧或动作中段。',
    notes:
      '内置示例：同风格原创 Q 版古风角色；情绪基线是懒、丧、无语；动作可以夸张，但头身比不变；画面里不出现第二角色。',
    tags: ['古风', 'Q版', '摆烂', '丧萌', '表情包', '双格漫画', '治愈', '日常'],
    persona: { ...ATUAN_PERSONA, boundaries: [...ATUAN_PERSONA.boundaries] },
    expressions: ATUAN_EXPRESSIONS.map((item) => ({ ...item })),
    poses: ATUAN_POSES.map((item) => ({ ...item })),
    shots: ATUAN_SHOTS.map((item) => ({ ...item, referenceIds: [] })),
    generation: {
      ...DEFAULT_GENERATION_OPTIONS,
      consistency: { ...DEFAULT_GENERATION_OPTIONS.consistency },
    },
    threeViewsInitialized: true,
  }
}
