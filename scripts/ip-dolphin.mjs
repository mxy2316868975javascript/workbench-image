/**
 * 豚啵啵 IP 形象生成器。
 * 亮面厚涂卡通 Q 版海豚宝宝，基于 artifacts/ip/dolphin/source/reference.png 原图做图生图，
 * 产出三视图与细节设定板、表情动作设定板；封面直接使用用户原图，不重绘。
 *
 * 用法：
 *   node scripts/ip-dolphin.mjs                 # 生成缺失设定板（已有文件跳过）
 *   node scripts/ip-dolphin.mjs --only three-view-sheet
 *   node scripts/ip-dolphin.mjs --force         # 覆盖重生成
 *   node scripts/ip-dolphin.mjs --quality high  # 覆盖画质
 *   node scripts/ip-dolphin.mjs --card-only     # 只写角色卡和预览页，不生图
 *
 * 依赖：pnpm dev 或 pnpm preview 已启动，且 .env 配好图片端点。
 */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'artifacts', 'ip', 'dolphin')
const IMAGES = join(OUT, 'images')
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
const CARD_ONLY = flag('card-only')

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

// 亮面厚涂卡通：柔和渐变高光 + 清晰深蓝描边，保留原图配色与质感
const STYLE =
  'Clean glossy digital cartoon illustration, thick soft painterly shading, smooth gradients, crisp dark-blue outlines, glossy ocean-blue skin with soft highlights, big sparkling dark-navy eyes with double white highlights, coral-pink cheek blush, bright saturated colors, high-end mascot render, subtle 3D softness. No paper texture, sketch lines, watercolor grain or photo texture.'

// 原创 Q 版海豚宝宝：约 2 头身，大头小身，只穿白色印花纸尿裤，不画成人
const CHARACTER = [
  'An original chibi anthropomorphic baby dolphin character named Tun Bobo (豚啵啵): about 2 heads tall with a big round head and a small body, round dolphin head with a short rounded beak and white lower jaw, smooth glossy ocean-blue skin with a white belly, big dark-navy eyes with double white highlights, soft coral-pink cheek blush, a small rounded dorsal fin behind the head on the back, short rounded flipper-like arms with no fingers, short chubby legs with three-toed feet, and a small two-lobed dolphin tail fluke behind.',
  'It wears only a white diaper with light-blue trim and light-blue side tabs, printed on the front with a tiny blue dolphin, one yellow star and two light-blue wavy lines.',
  'It is clearly a dolphin, not a human: no human skin, no human hair, no human ears, no human face, no human hands. Default mood: bright, friendly, curious and gently playful.',
].join(' ')

const NO_TEXT =
  'No text, no letters, no numbers, no captions, no labels, no watermark, no signature, no logo, no border, no human child, no human skin, no human hair, no human ears, no extra limbs, no extra fingers, no deformed hands, no sharp teeth, no shirt, no collar, no shoes, no hat, no second character.'

const REFERENCE_RULE =
  'The reference image is the ONLY character design and art-style lock: match the exact round head shape, 2-head chibi proportion, short rounded beak and white lower jaw, white belly, ocean-blue skin gradient and glossy soft highlights, big dark-navy eyes with double white highlights, coral-pink cheek blush, small dorsal fin behind the head, two-lobed tail fluke, three-toed feet, fingerless flippers, white diaper with light-blue trim/side tabs and the exact tiny blue dolphin + yellow star + two wavy lines print. Do NOT redesign the character, change proportions, simplify details or switch to engraving/watercolor/muted vintage style. Only change view, expression or pose as requested below; do not copy the reference pose or background unless requested.'

