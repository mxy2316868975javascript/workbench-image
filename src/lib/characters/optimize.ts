/**
 * 角色卡 AI 优化：读现有设定和参考图，补全 persona、配色角色、表情与动作。
 * 默认只补空缺；覆盖重写由调用方显式传入 overwrite。
 */

import { AppError } from '../errors.ts'
import { resizeDataUrl } from '../image-data.ts'
import type { ChatContentPart, ChatMessage, OpenAIEndpoint } from '../openai/types.ts'
import { createCharacterAsset } from './assets.ts'
import { extractImportJson } from './import.ts'
import type { CharacterAsset, CharacterColor, CharacterDraft, CharacterPersona } from './types.ts'
import {
  ASSET_DESC_MAX,
  ASSET_NAME_MAX,
  BOUNDARY_MAX,
  MAX_EXPRESSIONS,
  MAX_PALETTE,
  MAX_POSES,
  PERSONA_BACKGROUND_MAX,
  PERSONA_TEXT_MAX,
} from './types.ts'
import { sanitizeAssets, sanitizePalette, sanitizePersona } from './validate.ts'

const SYSTEM_PROMPT = `你是角色 IP 设定编辑。用户给一张角色卡的当前字段，可能还有封面或参考图。
你的任务是补全或重写四块内容：人格、色板角色、表情槽位、动作槽位。

只输出一个 JSON 对象，不要 Markdown 代码块、解释或多余字段。结构：
{
  "persona": {
    "personality": "性格，一到两句，写具体行为倾向",
    "voice": "语气、句长、用词习惯、口头禅",
    "background": "身份、职业、时代、世界观",
    "boundaries": ["三到五条这个 IP 不会做的事"]
  },
  "palette": [{ "name": "部位", "role": "primary | secondary | accent", "hex": "#RRGGBB" }],
  "expressions": [{ "name": "表情名", "description": "一句可执行描述，写眼睛、眉毛、嘴" }],
  "poses": [{ "name": "动作名", "description": "一句可执行描述，写重心、四肢、道具" }],
  "suggestions": ["最多五条短建议"]
}

规则：
- 不要改写已有外貌事实；所有新内容必须和 face / outfit / markers / locks 一致。
- persona.personality 和 persona.voice 各不超过 ${PERSONA_TEXT_MAX} 字；background 不超过 ${PERSONA_BACKGROUND_MAX} 字；boundaries 三到五条，每条不超过 ${BOUNDARY_MAX} 字。
- palette 最多 ${MAX_PALETTE} 组，hex 必须是 #RRGGBB。已有颜色必须保留原 hex，只把 name 写成部位、role 标成主色/辅色/点缀；色板为空时才提出新颜色。
- expressions ${MAX_EXPRESSIONS} 个以内、至少 4 个；poses ${MAX_POSES} 个以内、至少 3 个；name 不超过 ${ASSET_NAME_MAX} 字，description 不超过 ${ASSET_DESC_MAX} 字且必须可执行。
- 只补空缺模式：已有内容的字段不要改写；palette 非空时只补 role 归类；expressions 或 poses 非空时整块跳过。
- 覆盖重写模式：可以重写 persona、palette、expressions、poses，但仍要保留现有视觉锚点。
- suggestions 用中文短句，指出了哪些设定还值得补，不要重复 JSON 里的内容。`

export interface OptimizeCharacterInput {
  draft: CharacterDraft
  /** 封面/参考图的 data URL，最多取 3 张 */
  referenceImages?: string[]
  overwrite: boolean
}

export interface CharacterOptimizeResult {
  persona?: CharacterPersona
  palette?: CharacterColor[]
  expressions?: CharacterAsset[]
  poses?: CharacterAsset[]
  suggestions: string[]
}

export interface CharacterOptimizePatch {
  persona?: CharacterPersona
  palette?: CharacterColor[]
  expressions?: CharacterAsset[]
  poses?: CharacterAsset[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readStringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems)
}

/** 发给模型的当前卡字段；不含镜头和生成参数。 */
export function buildOptimizeCardPayload(draft: CharacterDraft): Record<string, unknown> {
  return {
    name: draft.name,
    species: draft.species,
    proportion: draft.proportion,
    face: draft.face,
    palette: draft.palette.map(({ name, role, hex }) => ({ name, role, hex })),
    outfit: draft.outfit,
    markers: draft.markers,
    lineStyle: draft.lineStyle,
    style: draft.style,
    locks: draft.locks,
    flexible: draft.flexible,
    acting: draft.acting,
    notes: draft.notes,
    tags: draft.tags,
    persona: draft.persona,
  }
}

export function buildOptimizePrompt(input: Pick<OptimizeCharacterInput, 'draft' | 'overwrite'>): string {
  const mode = input.overwrite
    ? '覆盖重写：可以重写 persona、palette、expressions、poses，但仍要保留现有视觉锚点。'
    : '只补空缺：已有内容的字段不要改写；palette 非空时只补 role；expressions 或 poses 非空时整块跳过。'
  return `当前角色卡：\n${JSON.stringify(buildOptimizeCardPayload(input.draft), null, 2)}\n\n${mode}`
}

