/** 文本端点自检：打印实际 upstream、模型列表，并做一次最小 chat 请求。 */

import { existsSync } from 'node:fs'
import { normalizeRelayTarget } from './relay-path.mjs'

for (const file of ['.env', '.env.local']) {
  if (existsSync(file)) process.loadEnvFile(file)
}

const target = normalizeRelayTarget(process.env.RELAY_TARGET_TEXT ?? '')
const key = (process.env.VITE_TEXT_API_KEY ?? '').trim()
const model = (process.env.VITE_TEXT_MODEL ?? '').trim()
const session = (process.env.RELAY_TEXT_SESSION ?? '').trim() || 'workbench-image'
const base = target.endsWith('/v1') ? target : `${target}/v1`

function snippet(text, max = 500) {
  return text.replace(/\s+/g, ' ').trim().slice(0, max)
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

if (!target) {
  console.error('缺少 RELAY_TARGET_TEXT，无法自检。')
  process.exit(1)
}
if (!key) {
  console.error('缺少 VITE_TEXT_API_KEY，无法自检。')
  process.exit(1)
}

console.log(`target:   ${target}`)
console.log(`upstream: ${base}`)
console.log(`model:    ${model || '(未配置 VITE_TEXT_MODEL)'}`)
console.log(`session:  ${session}`)
console.log('key:      ***')

let modelsResponse
try {
  modelsResponse = await fetch(`${base}/models`, {
    headers: {
      Authorization: `Bearer ${key}`,
      'x-opencode-session': session,
    },
  })
} catch (error) {
  console.error(`\n请求 ${base}/models 失败：${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}

const modelsText = await modelsResponse.text()
const modelsJson = parseJson(modelsText)
const ids = Array.isArray(modelsJson?.data)
  ? modelsJson.data.map((item) => item?.id).filter((id) => typeof id === 'string')
  : []

console.log(`\nGET ${base}/models -> ${modelsResponse.status}`)
if (ids.length > 0) {
  console.log('models:')
  for (const id of ids.slice(0, 40)) console.log(`  - ${id}`)
  if (model && !ids.includes(model)) {
    console.log(`\n⚠️ 当前 VITE_TEXT_MODEL 不在模型列表中：${model}`)
  }
} else {
  console.log(snippet(modelsText))
}

if (!model) {
  console.log('\n未配置 VITE_TEXT_MODEL，跳过 chat 请求。')
  process.exit(modelsResponse.ok ? 0 : 1)
}

let chatResponse
try {
  chatResponse = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      'x-opencode-session': session,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: '只回复 OK' }],
      max_tokens: 256,
      stream: false,
    }),
  })
} catch (error) {
  console.error(
    `\n请求 ${base}/chat/completions 失败：${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(1)
}

const chatText = await chatResponse.text()
console.log(`\nPOST ${base}/chat/completions -> ${chatResponse.status}`)
console.log(snippet(chatText, 800))

if (!chatResponse.ok) {
  console.log('\n提示：404 多半是路径或模型名不对；401/403 是 key；429 是额度。')
  process.exitCode = 1
}

// 视觉预算矩阵：需要 dev server 和 --vision-url。
const urlIndex = process.argv.indexOf('--vision-url')
const xhsUrl = urlIndex >= 0 ? process.argv[urlIndex + 1] : ''
const tinyImage =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2ZQAAAABJRU5ErkJggg=='

async function loadVisionImage() {
  if (!xhsUrl) return { image: tinyImage, label: '1x1 测试图（未传 --vision-url）' }
  try {
    const response = await fetch(`${process.env.WORKBENCH_DEV_URL || 'http://127.0.0.1:5176'}/api/xhs/extract`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: xhsUrl }),
    })
    const payload = await response.json()
    const image = Array.isArray(payload.images) ? payload.images[0] : ''
    if (typeof image === 'string' && image.startsWith('data:image/')) {
      return { image, label: `笔记第一张图（${payload.title || '未命名'}）` }
    }
  } catch {
    // 落到测试图。
  }
  return { image: tinyImage, label: '读取笔记失败，退回 1x1 测试图' }
}

async function visionMatrix() {
  const { image, label } = await loadVisionImage()
  console.log(`\n=== 视觉预算矩阵：${label} ===`)
  console.log('预算\t模式\t状态\tfinish\tcontent\treasoning\ttokens(推理/完成)\t耗时')
  const prompt =
    '逐字提取这张图片里的文字，不要总结、不改写。只输出 JSON：{"textBlocks":[{"type":"title|bullet|paragraph","text":"..."}],"description":"画面主体、场景、配色","style":"画风","confidence":0.9}'
  const budgets = [4000, 8000]
  const modes = ['default', 'low', 'off']
  const results = []

  for (const budget of budgets) {
    for (const mode of modes) {
      const body = {
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: image, detail: 'high' } },
            ],
          },
        ],
        max_tokens: budget,
        stream: false,
      }
      if (mode === 'low') body.reasoning_effort = 'low'
      if (mode === 'off') body.thinking = { type: 'disabled' }

      const started = Date.now()
      try {
        const response = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'content-type': 'application/json',
            'x-opencode-session': session,
          },
          body: JSON.stringify(body),
        })
        const text = await response.text()
        const json = parseJson(text)
        const choice = json?.choices?.[0]
        const content = choice?.message?.content ?? ''
        const reasoning = choice?.message?.reasoning_content ?? choice?.message?.reasoning ?? ''
        const reasoningTokens = json?.usage?.completion_tokens_details?.reasoning_tokens ?? 0
        const completionTokens = json?.usage?.completion_tokens ?? 0
        const elapsed = ((Date.now() - started) / 1000).toFixed(1)
        results.push({ budget, mode, ok: response.ok && content.length > 0, reasoningTokens })
        console.log(
          `${budget}\t${mode}\t${response.status}\t${choice?.finish_reason ?? '-'}\t${content.length}\t${reasoning.length}\t${reasoningTokens}/${completionTokens}\t${elapsed}s`,
        )
      } catch (error) {
        console.log(`${budget}\t${mode}\terror\t-\t-\t-\t-\t${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }

  const usable = results.filter((item) => item.ok).sort((a, b) => a.reasoningTokens - b.reasoningTokens)
  if (usable.length > 0) {
    const best = usable[0]
    console.log(`\n推荐组合：预算 ${best.budget} · 模式 ${best.mode}（content > 0 且 reasoning 最少）`)
  } else {
    console.log('\n没有组合返回正文；先检查模型是否支持图片，或换更大的预算。')
  }
}

if (process.argv.includes('--vision') || urlIndex >= 0) {
  await visionMatrix()
} else {
  console.log('\n跳过视觉预算矩阵：需要时加 --vision 或 --vision-url <链接>')
}