const SHOTS = [
  {
    id: 'cover',
    file: '01-cover.png',
    purpose: '封面 / 主视觉（用户原图）',
    size: '1024x1024',
    quality: 'high',
    role: 'cover',
    view: null,
    refs: [],
    prompt: [
      STYLE,
      'Character key visual, full-body three-quarter view with the body turned slightly to the left, one flipper raised high in a cheerful wave, the other flipper bent near the chest, one foot stepping forward, the two-lobed dolphin tail fluke visible behind on the right, looking at the viewer with a big open-mouth smile.',
      CHARACTER,
      'Plain pure white background, soft even studio lighting, subtle soft ground shadow under the feet, centered.',
      NO_TEXT,
      '1:1 square.',
    ].join('\n\n'),
  },
  {
    id: 'three-view-sheet',
    file: '02-three-view-sheet.png',
    purpose: '三视图与细节设定板',
    size: '1536x1024',
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      STYLE,
      'Create a clean character model and detail reference sheet on one landscape page, using the reference image as the exact same character and exact same glossy cartoon art style. Three full-body views of this same character in a row: front view, strict 90-degree side view facing left, and back view — each standing upright in a neutral relaxed pose with empty flippers, head-to-toe fully visible, identical scale and lighting. Add small close-up vignettes beside them: head and double-highlight eyes, small dorsal fin behind the head, two-lobed tail fluke, three-toed feet, and the diaper front print with tiny blue dolphin, yellow star and two wavy lines.',
      CHARACTER,
      'Match the reference image exactly in every view: same dolphin head, beak, white lower jaw, white belly, glossy ocean-blue skin with soft highlights, cheek blush, dorsal fin, two-lobed tail, three-toed feet, no-finger flippers, diaper trim and exact print, body proportions and clean glossy cartoon rendering. Plain pure white background, even spacing, no captions or labels.',
      NO_TEXT,
      '3:2 horizontal.',
    ].join('\n\n'),
  },
  {
    id: 'expression-pose-sheet',
    file: '03-expression-pose-sheet.png',
    purpose: '表情动作设定板',
    size: '1536x1024',
    quality: 'high',
    role: 'reference',
    view: null,
    refs: ['cover'],
    prompt: [
      STYLE,
      'Create a character expression and pose sheet on one landscape page, using the reference image as the exact same character and exact same glossy cartoon art style: the top half is a clean 4x2 grid of eight head-and-shoulders portraits with identical scale and lighting; the bottom half is a clean 3x2 grid of six full-body poses, evenly spaced, identical scale.',
      CHARACTER,
      'Expressions, left to right then top to bottom: 1 happy open-mouth laugh with crescent eyes and pink tongue; 2 shocked wide eyes and O-shaped mouth with a small sweat drop; 3 wronged teary eyes and downturned mouth with flippers held at chest; 4 focused lowered brows, tight mouth and leaning forward; 5 sleepy half-lidded eyes and slack posture; 6 proud crescent eyes and one-sided smirk, chest out and flippers on hips; 7 shy deep cheek blush, eyes glancing aside, flippers tucked beside cheeks; 8 curious big starry eyes, one eyebrow raised, head tilted and small O mouth.',
      'Poses, left to right then top to bottom: 1 waving one flipper high; 2 standing with both flippers on hips; 3 trotting forward with swinging flippers and tail raised; 4 sitting down with flippers resting on legs and tail curled beside the body; 5 lying on the belly with flippers beside cheeks and feet kicked up behind; 6 jumping into the air with flippers spread wide and tail trailing behind. Keep face, body proportions, glossy ocean-blue colors, white belly, diaper and exact print identical in every cell. Plain pure white background, no grid lines, no captions.',
      NO_TEXT,
      '3:2 horizontal.',
    ].join('\n\n'),
  },
]

