/**
 * 阿团 IP 图片包生成器。
 * 走本地 dev/preview 的 /api/relay 生图端点，产出角色卡、三视图、表情/服装/道具/动作/漫画与头像。
 *
 * 用法：
 *   node scripts/ip-atuan.mjs                 # 生成全部（已有文件跳过）
 *   node scripts/ip-atuan.mjs --only cover,front
 *   node scripts/ip-atuan.mjs --force         # 覆盖重生成
 *   node scripts/ip-atuan.mjs --quality high  # 覆盖画质
 *
 * 依赖：pnpm dev 或 pnpm preview 已启动，且 .env 配好图片端点。
 */
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'artifacts', 'ip', 'atuan')
const IMAGES = join(OUT, 'images')
const REFERENCE = join(OUT, 'reference')
const LOCAL_BASE = 'http://127.0.0.1:5173/api/relay/v1'
const SOURCE_IMAGES = join('/tmp', 'xhs_note_6b0ae424')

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

const STYLE = [
  'Warm hand-drawn Chinese picture-book illustration for a chibi comic IP.',
  'Soft dark-brown line art with a slight hand-drawn wobble, flat cel shading with light watercolor wash, muted earthy palette, subtle rice-paper grain and vintage print texture, gentle warm light, clean composition.',
].join(' ')

const CHARACTER = [
  'An original chibi ancient-Chinese girl named Atuan: about 2.5 heads tall, big round head, chubby cheeks, small pouty mouth, half-lidded droopy deadpan eyes, thin soft eyebrows, a tiny light-brown tear mole under her left eye, straight blunt bangs, dark brown-black hair in two high round buns, each bun pinned with a five-petal flower and a long tassel ribbon.',
  'She wears a cross-collar hanfu with wide sleeves, cream trim and a tiny floral pattern, a sash tied at the waist, a long skirt and cloth shoes. Default mood: sleepy, lazy, quietly resigned.',
].join(' ')

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no extra limbs, no deformed hands, no second character.'

