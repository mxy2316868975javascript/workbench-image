/** 把两格文案转成插画分镜：每格拆成「画面简述 + 表情 + 动作 + 手势」。 */

import { ENDPOINTS, isEndpointConfigured } from '../endpoints.ts'
import { AppError } from '../errors.ts'
import { extractJson } from '../openai/extract-json.ts'

export interface PanelCopyInput {
  index: number
  top: string
  bottom: string
}

export interface PanelBrief {
  description: string
  expression: string
  action: string
  gesture: string
}

export interface PanelBriefItem {
  index: number
  top: PanelBrief
  bottom: PanelBrief
}

export interface BuildPanelBriefsInput {
  panels: PanelCopyInput[]
  character: string
  style: string
  signal?: AbortSignal
}

function emptyBrief(): PanelBrief {
  return {
    description:
      '角色做出与文案相呼应的动作，周围错落摆放 3–5 个象征性复古图鉴物件，奇珍柜式拼贴，画面里不要出现文字。',
    expression: '与文案情绪一致的自然表情',
    action: '与文案含义相呼应的动作',
    gesture: '清晰、指向性明确的手势',
  }
}

export function fallbackPanelBrief(): PanelBrief {
  return emptyBrief()
}

export function fallbackBriefs(panels: PanelCopyInput[]): PanelBriefItem[] {
  return panels.map((panel) => ({ index: panel.index, top: emptyBrief(), bottom: emptyBrief() }))
}

/** 兼容旧草稿里的纯字符串分镜，以及新对象结构。 */
export function normalizePanelBrief(value: unknown): PanelBrief {
  if (typeof value === 'string') {
    return { description: value.trim(), expression: '', action: '', gesture: '' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...emptyBrief() }
  const record = value as Record<string, unknown>
  const read = (key: string) => (typeof record[key] === 'string' ? (record[key] as string).trim() : '')
  const brief = {
    description: read('description'),
    expression: read('expression'),
    action: read('action'),
    gesture: read('gesture'),
  }
  if (!brief.description && !brief.expression && !brief.action && !brief.gesture) return { ...emptyBrief() }
  return brief
}

function toBriefItem(item: unknown): PanelBriefItem | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const index = typeof record.index === 'number' ? record.index : Number(record.index)
  if (!Number.isInteger(index)) return null
  return {
    index,
    top: normalizePanelBrief(record.top),
    bottom: normalizePanelBrief(record.bottom),
  }
}

export function parsePanelBriefs(raw: string, panels: PanelCopyInput[]): PanelBriefItem[] {
  const data = extractJson(raw, '分镜提示词')
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).items)
      ? ((data as Record<string, unknown>).items as unknown[])
      : []
  const byIndex = new Map<number, PanelBriefItem>()
  for (const item of list) {
    const brief = toBriefItem(item)
    if (brief) byIndex.set(brief.index, brief)
  }
  return panels.map((panel) => {
    const found = byIndex.get(panel.index)
    return {
      index: panel.index,
      top: found?.top ?? emptyBrief(),
      bottom: found?.bottom ?? emptyBrief(),
    }
  })
}

/** 一次文本调用给所有两格写出四项分镜。 */
export async function buildPanelBriefs(input: BuildPanelBriefsInput): Promise<PanelBriefItem[]> {
  if (input.panels.length === 0) return []
  if (!isEndpointConfigured(ENDPOINTS.text)) {
    throw new AppError({ kind: 'validation', message: '未配置文本模型，无法生成分镜提示词' })
  }

  const { chatJson } = await import('../openai/json.ts')
  const lines = input.panels
    .map((panel) => `#${panel.index + 1}\n上格：${panel.top || '（空）'}\n下格：${panel.bottom || '（空）'}`)
    .join('\n\n')

  const prompt = `你是复古博物图鉴插画的文物分镜师。下面每一条是一张上下双格图的两格文案。请为每一格写四项分镜，供图像模型生成单格插画使用。

要求：
- description：40–80 字，写清角色动作、3–5 个象征性物件、物件如何围绕或衬托角色。
- expression：明确的情绪词（如惊讶、委屈、笃定、松一口气、困惑、压抑）。
- action：具体动作（如站在木桥一端、趴在桌前、举起双手、指向门外）。
- gesture：清晰的手势（如指向标题、握拳、摊手、托腮、比数字、捂脸）。
- 主角统一用「角色」指代，不要写具体物种、服装、身份或长相（主角形象由后续角色参考图决定）。
- 保持「复古博物图鉴 / 老百科全书插图」的奇珍柜拼贴感，不要现代场景、不要办公电脑等现代器物。
- 不要出现任何文字、标题、字母、数字、logo、水印，也不要把文案原文写进画面描述。
- 角色设定：${input.character.slice(0, 1400) || '参考角色参考图'}
- 风格：${input.style.slice(0, 1200) || '复古博物图鉴'}

只输出 JSON 数组，不要 Markdown 代码块、不要解释：
[{"index":0,"top":{"description":"上格画面简述","expression":"表情","action":"动作","gesture":"手势"},"bottom":{"description":"下格画面简述","expression":"表情","action":"动作","gesture":"手势"}}]

文案：
${lines}`

  const result = await chatJson(
    { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
    {
      model: ENDPOINTS.text.model,
      messages: [
        { role: 'system', content: '你只输出合法 JSON。不要改写文案，只输出分镜的四项字段。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.4,
      stream: true,
      extra: { thinking: { type: 'disabled' } },
    },
    {
      baseMaxTokens: 5000,
      maxMaxTokens: 10000,
      retryPrompt:
        '上次输出无法解析。请只输出 JSON 数组：[{"index":0,"top":{"description":"...","expression":"...","action":"...","gesture":"..."},"bottom":{"description":"...","expression":"...","action":"...","gesture":"..."}}]，不要代码块。',
      signal: input.signal,
      logLabel: '分镜提示词',
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      parse: (raw) => parsePanelBriefs(raw, input.panels),
    },
  )

  return result.data
}