const BY_ID = new Map(SHOTS.map((shot) => [shot.id, shot]))
const COVER_SOURCE = join(OUT, 'source', 'reference.png')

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
  const headers = { Accept: 'text/event-stream' }
  if (useEdits) {
    // edits 只认 multipart；generations 必须发 JSON，否则中转会回落到 dall-e
    const form = new FormData()
    for (const [key, val] of Object.entries(fields)) form.append(key, String(val))
    form.set('input_fidelity', 'high')
    for (const [index, file] of refFiles.entries()) {
      const buffer = await readFile(file)
      const lower = file.toLowerCase()
      const mime = lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
      form.append('image[]', new Blob([buffer], { type: mime }), basename(file) || `ref-${index}.jpg`)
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

// 角色卡字段与 atuan/hema 保持一致，可直接从前端角色页导入
function buildCard() {
  const palette = [
    { name: '海豚蓝皮肤', hex: '#5a9ff0' },
    { name: '白色肚皮', hex: '#fbfdff' },
    { name: '深蓝描边', hex: '#2a5fb8' },
    { name: '腮红粉', hex: '#f4a6ab' },
    { name: '尿裤浅蓝', hex: '#a8d4f7' },
    { name: '星星黄', hex: '#f5d76a' },
  ]
  const shots = SHOTS.map((shot) => ({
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
      url: '',
      title: '原创 Q 版海豚宝宝 IP 形象',
      author: 'workbench-image',
    },
    style: STYLE,
    character: {
      name: '豚啵啵',
      species: '拟人 · Q 版海豚宝宝',
      proportion: '约 2 头身，大头小身，圆润海豚头与短圆吻部，直立双足，鳍状短手臂无手指，短粗腿三趾脚掌，身后两瓣小尾鳍',
      face: '圆润海豚头、短圆吻部与白色下颌；深蓝大眼带双白色高光、珊瑚粉腮红；头顶后侧小背鳍；默认明朗好奇的笑脸',
      palette,
      outfit: '只穿一条白色纸尿裤，浅蓝滚边和侧贴，正面印一只小海豚、一颗黄星星和两条浅蓝波浪线，露出蓝色皮肤与白色肚皮',
      markers: '海豚蓝皮肤 + 白色肚皮与下颌；短圆吻部；深蓝大眼双高光 + 珊瑚粉腮红；后脑小背鳍；两瓣小尾鳍；三趾脚掌与无指鳍状小手；白色纸尿裤 + 小海豚/黄星/波浪线印花',
      lineStyle: '亮面厚涂卡通，清晰深蓝描边，柔和渐变高光与轻微立体体积，圆润光滑；无纸纹、无彩铅线、无水彩颗粒',
      locks: [
        '2 头身大头小身比例',
        '海豚蓝皮肤 + 白色肚皮与白色下颌',
        '深蓝大眼双高光 + 珊瑚粉腮红',
        '后脑小背鳍 + 身后两瓣尾鳍',
        '白色纸尿裤 + 小海豚/黄星/波浪线印花',
        '三趾脚掌与无指鳍状小手',
        '亮面厚涂卡通 + 清晰深蓝描边',
      ],
      flexible:
        '表情、姿势、镜头景别与视角、临时配饰（潜水镜、围巾、睡帽、雨伞、小书包等）、海洋小生物、泡泡/水滴精灵、其他颜色海豚或拟人伙伴与一次性配角、水花气泡光影、背景配色与场景',
      acting:
        '情绪基线是明朗、友好、好奇、爱玩；动作可以夸张，但头身比、吻部、背鳍、尾鳍、蓝白配色、纸尿裤本体与印花不变。可按文案加入临时配饰和场景型装扮道具，但不能遮挡或替换纸尿裤本体，不加成年人类服装。允许按语义出现海洋小生物、泡泡/水滴精灵、其他颜色的海豚或拟人伙伴和一次性配角，配角不抢主体并保持亮面厚涂卡通画法。多角色场景用体型、配色和位置区分。',
      notes:
        '豚啵啵是账号主 IP：始终是海豚宝宝本体，不画成人脸、人类头发或人类皮肤；纸尿裤是固定服装，印花保持小海豚 + 黄星 + 两条波浪线；临时配饰和配角可按文案出现但不能改变本体结构与识别锚点；亮面厚涂卡通是统一画风。',
      tags: ['治愈', '萌系', '拟人', '海豚宝宝', '厚涂', '亮面', 'IP 形象', '贴纸'],
      redrawUseOwnStyle: true,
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
          <span>${entry.size} · ${entry.quality} · ${entry.selected ? '选定稿' : `${Math.round((entry.elapsedMs ?? 0) / 1000)}s`}</span>
          <details><summary>提示词</summary><pre>${escapeHtml(entry.prompt)}</pre></details>
        </figcaption>
      </figure>`,
    )
    .join('\n')
  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8" />
<title>豚啵啵 · IP 形象</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 40px 32px 64px; background: #eef8fb; color: #234254; font: 14px/1.6 -apple-system, "PingFang SC", sans-serif; }
  header { max-width: 1180px; margin: 0 auto 32px; }
  h1 { margin: 0 0 8px; font-size: 32px; letter-spacing: .08em; }
  p.meta { margin: 0; color: #5d7e91; }
  main { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 28px; }
  figure { margin: 0; background: #ffffff; border: 1px solid #d7ebf2; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 24px rgba(40, 95, 125, .08); }
  figure img { display: block; width: 100%; height: auto; background: #f4fbfd; }
  figcaption { padding: 14px 16px 16px; display: grid; gap: 6px; }
  figcaption strong { font-size: 15px; }
  figcaption span { color: #6b8b9d; font-size: 12px; }
  details { margin-top: 4px; }
  summary { cursor: pointer; color: #2c7a9e; font-size: 12px; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 8px 0 0; padding: 10px; background: #f0f9fc; border-radius: 8px; font-size: 11px; line-height: 1.55; max-height: 260px; overflow: auto; }
</style>
<header>
  <h1>豚啵啵 · IP 形象</h1>
  <p class="meta">亮面厚涂卡通 · 用户原图封面 + 三视图与细节设定板 + 表情动作设定板 · 共 ${entries.length} 张</p>
</header>
<main>${cards}</main>
</html>`
  await writeFile(join(OUT, 'index.html'), html)
}

async function main() {
  if (!existsSync(join(ROOT, '.env'))) throw new Error('缺少 .env')
  await mkdir(IMAGES, { recursive: true })

  const manifestPath = join(OUT, 'manifest.json')
  let manifest = []
  if (existsSync(manifestPath)) {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8')).shots ?? []
  }

  if (!existsSync(COVER_SOURCE)) throw new Error(`缺少用户原图母版：${COVER_SOURCE}`)
  const coverTarget = join(IMAGES, '01-cover.png')
  if (FORCE || !existsSync(coverTarget)) {
    await copyFile(COVER_SOURCE, coverTarget)
    console.log(`封面使用原图：${COVER_SOURCE} -> ${coverTarget}`)
  }
  const coverEntry = {
    id: 'cover',
    file: '01-cover.png',
    purpose: SHOTS[0].purpose,
    size: '1024x1024',
    quality: QUALITY,
    role: 'cover',
    view: null,
    refs: [],
    prompt: '用户提供的原图，直接作为封面，不重绘。',
    revisedPrompt: null,
    seed: null,
    bytes: (await readFile(coverTarget)).length,
    elapsedMs: 0,
  }
  manifest = [coverEntry, ...manifest.filter((item) => item.id !== 'cover')]
  await writeFile(manifestPath, JSON.stringify({ model: MODEL, quality: QUALITY, shots: manifest }, null, 2))

  if (!CARD_ONLY) {
    const targets = SHOTS.filter(
      (shot) => shot.id !== 'cover' && (ONLY.length === 0 || ONLY.includes(shot.id)),
    )
    if (targets.length === 0 && !ONLY.includes('cover')) {
      throw new Error(`--only 没有匹配的镜头：${ONLY.join(',')}`)
    }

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
  } else {
    manifest = manifest
      .filter((entry) => SHOTS.some((shot) => shot.id === entry.id))
      .map((entry) => {
        const shot = SHOTS.find((item) => item.id === entry.id)
        return { ...entry, purpose: shot.purpose, size: shot.size, role: shot.role, view: shot.view, prompt: shot.prompt }
      })
    await writeFile(manifestPath, JSON.stringify({ model: MODEL, quality: QUALITY, shots: manifest }, null, 2))
  }

  const card = buildCard()
  await writeFile(join(OUT, 'character-card.json'), JSON.stringify(card, null, 2))
  await writeContactSheet(manifest)
  console.log(`\n角色卡 ${join(OUT, 'character-card.json')}`)
  console.log(`预览页 ${join(OUT, 'index.html')}`)
}

await main()
