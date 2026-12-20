/**
 * 小河马 IP 图片包生成器（01 暖水彩绘本 / 08 日系软萌）。
 * 以 artifacts/ip/hema/styles 里的两张探索样图作为角色参考，
 * 分别为两种风格生成完整 10 张图片、角色卡、清单与预览页。
 *
 * 用法：
 *   node scripts/ip-hema-packs.mjs                          # 生成两套（已有文件跳过）
 *   node scripts/ip-hema-packs.mjs --style watercolor       # 只生成一套
 *   node scripts/ip-hema-packs.mjs --only cover,front --force
 *   node scripts/ip-hema-packs.mjs --quality medium
 *
 * 依赖：pnpm dev 或 pnpm preview 已启动，且 .env 配好图片端点。
 */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LOCAL_BASE = 'http://127.0.0.1:5173/api/relay/v1'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}
const FORCE = flag('force')
const ONLY = (value('only') ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)
const QUALITY = value('quality') ?? 'high'
const STYLE_FILTER = (value('style') ?? 'watercolor,anime')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)

async function readEnv() {
  const raw = await readFile(join(ROOT, '.env'), 'utf8')
  const map = {}
  for (const line of raw.split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (!match) continue
    map[match[1]] = match[2].replace(/^["']|["']$/g, '')
  }
  return map
}

const ENV = await readEnv()
const MODEL = ENV.VITE_DEFAULT_MODEL?.trim() || 'gpt-image-2.6'
const BASE_URL = (ENV.VITE_DEFAULT_BASE_URL ?? '/api/relay/v1').trim()
const ENDPOINT = BASE_URL.startsWith('http')
  ? BASE_URL
  : `${LOCAL_BASE.replace(/\/api\/relay\/v1$/, '')}${BASE_URL}`

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no speech bubbles, no extra limbs, no deformed hands, no second character.'

const REFERENCE_RULE =
  'Reference images define only this character’s face, muzzle, ears, hair tufts, body proportions, outfit, colors and art style. Do not copy their composition, background, captions or watermark. Follow the layout requested below.'

// ---------- 01 暖水彩绘本 ----------

const WATERCOLOR_STYLE =
  'Warm hand-painted Chinese picture-book illustration for a chibi comic IP. Soft watercolor and colored-pencil texture on cream paper, warm dark-brown hand-drawn line art with gentle tapered strokes, softly blended flat washes with subtle rice-paper grain, low-saturation cozy palette of cream, warm gray, dusty pink and sage green, soft warm daylight.'

const WATERCOLOR_CHARACTER =
  'An original chibi baby hippo named Xiao Hema: about 2.5 heads tall, big round head and plump pear-shaped body, wide rounded hippo muzzle with two tiny nostrils, small round ears, tiny dark-brown dot eyes, oval rosy-pink cheeks, three tiny curly hair tufts on top tied with a cream band, warm lavender-gray skin with a pale cream belly, short stubby limbs, small rounded feet with three tiny toes. Mood: gentle, warm, a little slow and shy. Default outfit: a soft cream knit scarf.'

const WATERCOLOR_SHOTS = [
  {
    id: 'cover',
    file: '01-cover.png',
    purpose: '封面 / 主视觉',
    size: '1024x1536',
    role: 'cover',
    view: null,
    refs: ['style-ref'],
    prompt: [
      WATERCOLOR_STYLE,
      'Character key visual, full-body three-quarter standing pose, plump and slightly shy, holding a small warm cream mug with both paws at chest height, looking at the viewer with a gentle sleepy smile.',
      WATERCOLOR_CHARACTER,
      'Plain warm cream rice-paper background with a soft vignette and subtle paper grain, generous empty space above the head for a title, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'front',
    file: '02-three-view-front.png',
    purpose: '三视图 · 正面',
    size: '1024x1536',
    role: 'reference',
    view: 'front',
    refs: ['cover'],
    prompt: [
      WATERCOLOR_STYLE,
      'Character model sheet, full-body front view, standing straight in a neutral relaxed pose, arms slightly away from the plump body, feet a little apart, head-to-toe fully visible, facing the camera. Both paws are empty and relaxed at the sides; no mug and no props in this model sheet.',
      WATERCOLOR_CHARACTER,
      'Match the reference exactly: same face, muzzle, ears, hair tufts, body proportions, colors, scarf and line style.',
      'Plain light warm-gray background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'side',
    file: '03-three-view-side.png',
    purpose: '三视图 · 侧面',
    size: '1024x1536',
    role: 'reference',
    view: 'side',
    refs: ['cover', 'front'],
    prompt: [
      WATERCOLOR_STYLE,
      'Character model sheet, full-body side profile view facing left, standing straight in a neutral relaxed pose, arms slightly away from the plump body, head-to-toe fully visible. Both paws are empty and relaxed at the sides; no mug and no props in this model sheet.',
      WATERCOLOR_CHARACTER,
      'Match the references exactly: same face, muzzle, ears, hair tufts, body proportions, colors, scarf and line style.',
      'Plain light warm-gray background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'back',
    file: '04-three-view-back.png',
    purpose: '三视图 · 背面',
    size: '1024x1536',
    role: 'reference',
    view: 'back',
    refs: ['cover', 'front'],
    prompt: [
      WATERCOLOR_STYLE,
      'Character model sheet, full-body back view facing away from the camera, standing straight in a neutral relaxed pose, arms slightly away from the plump body, head-to-toe fully visible, the three curly hair tufts and the scarf knot clearly visible from behind. Both paws are empty and relaxed at the sides; no mug and no props in this model sheet.',
      WATERCOLOR_CHARACTER,
      'Match the references exactly: same hair tufts, small ears, body proportions, colors, scarf and line style.',
      'Plain light warm-gray background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'expression',
    file: '05-expression-sheet.png',
    purpose: '表情设定集',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      WATERCOLOR_STYLE,
      'Character expression sheet: a clean 3x3 grid of nine head-and-shoulders portraits of the same character, identical scale, identical lighting, evenly spaced on a plain warm cream background.',
      WATERCOLOR_CHARACTER,
      'Expressions, left to right then top to bottom: 1 gentle sleepy smile, 2 softly content, 3 tiny shy pout, 4 hungry staring at a snack, 5 teary-eyed touched, 6 surprised wide eyes, 7 slightly wronged pout, 8 hopeful with paws together, 9 tiny proud smile.',
      'Keep the face shape, wide muzzle, small ears, three hair tufts and rosy cheeks identical in every cell. Match the references exactly.',
      'No text, no labels, no numbers, no grid lines, no watermark, no extra characters.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'outfit',
    file: '06-outfit-sheet.png',
    purpose: '服装设定集',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      WATERCOLOR_STYLE,
      'Character outfit sheet: three full-body front views of the same character standing in a row, evenly spaced, same face, muzzle, ears, three hair tufts and 2.5-head proportions.',
      WATERCOLOR_CHARACTER,
      'Left outfit: soft cream knit scarf with a pale yellow apron. Middle outfit: sage green overalls over a cream tee. Right outfit: dusty-pink plaid pajamas with cream trim. All three keep the same hippo body shape.',
      'Plain warm cream background, soft even lighting, full body head-to-toe visible in each version. Match the references exactly for the character design. No held props in this outfit sheet; paws are empty.',
      'No text, no labels, no numbers, no watermark, no border, no extra characters.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'props',
    file: '07-props-sheet.png',
    purpose: '标志物 / 道具设定',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      WATERCOLOR_STYLE,
      'Prop and accessory design sheet for this character, eight objects arranged in a neat 4x2 grid on a warm cream paper background, soft shadows, muted warm palette.',
      'Objects: a cream ceramic mug with a small leaf motif; a warm bedside lamp with a pleated shade; a folded dusty-pink knit blanket; a pale yellow umbrella; a small potted green plant; a wooden lunch box; a cream notebook with a ribbon bookmark; a small cloth pouch.',
      'Show the objects only, no character. Keep the same palette and line style as the reference image.',
      'No text, no labels, no numbers, no watermark, no border, no hands, no extra objects.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'poses',
    file: '08-pose-sheet.png',
    purpose: '动作 / 姿势库',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      WATERCOLOR_STYLE,
      'Character pose sheet: a clean 3x2 grid of six full-body poses of the same character on a plain warm cream background, evenly spaced, identical scale.',
      WATERCOLOR_CHARACTER,
      'Poses, left to right then top to bottom: 1 sitting on a sofa reading a book; 2 slumped face-down on a desk daydreaming; 3 standing under a pale yellow umbrella in gentle rain; 4 watering a small potted plant; 5 wrapped in a blanket holding a warm mug; 6 curled up napping on a cushion.',
      'Keep the face, muzzle, ears, three hair tufts, scarf, body proportions and 2.5-head scale identical in every pose. Match the references exactly.',
      'No text, no labels, no numbers, no grid lines, no watermark, no extra characters.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'comic',
    file: '09-two-panel-comic.png',
    purpose: '双格漫画样张',
    size: '1024x1536',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      WATERCOLOR_STYLE,
      'A vertical two-panel comic page, two stacked panels of equal height separated by a thin cream gutter, each panel framed by a thin rounded dark-brown border with a white background, warm cozy domestic interior, cream paper texture, muted warm colors.',
      WATERCOLOR_CHARACTER,
      'Top panel: the little hippo sits at a wooden desk by a window, laptop open, chin resting on both paws, staring at the screen with a tiny overwhelmed sigh; a small mug and a potted plant nearby. Bottom panel: the same hippo has closed the laptop, wrapped itself in a dusty-pink blanket, and holds a warm mug with eyes closed in a quietly content smile; soft afternoon light.',
      'Each panel has an empty white caption band across the top, left blank for later typography; the illustration must not enter the band. Keep the same character, scarf, hair tufts and proportions in both panels. Match the references exactly.',
      'No text, no letters, no numbers, no speech bubbles, no watermark, no logo, no extra characters, no extra panels.',
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'avatar',
    file: '10-avatar.png',
    purpose: '头像 / 图标（附加）',
    size: '1024x1024',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      WATERCOLOR_STYLE,
      'Square character avatar icon, close-up head-and-shoulders portrait, centered, facing the viewer with a gentle warm smile.',
      WATERCOLOR_CHARACTER,
      'Plain warm cream background, soft even lighting.',
      'Match the reference exactly for face, muzzle, ears, hair tufts, colors and line style.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
]

// ---------- 08 日系软萌 ----------

const ANIME_STYLE =
  'Soft Japanese chibi anime illustration, clean warm-brown line art, soft cel shading with gentle airbrushed highlights, pastel palette, luminous gentle eyes, cozy slice-of-life mood, delicate sparkles, cream paper-like background.'

const ANIME_CHARACTER =
  'An original chibi baby hippo named Xiao Hema: about 2.5 heads tall, big round head and plump body, wide rounded hippo muzzle with two tiny nostrils, small round ears, big glossy dark-brown anime eyes with white highlights, soft pink blush, three fluffy lavender hair tufts on top with a pastel-yellow ribbon bow, lavender-gray skin with a cream belly, short stubby limbs with three tiny toes. Default outfit: a fluffy cream knit cardigan and a pale pink plaid scarf. Mood: shy, sweet and gentle.'

const ANIME_SHOTS = [
  {
    id: 'cover',
    file: '01-cover.png',
    purpose: '封面 / 主视觉',
    size: '1024x1536',
    role: 'cover',
    view: null,
    refs: ['style-ref'],
    prompt: [
      ANIME_STYLE,
      'Character key visual, full-body standing three-quarter pose, holding a small white daisy with both paws near the chest, looking at the viewer with a shy sweet smile.',
      ANIME_CHARACTER,
      'Plain soft cream background with a subtle warm radial glow and tiny sparkles, generous empty space above the head for a title, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'front',
    file: '02-three-view-front.png',
    purpose: '三视图 · 正面',
    size: '1024x1536',
    role: 'reference',
    view: 'front',
    refs: ['cover'],
    prompt: [
      ANIME_STYLE,
      'Character model sheet, full-body front view, standing straight in a neutral relaxed pose, arms slightly away from the body, feet a little apart, head-to-toe fully visible, facing the camera. Both paws are empty and relaxed at the sides; no flower and no props in this model sheet.',
      ANIME_CHARACTER,
      'Match the reference exactly: same face, muzzle, ears, hair tufts, ribbon bow, eyes, body proportions, outfit and colors.',
      'Plain soft cream background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'side',
    file: '03-three-view-side.png',
    purpose: '三视图 · 侧面',
    size: '1024x1536',
    role: 'reference',
    view: 'side',
    refs: ['cover', 'front'],
    prompt: [
      ANIME_STYLE,
      'Character model sheet, full-body side profile view facing left, standing straight in a neutral relaxed pose, arms slightly away from the body, head-to-toe fully visible. Both paws are empty and relaxed at the sides; no flower and no props in this model sheet.',
      ANIME_CHARACTER,
      'Match the references exactly: same face, muzzle, ears, hair tufts, ribbon bow, body proportions, outfit and colors.',
      'Plain soft cream background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'back',
    file: '04-three-view-back.png',
    purpose: '三视图 · 背面',
    size: '1024x1536',
    role: 'reference',
    view: 'back',
    refs: ['cover', 'front'],
    prompt: [
      ANIME_STYLE,
      'Character model sheet, full-body back view facing away from the camera, standing straight in a neutral relaxed pose, arms slightly away from the body, head-to-toe fully visible, the three fluffy hair tufts, ribbon bow and scarf ends clearly visible from behind. Both paws are empty and relaxed at the sides; no props in this model sheet.',
      ANIME_CHARACTER,
      'Match the references exactly: same hair tufts, ribbon bow, small ears, body proportions, outfit and colors.',
      'Plain soft cream background, soft even studio lighting, centered.',
      NO_TEXT,
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'expression',
    file: '05-expression-sheet.png',
    purpose: '表情设定集',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      ANIME_STYLE,
      'Character expression sheet: a clean 3x3 grid of nine head-and-shoulders portraits of the same character, identical scale, identical lighting, evenly spaced on a plain soft cream background.',
      ANIME_CHARACTER,
      'Expressions, left to right then top to bottom: 1 gentle smile, 2 shy blush, 3 small pout, 4 sparkling excited eyes, 5 happy closed-eye smile, 6 surprised wide eyes, 7 teary touched, 8 sleepy half-lidded, 9 tiny proud smile.',
      'Keep the face shape, wide muzzle, small ears, three hair tufts, ribbon bow and rosy cheeks identical in every cell. Match the references exactly.',
      'No text, no labels, no numbers, no grid lines, no watermark, no extra characters.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'outfit',
    file: '06-outfit-sheet.png',
    purpose: '服装设定集',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      ANIME_STYLE,
      'Character outfit sheet: three full-body front views of the same character standing in a row, evenly spaced, same face, muzzle, ears, hair tufts, ribbon bow and 2.5-head proportions.',
      ANIME_CHARACTER,
      'Left outfit: fluffy cream knit cardigan with a pale pink plaid scarf. Middle outfit: pastel yellow hoodie with a cream skirt. Right outfit: dusty-blue sailor-collar dress with white trim. All three keep the same hippo body shape and ribbon bow.',
      'Plain soft cream background, soft even lighting, full body head-to-toe visible in each version. Match the references exactly for the character design. No held props in this outfit sheet; paws are empty.',
      'No text, no labels, no numbers, no watermark, no border, no extra characters.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'props',
    file: '07-props-sheet.png',
    purpose: '标志物 / 道具设定',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      ANIME_STYLE,
      'Prop and accessory design sheet for this character, eight objects arranged in a neat 4x2 grid on a soft cream background, soft shadows, pastel palette.',
      'Objects: a small bouquet of white daisies; a cream ceramic mug with a tiny heart; a pastel-yellow ribbon bow; a plush pink heart pillow; a slice of strawberry shortcake; a pale yellow umbrella; a tiny potted pink flower; a cream notebook with a ribbon bookmark.',
      'Show the objects only, no character. Keep the same palette and line style as the reference image.',
      'No text, no labels, no numbers, no watermark, no border, no hands, no extra objects.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'poses',
    file: '08-pose-sheet.png',
    purpose: '动作 / 姿势库',
    size: '1536x1024',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      ANIME_STYLE,
      'Character pose sheet: a clean 3x2 grid of six full-body poses of the same character on a plain soft cream background, evenly spaced, identical scale.',
      ANIME_CHARACTER,
      'Poses, left to right then top to bottom: 1 sitting on a cushion hugging knees; 2 reading a book at a small desk; 3 holding a small daisy bouquet with both paws; 4 walking under a pastel umbrella; 5 sipping a warm drink with both paws; 6 curled up napping on a plush pillow.',
      'Keep the face, muzzle, ears, three hair tufts, ribbon bow, cardigan, pink plaid scarf, body proportions and 2.5-head scale identical in every pose. Match the references exactly.',
      'No text, no labels, no numbers, no grid lines, no watermark, no extra characters.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'comic',
    file: '09-two-panel-comic.png',
    purpose: '双格漫画样张',
    size: '1024x1536',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      ANIME_STYLE,
      'A vertical two-panel comic page, two stacked panels of equal height separated by a thin cream gutter, each panel framed by a thin rounded warm-brown border with a white background, soft pastel room, cream paper texture.',
      ANIME_CHARACTER,
      'Top panel: the little hippo sits at a desk with a laptop open, chin resting on both paws, looking tired with tiny sigh marks; a mug and a small potted flower nearby. Bottom panel: the same hippo leans back by a sunny window, holding a warm mug with both paws, smiling softly with tiny sparkles around; soft afternoon light.',
      'Each panel has an empty white caption band across the top, left blank for later typography; the illustration must not enter the band. Keep the same character, ribbon bow, cardigan, scarf, hair tufts and proportions in both panels. Match the references exactly.',
      'No text, no letters, no numbers, no speech bubbles, no watermark, no logo, no extra characters, no extra panels.',
      '2:3 vertical.',
    ].join('\n\n'),
  },
  {
    id: 'avatar',
    file: '10-avatar.png',
    purpose: '头像 / 图标（附加）',
    size: '1024x1024',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      ANIME_STYLE,
      'Square character avatar icon, close-up head-and-shoulders portrait, centered, facing the viewer with a shy sweet smile.',
      ANIME_CHARACTER,
      'Plain soft cream background with a subtle warm radial glow, soft even lighting.',
      'Match the reference exactly for face, muzzle, ears, hair tufts, ribbon bow, eyes, colors and line style.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
]

const PACKS = [
  {
    id: 'watercolor',
    name: '暖水彩绘本',
    dir: join(ROOT, 'artifacts', 'ip', 'hema', 'watercolor'),
    styleRef: join(ROOT, 'artifacts', 'ip', 'hema', 'styles', '1-watercolor.png'),
    style: WATERCOLOR_STYLE,
    character: WATERCOLOR_CHARACTER,
    shots: WATERCOLOR_SHOTS,
    card: {
      species: '动物 · Q 版小河马',
      proportion: '约 2.5 头身，头大身圆，肩窄，四肢短圆，小脚圆润',
      face:
        '圆头、宽大鼻吻和两颗小鼻孔、小圆耳、点状深棕小眼、椭圆腮红、小嘴微抿；头顶三根卷卷呆毛用米白发带扎起；默认温吞憨憨的浅笑表情',
      palette: [
        { name: '暖灰紫皮肤', hex: '#a39aa2' },
        { name: '奶油肚皮', hex: '#f1e6d6' },
        { name: '腮红粉', hex: '#e8a3a0' },
        { name: '围巾奶油', hex: '#f3e3bd' },
        { name: '草绿', hex: '#a6b58f' },
        { name: '纸底', hex: '#f6ecd9' },
      ],
      outfit: '默认奶油黄针织围巾；浅黄围裙、草绿背带裤、粉格睡衣三套日常穿搭',
      markers: '宽大鼻吻 + 两颗小鼻孔；小圆耳；头顶三根卷呆毛 + 米白发带；椭圆腮红；短圆四肢',
      lineStyle: '软深褐线稿，轻微手绘起伏；水彩平涂加少量晕染，纸纹颗粒；低饱和暖色，无厚涂高光',
      locks: [
        '宽大鼻吻与两颗小鼻孔',
        '小圆耳与头顶三根卷呆毛',
        '2.5 头身短圆四肢与圆肚皮',
        '暖灰紫皮肤、奶油纸底与低饱和暖色',
        '水彩绘本线条与纸纹颗粒',
        '不做夸张大笑和浓妆式拟人',
      ],
      flexible: '表情幅度、姿势、手里道具、日常服装与配色、场景',
      notes: '情绪基线是温吞、慢半拍、心软、偶尔小委屈；动作可以夸张，但头身比和鼻吻不变；画面里不出现第二角色。',
      tags: ['治愈', '萌系', '水彩绘本', '日常', '情绪', '双格漫画', '轻喜剧', '解压'],
    },
  },
  {
    id: 'anime',
    name: '日系软萌',
    dir: join(ROOT, 'artifacts', 'ip', 'hema', 'anime'),
    styleRef: join(ROOT, 'artifacts', 'ip', 'hema', 'styles', '8-anime.png'),
    style: ANIME_STYLE,
    character: ANIME_CHARACTER,
    shots: ANIME_SHOTS,
    card: {
      species: '动物 · Q 版小河马',
      proportion: '约 2.5 头身，头大身圆，四肢短圆，小手小脚',
      face:
        '圆头、宽大鼻吻和两颗小鼻孔、小圆耳、大颗深棕高光眼、柔粉腮红；头顶三缕淡紫呆毛扎鹅黄蝴蝶结；默认害羞软萌的微笑',
      palette: [
        { name: '香芋紫灰', hex: '#a8a1b8' },
        { name: '奶油肚皮', hex: '#f5eadf' },
        { name: '腮红粉', hex: '#f0a8b5' },
        { name: '丝带鹅黄', hex: '#f2d67f' },
        { name: '格纹粉', hex: '#f1b6c0' },
        { name: '奶油纸', hex: '#fbf2e4' },
      ],
      outfit: '默认奶油针织开衫 + 浅粉格纹围巾；鹅黄卫衣套装、雾蓝水手裙两套换装',
      markers: '宽大鼻吻 + 两颗小鼻孔；大颗高光眼；头顶呆毛 + 鹅黄蝴蝶结；粉格围巾；短圆四肢',
      lineStyle: '暖褐色细线稿；赛璐璐平涂加柔和渐变高光，轻微纸纹；低饱和粉彩',
      locks: [
        '宽大鼻吻与两颗小鼻孔',
        '大颗深棕高光眼与柔粉腮红',
        '头顶三缕呆毛 + 鹅黄蝴蝶结',
        '2.5 头身短圆四肢',
        '奶油针织开衫 + 浅粉格纹围巾',
        '柔和赛璐璐光影与奶油底',
      ],
      flexible: '表情幅度、姿势、手里道具、换装与配色、场景',
      notes: '情绪基线是害羞、软萌、温柔；动作可以俏皮，但眼睛、蝴蝶结和头身比不变；画面里不出现第二角色。',
      tags: ['治愈', '软萌', '日系', 'Q版', '日常', '贴纸', '表情包', '手账'],
    },
  },
]

function dataUrlToBuffer(dataUrl) {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
  return Buffer.from(base64, 'base64')
}

async function* sseEvents(body) {
  const decoder = new TextDecoder()
  let buffer = ''
  let dataLines = []
  let eventName = null

  const flush = function* () {
    if (dataLines.length > 0) {
      yield { event: eventName, data: dataLines.join('\n') }
      dataLines = []
    }
    eventName = null
  }

  const handleLine = function* (line) {
    if (line === '') {
      yield* flush()
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') dataLines.push(value)
    else if (field === 'event') eventName = value
  }

  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    let index = buffer.indexOf('\n')
    while (index !== -1) {
      let line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      yield* handleLine(line)
      index = buffer.indexOf('\n')
    }
  }

  buffer += decoder.decode()
  if (buffer.length > 0) yield* handleLine(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer)
  yield* flush()
}

function collectedImages(payload) {
  const type = payload.type ?? payload.object ?? ''
  const items = []
  if (typeof payload.b64_json === 'string' || typeof payload.url === 'string') items.push(payload)
  if (Array.isArray(payload.data)) {
    for (const item of payload.data) {
      if (item && (typeof item.b64_json === 'string' || typeof item.url === 'string')) items.push(item)
    }
  }
  const result = payload.result
  if (result && (typeof result.b64_json === 'string' || typeof result.url === 'string')) items.push(result)
  return type.endsWith('.completed') || items.length > 0 ? items : []
}

async function requestImage(shot, refFiles) {
  const useEdits = refFiles.length > 0
  const fields = {
    model: MODEL,
    prompt: shot.prompt,
    stream: true,
    n: 1,
    size: shot.size,
    quality: shot.quality ?? QUALITY,
    output_format: 'png',
    partial_images: 0,
  }

  let body
  let headers = { Accept: 'text/event-stream' }
  if (useEdits) {
    // edits 只认 multipart；generations 必须发 JSON，否则中转会回落到 dall-e
    const form = new FormData()
    for (const [key, val] of Object.entries(fields)) form.append(key, String(val))
    form.set('input_fidelity', 'high')
    for (const [index, file] of refFiles.entries()) {
      const buffer = await readFile(file)
      form.append('image[]', new Blob([buffer], { type: 'image/jpeg' }), basename(file) || `ref-${index}.jpg`)
    }
    body = form
  } else {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(fields)
  }

  const url = `${ENDPOINT}${useEdits ? '/images/edits' : '/images/generations'}`
  const response = await fetch(url, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(10 * 60 * 1000),
    headers,
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`HTTP ${response.status}: ${text.replace(/\s+/g, ' ').slice(0, 300)}`)
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const payload = await response.json()
    const items = collectedImages(payload)
    if (items.length === 0) throw new Error(`端点没有返回图片：${JSON.stringify(payload).slice(0, 300)}`)
    return items[0]
  }

  for await (const message of sseEvents(response.body)) {
    const data = message.data.trim()
    if (!data || data === '[DONE]') continue
    let payload
    try {
      payload = JSON.parse(data)
    } catch {
      continue
    }
    const errorText = payload?.error?.message ?? payload?.message
    if (errorText && (payload?.error || message.event === 'error')) {
      throw new Error(String(errorText).slice(0, 300))
    }
    const items = collectedImages(payload)
    if (items.length > 0) return items[0]
  }
  throw new Error('流结束但没有收到最终图片')
}

async function saveImage(item, target) {
  if (item.b64_json) {
    const buffer = dataUrlToBuffer(item.b64_json)
    await writeFile(target, buffer)
    return buffer.length
  }
  if (item.url) {
    const response = await fetch(item.url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok) throw new Error(`下载图片失败 HTTP ${response.status}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    await writeFile(target, buffer)
    return buffer.length
  }
  throw new Error('图片既没有 b64_json 也没有 url')
}

function refPathFor(pack, refId) {
  if (refId === 'style-ref') return join(pack.dir, 'reference', 'style-ref.png')
  const shot = pack.shots.find((item) => item.id === refId)
  if (!shot) throw new Error(`找不到参考镜头 ${refId}`)
  return join(pack.dir, 'images', shot.file)
}

async function runShot(pack, shot) {
  const refFiles = []
  for (const refId of shot.refs) {
    const refPath = refPathFor(pack, refId)
    if (!existsSync(refPath)) throw new Error(`参考图还不存在：${refPath}`)
    refFiles.push(refPath)
  }

  const prompt = refFiles.length > 0 ? `${REFERENCE_RULE}\n\n${shot.prompt}` : shot.prompt
  const started = Date.now()
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const item = await requestImage({ ...shot, prompt }, refFiles)
      const bytes = await saveImage(item, join(pack.dir, 'images', shot.file))
      return {
        id: shot.id,
        file: shot.file,
        purpose: shot.purpose,
        size: shot.size,
        quality: shot.quality ?? QUALITY,
        role: shot.role,
        view: shot.view,
        refs: shot.refs.map((id) => (id === 'style-ref' ? 'style-ref.png' : pack.shots.find((s) => s.id === id)?.file)),
        prompt,
        revisedPrompt: item.revised_prompt ?? null,
        seed: item.seed ?? null,
        bytes,
        elapsedMs: Date.now() - started,
      }
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        console.log(`[${pack.id}] ${shot.id} 第 ${attempt} 次失败，3 秒后重试：${error.message}`)
        await new Promise((resolve) => setTimeout(resolve, 3000))
      }
    }
  }
  throw lastError
}

function buildCard(pack) {
  const shots = pack.shots
    .filter((shot) => shot.id !== 'avatar')
    .map((shot) => ({
      id: shot.id,
      purpose: shot.purpose,
      prompt: shot.prompt,
      promptMode: 'full',
      negativePrompt: null,
      size: shot.size,
      seed: null,
      role: shot.role,
      referenceIds: [],
      view: shot.view,
    }))
  return {
    source: {
      url: 'https://xhslink.com/o/2c4yut3Vg8C',
      title: `鸭小揪日常主页风格参考 · ${pack.name}`,
      author: '鸭小揪日常',
    },
    style: pack.style,
    character: {
      name: '小河马',
      species: pack.card.species,
      proportion: pack.card.proportion,
      face: pack.card.face,
      palette: pack.card.palette,
      outfit: pack.card.outfit,
      markers: pack.card.markers,
      lineStyle: pack.card.lineStyle,
      locks: pack.card.locks,
      flexible: pack.card.flexible,
      notes: pack.card.notes,
      tags: pack.card.tags,
    },
    shots,
  }
}

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
}

async function writeContactSheet(pack, entries) {
  const cards = entries
    .map(
      (entry) => `<figure>
        <img src="images/${entry.file}" alt="${escapeHtml(entry.purpose)}" loading="lazy" />
        <figcaption>
          <strong>${escapeHtml(entry.purpose)}</strong>
          <span>${entry.size} · ${entry.quality} · ${Math.round(entry.elapsedMs / 1000)}s</span>
          <details><summary>提示词</summary><pre>${escapeHtml(entry.prompt)}</pre></details>
        </figcaption>
      </figure>`,
    )
    .join('\n')
  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8" />
<title>小河马 · ${pack.name} IP 图片包</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 40px 32px 64px; background: #f3ead9; color: #4b3c31; font: 14px/1.6 -apple-system, "PingFang SC", sans-serif; }
  header { max-width: 1180px; margin: 0 auto 32px; }
  h1 { margin: 0 0 8px; font-size: 32px; letter-spacing: .08em; }
  p.meta { margin: 0; color: #7a6757; }
  main { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 28px; }
  figure { margin: 0; background: #fbf4e6; border: 1px solid #e2d2b8; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 24px rgba(80, 55, 35, .08); }
  figure img { display: block; width: 100%; height: auto; background: #efe4d1; }
  figcaption { padding: 14px 16px 16px; display: grid; gap: 6px; }
  figcaption strong { font-size: 15px; }
  figcaption span { color: #85705e; font-size: 12px; }
  details { margin-top: 4px; }
  summary { cursor: pointer; color: #8a5a3c; font-size: 12px; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 8px 0 0; padding: 10px; background: #f3e7d4; border-radius: 8px; font-size: 11px; line-height: 1.55; max-height: 260px; overflow: auto; }
</style>
<header>
  <h1>小河马 · ${pack.name} IP 图片包</h1>
  <p class="meta">参考「鸭小揪日常」主页 · 三视图 + 表情 + 服装 + 道具 + 动作 + 双格漫画 + 头像 · 共 ${entries.length} 张</p>
</header>
<main>${cards}</main>
</html>`
  await writeFile(join(pack.dir, 'index.html'), html)
}

async function runPack(pack) {
  const imagesDir = join(pack.dir, 'images')
  const referenceDir = join(pack.dir, 'reference')
  await mkdir(imagesDir, { recursive: true })
  await mkdir(referenceDir, { recursive: true })

  // 把风格探索样图留作角色参考，后续镜头通过它保持同一套形象
  if (existsSync(pack.styleRef)) {
    await copyFile(pack.styleRef, join(referenceDir, 'style-ref.png'))
  } else {
    throw new Error(`[${pack.id}] 找不到风格参考图：${pack.styleRef}`)
  }

  const manifestPath = join(pack.dir, 'manifest.json')
  let manifest = []
  if (existsSync(manifestPath) && !FORCE) {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8')).shots ?? []
  }

  const targets = pack.shots.filter((shot) => ONLY.length === 0 || ONLY.includes(shot.id))
  if (targets.length === 0) return
  console.log(`[${pack.id}] 画质 ${QUALITY} · ${targets.length} 个镜头`)

  for (const shot of targets) {
    const target = join(imagesDir, shot.file)
    const existing = manifest.find((entry) => entry.id === shot.id)
    if (!FORCE && existsSync(target) && existing?.bytes > 0) {
      console.log(`[${pack.id}] 跳过 ${shot.file}（已存在，${existing.bytes} bytes）`)
      continue
    }
    console.log(`[${pack.id}] 生成 ${shot.file}：${shot.purpose}`)
    const entry = await runShot(pack, shot)
    manifest = manifest.filter((item) => item.id !== shot.id)
    manifest.push(entry)
    manifest.sort((a, b) => pack.shots.findIndex((s) => s.id === a.id) - pack.shots.findIndex((s) => s.id === b.id))
    await writeFile(manifestPath, JSON.stringify({ style: pack.id, model: MODEL, quality: QUALITY, shots: manifest }, null, 2))
    console.log(`[${pack.id}] 完成 ${shot.file} · ${Math.round(entry.bytes / 1024)} KB · ${Math.round(entry.elapsedMs / 1000)}s`)
  }

  const card = buildCard(pack)
  await writeFile(join(pack.dir, 'character-card.json'), JSON.stringify(card, null, 2))
  await writeContactSheet(pack, manifest)
  console.log(`[${pack.id}] 角色卡与预览页已写入 ${pack.dir}`)
}

async function main() {
  if (!existsSync(join(ROOT, '.env'))) throw new Error('缺少 .env')
  const selected = PACKS.filter((pack) => STYLE_FILTER.includes(pack.id))
  if (selected.length === 0) throw new Error(`--style 没有匹配的风格：${STYLE_FILTER.join(',')}`)

  console.log(`端点 ${ENDPOINT} · 模型 ${MODEL} · 画质 ${QUALITY} · 生成 ${selected.map((p) => p.id).join(' + ')}`)
  const results = await Promise.allSettled(selected.map(runPack))
  const failed = results.filter((result) => result.status === 'rejected')
  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected') {
      console.error(`[${selected[index].id}] 失败：${result.reason?.message ?? result.reason}`)
    }
  }
  if (failed.length > 0) process.exitCode = 1
}

await main()
