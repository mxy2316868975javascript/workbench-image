/**
 * 小河马 IP 图片包生成器。
 * 参考小红书 UP「鸭小揪日常」的暖水彩绘本风格与双格漫画版式，
 * 走本地 dev/preview 的 /api/relay 生图端点，产出角色卡、三视图、表情/服装/道具/动作/漫画与头像。
 *
 * 用法：
 *   node scripts/ip-hema.mjs                 # 生成全部（已有文件跳过）
 *   node scripts/ip-hema.mjs --only cover,front
 *   node scripts/ip-hema.mjs --force         # 覆盖重生成
 *   node scripts/ip-hema.mjs --quality high  # 覆盖画质
 *
 * 依赖：pnpm dev 或 pnpm preview 已启动，且 .env 配好图片端点。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'artifacts', 'ip', 'hema')
const IMAGES = join(OUT, 'images')
const REFERENCE = join(OUT, 'reference')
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

// 暖水彩绘本画风：对应参考主页的线条、纸纹、低饱和暖色和柔和光线
const STYLE = [
  'Warm hand-painted Chinese picture-book illustration for a chibi comic IP.',
  'Soft watercolor and colored-pencil texture on cream paper, warm dark-brown hand-drawn line art with gentle tapered strokes, softly blended flat washes with subtle rice-paper grain, low-saturation cozy palette of cream, warm gray, dusty pink and sage green, soft warm daylight, clean rounded composition.',
].join(' ')

// 小河马原创角色：保留参考 IP 的 2.5 头身与柔和气质，不复制原小鸭的物种特征
const CHARACTER = [
  'An original chibi baby hippo named Xiao Hema: about 2.5 heads tall, big round head and plump pear-shaped body, wide rounded hippo muzzle with two tiny nostrils and a small gentle smile, small round ears on the sides of the head, tiny dark-brown dot eyes, oval rosy-pink cheeks, three tiny soft hair tufts on top of the head tied with a little cream band, warm gray-lavender skin (#9aa7b2) with a pale cream belly, short stubby arms and legs, small rounded feet with three tiny toes.',
  'It is a baby hippo, not a duck: no feathers, no beak, no wings. Default mood: gentle, slow, soft-hearted, a little shy and quietly warm.',
].join(' ')

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no speech bubbles, no extra limbs, no deformed hands, no second character.'

const REFERENCE_RULE =
  'Reference images define only this character’s face, muzzle, ears, hair tufts, body proportions, outfit, colors and art style. Do not copy their composition, background, captions or watermark. Follow the layout requested below.'

const SHOTS = [
  {
    id: 'cover',
    file: '01-cover.png',
    purpose: '封面 / 主视觉',
    size: '1024x1536',
    quality: 'high',
    role: 'cover',
    view: null,
    refs: [],
    prompt: [
      STYLE,
      'Character key visual, full-body three-quarter standing pose, plump and slightly shy, holding a small warm cream mug with both paws at chest height, looking at the viewer with a gentle sleepy smile, one small foot slightly forward.',
      CHARACTER,
      'Outfit: a soft cream knit scarf wrapped loosely around the neck.',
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
    quality: 'high',
    role: 'reference',
    view: 'front',
    refs: ['cover'],
    prompt: [
      STYLE,
      'Character model sheet, full-body front view, standing straight in a neutral relaxed pose, arms slightly away from the plump body, feet a little apart, head-to-toe fully visible, facing the camera. Both paws are empty and relaxed at the sides; no mug and no props in this model sheet.',
      CHARACTER,
      'Match the reference exactly: same face, muzzle, ears, hair tufts, body proportions, colors, scarf and line style. Outfit: soft cream knit scarf wrapped loosely around the neck.',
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
    quality: 'high',
    role: 'reference',
    view: 'side',
    refs: ['cover', 'front'],
    prompt: [
      STYLE,
      'Character model sheet, full-body side profile view facing left, standing straight in a neutral relaxed pose, arms slightly away from the plump body, head-to-toe fully visible. Both paws are empty and relaxed at the sides; no mug and no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same face, muzzle, ears, hair tufts, body proportions, colors, scarf and line style. Outfit: soft cream knit scarf wrapped loosely around the neck.',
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
    quality: 'high',
    role: 'reference',
    view: 'back',
    refs: ['cover', 'front'],
    prompt: [
      STYLE,
      'Character model sheet, full-body back view facing away from the camera, standing straight in a neutral relaxed pose, arms slightly away from the plump body, head-to-toe fully visible, the three tiny hair tufts and the scarf knot clearly visible from behind. Both paws are empty and relaxed at the sides; no mug and no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same hair tufts, small ears, body proportions, colors, scarf and line style. Outfit: soft cream knit scarf wrapped loosely around the neck.',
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
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      STYLE,
      'Character expression sheet: a clean 3x3 grid of nine head-and-shoulders portraits of the same character, identical scale, identical lighting, evenly spaced on a plain warm cream background.',
      CHARACTER,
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
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      STYLE,
      'Character outfit sheet: three full-body front views of the same character standing in a row, evenly spaced, same face, muzzle, ears, three hair tufts and 2.5-head proportions.',
      CHARACTER,
      'Left outfit: cream knit scarf with a pale yellow apron. Middle outfit: sage green overalls over a cream tee. Right outfit: dusty-pink plaid pajamas with cream trim. All three keep the same hippo body shape.',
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
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      STYLE,
      'Prop and accessory design sheet for this character, eight objects arranged in a neat 4x2 grid on a warm cream paper background, soft shadows, muted warm palette.',
      'Objects: a cream ceramic mug with a small heart; a warm bedside lamp with a pleated shade; a folded dusty-pink knit blanket; a pale yellow umbrella; a small potted green plant; a wooden lunch box; a cream notebook with a ribbon bookmark; a small cloth pouch.',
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
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      STYLE,
      'Character pose sheet: a clean 3x2 grid of six full-body poses of the same character on a plain warm cream background, evenly spaced, identical scale.',
      CHARACTER,
      'Poses, left to right then top to bottom: 1 sitting on a sofa reading a book; 2 slumped face-down on a desk daydreaming; 3 standing under a pale yellow umbrella in gentle rain; 4 watering a small potted plant; 5 wrapped in a blanket holding a warm mug; 6 curled up napping on a cushion.',
      'Keep the face, muzzle, ears, three hair tufts, scarf, body proportions and 2.5-head scale identical in every pose. Match the references exactly. Outfit: soft cream knit scarf.',
      'No text, no labels, no numbers, no grid lines, no watermark, no extra characters.',
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'comic',
    file: '09-two-panel-comic.png',
    purpose: '双格漫画样张',
    size: '1024x1536',
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['front'],
    prompt: [
      STYLE,
      'A vertical two-panel comic page, two stacked panels of equal height separated by a thin cream gutter, each panel framed by a thin rounded dark-brown border with a white background, warm cozy domestic interior, cream paper texture, muted warm colors.',
      CHARACTER,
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
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      STYLE,
      'Square character avatar icon, close-up head-and-shoulders portrait, centered, facing the viewer with a gentle warm smile.',
      CHARACTER,
      'Outfit: soft cream knit scarf. Plain warm cream background, soft even lighting.',
      'Match the reference exactly for face, muzzle, ears, hair tufts, colors and line style.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
]

const BY_ID = new Map(SHOTS.map((shot) => [shot.id, shot]))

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

async function runShot(shot) {
  const refFiles = []
  for (const refId of shot.refs) {
    const ref = BY_ID.get(refId)
    if (!ref) throw new Error(`找不到参考镜头 ${refId}`)
    const refPath = join(IMAGES, ref.file)
    if (!existsSync(refPath)) throw new Error(`参考图还没生成：${ref.file}`)
    refFiles.push(refPath)
  }

  const prompt = refFiles.length > 0 ? `${REFERENCE_RULE}\n\n${shot.prompt}` : shot.prompt
  const started = Date.now()
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const item = await requestImage({ ...shot, prompt }, refFiles)
      const bytes = await saveImage(item, join(IMAGES, shot.file))
      return {
        id: shot.id,
        file: shot.file,
        purpose: shot.purpose,
        size: shot.size,
        quality: shot.quality ?? QUALITY,
        role: shot.role,
        view: shot.view,
        refs: shot.refs.map((id) => BY_ID.get(id)?.file),
        prompt,
        revisedPrompt: item.revised_prompt ?? null,
        seed: item.seed ?? null,
        bytes,
        elapsedMs: Date.now() - started,
      }
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        console.warn(`  ${shot.id} 第 ${attempt} 次失败，3 秒后重试：${error.message}`)
        await new Promise((resolve) => setTimeout(resolve, 3000))
      }
    }
  }
  throw lastError
}

// 角色卡字段与 atuan 保持一致，可直接从前端角色页导入
function buildCard() {
  const palette = [
    { name: '暖灰皮肤', hex: '#9aa7b2' },
    { name: '浅灰肚皮', hex: '#d3d8d9' },
    { name: '腮红粉', hex: '#f0b8b4' },
    { name: '鹅黄', hex: '#f2d27a' },
    { name: '草绿', hex: '#b7c9a8' },
    { name: '奶油纸', hex: '#f7ecd8' },
  ]
  const shots = SHOTS.filter((shot) => shot.id !== 'avatar').map((shot) => ({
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
      title: '鸭小揪日常主页（12 篇笔记封面风格参考）',
      author: '鸭小揪日常',
    },
    style: STYLE,
    character: {
      name: '小河马',
      species: '动物 · Q 版小河马',
      proportion: '约 2.5 头身，头大身圆，肩窄，四肢短圆，小脚圆润',
      face:
        '圆头、宽大鼻吻和两颗小鼻孔、小圆耳、点状深棕小眼、椭圆腮红、小嘴微抿；头顶三根呆毛用米白小发带扎起；默认温吞憨憨的浅笑表情',
      palette,
      outfit: '默认奶油黄针织围巾；浅黄围裙、草绿背带裤、粉格睡衣三套日常穿搭',
      markers: '宽大鼻吻 + 两颗小鼻孔；小圆耳；头顶三根呆毛 + 米白发带；椭圆腮红；短圆四肢',
      lineStyle: '软深褐线稿，轻微手绘起伏；水彩平涂加少量晕染，纸纹颗粒；低饱和暖色，无厚涂高光',
      locks: [
        '宽大鼻吻与两颗小鼻孔',
        '小圆耳与头顶三根呆毛',
        '2.5 头身短圆四肢与圆肚皮',
        '暖灰皮肤、奶油纸底与低饱和暖色',
        '水彩绘本线条与纸纹颗粒',
        '不做夸张大笑和浓妆式拟人',
      ],
      flexible: '表情幅度、姿势、手里道具、日常服装与配色、场景',
      notes: '情绪基线是温吞、慢半拍、心软、偶尔小委屈；动作可以夸张，但头身比和鼻吻不变；画面里不出现第二角色。',
      tags: ['治愈', '萌系', '水彩绘本', '日常', '情绪', '双格漫画', '轻喜剧', '解压'],
    },
    shots,
  }
}

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
}

async function writeContactSheet(entries) {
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
<title>小河马 · IP 图片包</title>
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
  <h1>小河马 · IP 图片包</h1>
  <p class="meta">参考「鸭小揪日常」暖水彩绘本风格 · 三视图 + 表情 + 服装 + 道具 + 动作 + 双格漫画 + 头像 · 共 ${entries.length} 张</p>
</header>
<main>${cards}</main>
</html>`
  await writeFile(join(OUT, 'index.html'), html)
}

async function main() {
  if (!existsSync(join(ROOT, '.env'))) throw new Error('缺少 .env')
  await mkdir(IMAGES, { recursive: true })
  await mkdir(REFERENCE, { recursive: true })

  const manifestPath = join(OUT, 'manifest.json')
  let manifest = []
  if (existsSync(manifestPath) && !FORCE) {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8')).shots ?? []
  }

  const targets = SHOTS.filter((shot) => ONLY.length === 0 || ONLY.includes(shot.id))
  if (targets.length === 0) throw new Error(`--only 没有匹配的镜头：${ONLY.join(',')}`)

  console.log(`端点 ${ENDPOINT} · 模型 ${MODEL} · 画质 ${QUALITY} · ${targets.length} 个镜头`)

  for (const shot of targets) {
    const target = join(IMAGES, shot.file)
    const existing = manifest.find((entry) => entry.id === shot.id)
    if (!FORCE && existsSync(target) && existing?.bytes > 0) {
      console.log(`跳过 ${shot.file}（已存在，${existing.bytes} bytes）`)
      continue
    }
    console.log(`\n生成 ${shot.file}：${shot.purpose} · ${shot.size} · ${shot.quality ?? QUALITY}`)
    const entry = await runShot(shot)
    manifest = manifest.filter((item) => item.id !== shot.id)
    manifest.push(entry)
    manifest.sort((a, b) => SHOTS.findIndex((s) => s.id === a.id) - SHOTS.findIndex((s) => s.id === b.id))
    await writeFile(manifestPath, JSON.stringify({ model: MODEL, quality: QUALITY, shots: manifest }, null, 2))
    console.log(`完成 ${shot.file} · ${Math.round(entry.bytes / 1024)} KB · ${Math.round(entry.elapsedMs / 1000)}s`)
  }

  const card = buildCard()
  await writeFile(join(OUT, 'character-card.json'), JSON.stringify(card, null, 2))
  await writeContactSheet(manifest)
  console.log(`\n角色卡 ${join(OUT, 'character-card.json')}`)
  console.log(`预览页 ${join(OUT, 'index.html')}`)
}

await main()