export function parseOptimizeResult(raw: string): CharacterOptimizeResult {
  const parsed = extractImportJson(raw)
  if (!isRecord(parsed)) throw new AppError({ kind: 'validation', message: '优化结果不是 JSON 对象' })

  return {
    persona: isRecord(parsed.persona) ? sanitizePersona(parsed.persona) : undefined,
    palette: Array.isArray(parsed.palette) ? sanitizePalette(parsed.palette) : undefined,
    expressions: Array.isArray(parsed.expressions) ? sanitizeAssets(parsed.expressions, 'expression') : undefined,
    poses: Array.isArray(parsed.poses) ? sanitizeAssets(parsed.poses, 'pose') : undefined,
    suggestions: readStringArray(parsed.suggestions, 5, 120),
  }
}

export interface OptimizeCharacterOptions {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
}

/** 调文本模型做一次角色卡优化；返回清洗后的部分结果，合并逻辑在 buildOptimizePatch。 */
export async function optimizeCharacter(
  input: OptimizeCharacterInput,
  options: OptimizeCharacterOptions,
): Promise<CharacterOptimizeResult> {
  if (!options.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先在「设置」或 .env 配置文本模型' })
  }

  const content: ChatContentPart[] = [{ type: 'text', text: buildOptimizePrompt(input) }]
  const images = await Promise.all(
    (input.referenceImages ?? []).slice(0, 3).map((image) => resizeDataUrl(image, 1024, 0.85)),
  )
  for (const image of images) {
    content.push({ type: 'image_url', image_url: { url: image } })
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content },
  ]

  // 动态加载：openai 客户端只在实际请求时需要，纯逻辑测试不拉整条网络栈。
  const { chatJson } = await import('../openai/json.ts')
  const result = await chatJson(
    options.endpoint,
    { model: options.model, messages, temperature: 0.5, extra: { thinking: { type: 'disabled' } } },
    {
      baseMaxTokens: 3000,
      maxMaxTokens: 6000,
      signal: options.signal,
      // 带图时首个 token 可能要等视觉预填充。
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      logLabel: '角色卡优化',
      parse: parseOptimizeResult,
    },
  )

  return result.data
}

function changed<T>(before: T, after: T): boolean {
  return JSON.stringify(before) !== JSON.stringify(after)
}

function buildPersonaPatch(
  current: CharacterPersona,
  proposed: CharacterPersona,
  overwrite: boolean,
): CharacterPersona | undefined {
  if (overwrite) {
    const next = {
      personality: proposed.personality,
      voice: proposed.voice,
      background: proposed.background,
      boundaries: [...proposed.boundaries],
    }
    return changed(current, next) ? next : undefined
  }

  const next: CharacterPersona = {
    personality: current.personality.trim() ? current.personality : proposed.personality,
    voice: current.voice.trim() ? current.voice : proposed.voice,
    background: current.background.trim() ? current.background : proposed.background,
    boundaries: current.boundaries.length > 0 ? [...current.boundaries] : [...proposed.boundaries],
  }
  return changed(current, next) ? next : undefined
}

/**
 * 只补空缺：保留原色板的 id / name / hex，只把 role 更新成模型给的分类。
 * 色板为空时才整块采用模型的配色。
 */
function buildPalettePatch(current: CharacterColor[], proposed: CharacterColor[], overwrite: boolean) {
  if (proposed.length === 0) return undefined

  if (overwrite || current.length === 0) {
    return changed(current, proposed) ? proposed : undefined
  }

  const roleByName = new Map(proposed.map((color) => [color.name.trim().toLowerCase(), color.role]))
  const next = current.map((color, index) => {
    const role = roleByName.get(color.name.trim().toLowerCase()) ?? proposed[index]?.role ?? color.role
    return role === color.role ? color : { ...color, role }
  })
  return changed(current, next) ? next : undefined
}

function buildAssetPatch(
  current: CharacterAsset[],
  proposed: CharacterAsset[],
  kind: 'expression' | 'pose',
  overwrite: boolean,
): CharacterAsset[] | undefined {
  if (proposed.length === 0) return undefined
  if (!overwrite && current.length > 0) return undefined

  const next = proposed.map((item) =>
    createCharacterAsset(kind, { name: item.name, description: item.description, imageId: null }),
  )
  return changed(current, next) ? next : undefined
}

/**
 * 把模型结果合并成可应用的 patch。
 * 只补空缺模式下，persona 逐字段合并、palette 只更新 role、表情/动作仅在原为空时采用。
 */
export function buildOptimizePatch(
  draft: CharacterDraft,
  result: CharacterOptimizeResult,
  overwrite: boolean,
): CharacterOptimizePatch {
  const patch: CharacterOptimizePatch = {}

  if (result.persona) {
    const persona = buildPersonaPatch(draft.persona, result.persona, overwrite)
    if (persona) patch.persona = persona
  }
  if (result.palette) {
    const palette = buildPalettePatch(draft.palette, result.palette, overwrite)
    if (palette) patch.palette = palette
  }
  const expressions = buildAssetPatch(draft.expressions, result.expressions ?? [], 'expression', overwrite)
  if (expressions) patch.expressions = expressions
  const poses = buildAssetPatch(draft.poses, result.poses ?? [], 'pose', overwrite)
  if (poses) patch.poses = poses

  return patch
}