const REFERENCE_RULE =
  'Reference images define only this character’s face, hairstyle, hair ornaments, outfit, colors and art style. Do not copy their composition, background, captions or watermark. Follow the layout requested below.'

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
      'Character key visual, full-body three-quarter standing pose, slightly slouched, holding a thread-bound book under one arm, looking at the viewer with a sleepy unimpressed stare.',
      CHARACTER,
      'Outfit palette: dusty green with cream accents.',
      'Plain warm rice-paper beige background with a soft vignette, generous empty space above her head for a title, centered.',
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
      'Character model sheet, full-body front view, standing straight in a neutral relaxed pose, arms slightly away from the body, feet a little apart, head-to-toe fully visible, facing the camera. Both hands are empty and relaxed at her sides; no book and no props in this model sheet.',
      CHARACTER,
      'Match the reference exactly: same face, hairstyle, hair ornaments, outfit, colors, accessories and body proportions. Outfit palette: dusty green with cream accents.',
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
      'Character model sheet, full-body side profile view facing left, standing straight in a neutral relaxed pose, arms slightly away from the body, head-to-toe fully visible. Both hands are empty and relaxed at her sides; no book and no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same face, hairstyle, hair ornaments, outfit, colors, accessories and body proportions. Outfit palette: dusty green with cream accents.',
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
      'Character model sheet, full-body back view facing away from the camera, standing straight in a neutral relaxed pose, arms slightly away from the body, head-to-toe fully visible, the two hair buns and tassel ribbons clearly visible from behind. Both hands are empty and relaxed at her sides; no book and no props in this model sheet.',
      CHARACTER,
      'Match the references exactly: same hairstyle, hair ornaments, outfit, colors, accessories and body proportions. Outfit palette: dusty green with cream accents.',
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
      'Character expression sheet: a clean 3x3 grid of nine head-and-shoulders portraits of the same character, identical scale, identical lighting, evenly spaced on a plain warm rice-paper background.',
      CHARACTER,
      'Expressions, left to right then top to bottom: 1 sleepy half-lidded, 2 deadpan unimpressed, 3 annoyed pout, 4 hungry staring at food, 5 broke and teary, 6 shocked wide eyes, 7 wronged teary pout, 8 hopeful with praying hands, 9 tiny smug smirk.',
      'Keep the face shape, bangs, two buns, flower pins and tassels identical in every cell. Match the references exactly.',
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
      'Character outfit sheet: three full-body front views of the same character standing in a row, evenly spaced, same face, hairstyle, hair ornaments and 2.5-head proportions.',
      CHARACTER,
      'Left outfit: dusty green hanfu with cream trim. Middle outfit: brick-red hanfu with cream trim and a dark sash. Right outfit: lotus-pink hanfu with a pale green sash. All three share the cross collar, wide sleeves, long skirt and cloth shoes.',
      'Plain warm rice-paper background, soft even lighting, full body head-to-toe visible in each version. Match the references exactly for the character design. No held props in this outfit sheet; hands are empty.',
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
      'Prop and accessory design sheet for this character, eight objects arranged in a neat 4x2 grid on a warm rice-paper background, soft shadows, muted earthy palette.',
      'Objects: a pair of five-petal flower hairpins with long tassels; a thread-bound Chinese book; a round silk fan; a small paper lantern; a woven bamboo basket; a bundle wrapped in floral cloth; a string of copper coins; a tiny cloth pouch.',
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
      'Character pose sheet: a clean 3x2 grid of six full-body poses of the same character on a plain warm rice-paper background, evenly spaced, identical scale.',
      CHARACTER,
      'Poses, left to right then top to bottom: 1 sitting at a low desk reading a book; 2 slumped face-down on the desk; 3 sitting on the floor hugging her knees; 4 standing and yawning behind a round fan; 5 carrying a bamboo basket with both hands; 6 tripping over a stone, arms flailing, cloth bundle flying.',
      'Keep the face, bangs, two buns, flower pins, tassels, outfit and 2.5-head proportions identical in every pose. Match the references exactly. Outfit palette: dusty green with cream accents.',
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
      'A vertical two-panel meme comic page, two stacked panels of equal height separated by a thin cream gutter, warm ancient-Chinese domestic interior, rice-paper texture, muted earthy colors.',
      CHARACTER,
      'Top panel: the girl sits at a low wooden desk reading a thread-bound book, deadpan and sleepy, scrolls and a brush holder nearby. Bottom panel: she has shoved the book under a wobbling table leg and lies slumped on the desk with her cheek on her arms, eyes half closed, thoroughly done with everything.',
      'Each panel has an empty cream caption band across the top, left blank for later typography; the illustration must not enter the band. Keep the same character, outfit, hairstyle and proportions in both panels. Match the references exactly.',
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
      'Square character avatar icon, close-up head-and-shoulders portrait, centered, facing the viewer with a sleepy deadpan half-lidded stare.',
      CHARACTER,
      'Outfit palette: dusty green with cream accents. Plain warm rice-paper beige background, soft even lighting.',
      'Match the reference exactly for face, bangs, two buns, flower pins, tassels, colors and line style.',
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

