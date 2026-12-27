/** 把两格文案转成插画简述（分镜提示词），供单格生图使用。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'
import { chatJson } from '../openai/json.ts'

export interface PanelCopyInput {
  index: number
  top: string
  bottom: string
}

export interface PanelBrief {
  index: number
  top: string
  bottom: string
}

export interface BuildPanelBriefsInput {
  panels: PanelCopyInput[]
  character: string
  style: string
  signal?: AbortSignal
}

const FALLBACK_BRIEF =
  '角色做出与文案相呼应的动作，周围错落摆放 3–5 个象征性复古图鉴物件，奇珍柜式拼贴，画面里不要出现文字。'

export function fallbackBrief(): string {
  return FALLBACK_BRIEF
}

export function fallbackBriefs(panels: PanelCopyInput[]): PanelBrief[] {
  return panels.map((panel) => ({ index: panel.index, top: FALLBACK_BRIEF, bottom: FALLBACK_BRIEF }))
}

function toBrief(item: unknown): PanelBrief | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const index = typeof record.index === 'number' ? record.index : Number(record.index)
  if (!Number.isInteger(index)) return null
  const top = typeof record.top === 'string' ? record.top.trim() : ''
  const bottom = typeof record.bottom === 'string' ? record.bottom.trim() : ''
  if (!top && !bottom) return null
  return { index, top, bottom }
}

export function parsePanelBriefs(raw: string, panels: PanelCopyInput[]): PanelBrief[] {
  const data = extractJson(raw, '分镜提示词')
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).items)
      ? ((data as Record<string, unknown>).items as unknown[])
      : []
  const byIndex = new Map<number, PanelBrief>()
  for (const item of list) {
    const brief = toBrief(item)
    if (brief) byIndex.set(brief.index, brief)
  }
  return panels.map((panel) => {
    const found = byIndex.get(panel.index)
    return {
      index: panel.index,
      top: found?.top || FALLBACK_BRIEF,
      bottom: found?.bottom || FALLBACK_BRIEF,
    }
  })
}

/** 一次文本调用给所有两格写出上/下格插画简述。 */
export async function buildPanelBriefs(input: BuildPanelBriefsInput): Promise<PanelBrief[]> {
  if (input.panels.length === 0) return []
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成分镜提示词' })
  }

  const lines = input.panels
    .map((panel) => `#${panel.index + 1}\n上格：${panel.top || '（空）'}\n下格：${panel.bottom || '（空）'}`)
    .join('\n\n')

  const prompt = `你是复古博物图鉴插画的文物分镜师。下面每一条是一张上下双格图的两格文案。请为每一格写一条插画简述，供图像模型生成单格插画使用。

要求：
- 每格 40–80 字，写清：角色动作 + 3–5 个象征性物件 + 物件如何围绕或衬托角色。
- 主角统一用「角色」指代，不要写具体物种、服装、身份或长相（主角形象由后续角色参考图决定）。
- 保持「复古博物图鉴 / 老百科全书插图」的奇珍柜拼贴感，不要现代场景、不要办公电脑等现代器物。
- 不要出现任何文字、标题、字母、数字、logo、水印，也不要把文案原文写进画面描述。
- 角色设定：${input.character.slice(0, 1400) || '参考角色参考图'}
- 风格：${input.style.slice(0, 1200) || '复古博物图鉴'}

只输出 JSON 数组，不要 Markdown 代码块、不要解释：
[{"index":0,"top":"上格插画简述","bottom":"下格插画简述"}]

文案：
${lines}`

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。不要改写文案，只输出插画简述。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.4,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 4000,
      maxMaxTokens: 8000,
      retryPrompt: '上次输出无法解析。请只输出 JSON 数组：[{"index":0,"top":"...","bottom":"..."}]，不要代码块。',
      signal: input.signal,
      logLabel: '分镜提示词',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => parsePanelBriefs(raw, input.panels),
    },
  )

  return result.data
}