async function fileToDataUrl(file) {
  const buffer = await readFile(file)
  const ext = file.toLowerCase().endsWith('.png') ? 'png' : 'jpeg'
  return `data:image/${ext};base64,${buffer.toString('base64')}`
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

function buildCard() {
  const palette = [
    { name: '墨发', hex: '#33251f' },
    { name: '暖肤', hex: '#f7dcc6' },
    { name: '灰绿', hex: '#7e9789' },
    { name: '砖红', hex: '#a8543f' },
    { name: '藕粉', hex: '#dca09b' },
    { name: '宣纸', hex: '#e8d6b6' },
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
    candidateCount: 1,
    view: shot.view,
  }))
  return {
    source: {
      url: 'https://xhslink.cn/o/pzOdNzGkq6',
      title: '读书大运未到的时候，也只能把书垫桌脚',
      author: '嗨 momo',
    },
    style: STYLE,
    character: {
      name: '阿团',
      species: '人类 · Q 版古风少女',
      proportion: '约 2.5 头身，头大脸圆，肩窄，四肢短圆，小手小脚',
      face:
        '圆脸、肉感脸颊、齐刘海、深棕黑发；半睁的下垂眼、细眉、小嘴微抿；左眼下方一颗浅褐泪痣；默认没睡醒的丧萌表情',
      palette,
      outfit:
        '交领右衽短襦、宽袖、及踝长裙，腰封打结；灰绿、砖红、藕粉三套常用配色，米白细边与小花暗纹；软底布鞋',
      markers: '左右各一的高丸子头；每侧五瓣花簪 + 长流苏发带；齐刘海；半睁眼；圆脸',
      lineStyle: '细软深褐线稿，轻微手绘抖动；平涂为主，少量水彩晕染与纸纹颗粒；低饱和暖色，无厚涂高光',
      locks: [
        '左右各一的高丸子头与齐刘海',
        '半睁下垂眼与圆脸肉颊',
        '每侧五瓣花簪 + 流苏发带',
        '2.5 头身短圆四肢',
        '暖米色宣纸底与低饱和土色',
        '不做大笑和夸张卖萌',
      ],
      flexible: '表情幅度、姿势、手里道具、服装配色与纹样、场景',
      notes: '情绪基线是懒、丧、无语；动作可以夸张，但头身比不变；画面里不出现第二角色。',
      tags: ['古风', 'Q版', '摆烂', '丧萌', '表情包', '双格漫画', '治愈', '日常'],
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
<title>阿团 · IP 图片包</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 40px 32px 64px; background: #e8dfcf; color: #3b2e26; font: 14px/1.6 -apple-system, "PingFang SC", sans-serif; }
  header { max-width: 1180px; margin: 0 auto 32px; }
  h1 { margin: 0 0 8px; font-size: 32px; letter-spacing: .08em; }
  p.meta { margin: 0; color: #6d5b4d; }
  main { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 28px; }
  figure { margin: 0; background: #f6eddd; border: 1px solid #d8c6a8; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 24px rgba(80, 55, 35, .08); }
  figure img { display: block; width: 100%; height: auto; background: #ded1ba; }
  figcaption { padding: 14px 16px 16px; display: grid; gap: 6px; }
  figcaption strong { font-size: 15px; }
  figcaption span { color: #7a6757; font-size: 12px; }
  details { margin-top: 4px; }
  summary { cursor: pointer; color: #8a5a3c; font-size: 12px; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 8px 0 0; padding: 10px; background: #efe3cf; border-radius: 8px; font-size: 11px; line-height: 1.55; max-height: 260px; overflow: auto; }
</style>
<header>
  <h1>阿团 · IP 图片包</h1>
  <p class="meta">Q 版古风摆烂少女 · 3 视图 + 表情 + 服装 + 道具 + 动作 + 双格漫画 + 头像 · 共 ${entries.length} 张</p>
</header>
<main>${cards}</main>
</html>`
  await writeFile(join(OUT, 'index.html'), html)
}

async function main() {
  if (!existsSync(join(ROOT, '.env'))) throw new Error('缺少 .env')
  await mkdir(IMAGES, { recursive: true })
  await mkdir(REFERENCE, { recursive: true })

  // 把原始参考图留档，便于追溯角色来源
  if (existsSync(SOURCE_IMAGES)) {
    for (const file of await readdir(SOURCE_IMAGES)) {
      if (!file.endsWith('.jpg')) continue
      await copyFile(join(SOURCE_IMAGES, file), join(REFERENCE, file))
    }
  }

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
