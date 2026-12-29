/**
 * 角色卡按问题修复：校准循环里一致性评分不达标时，读 issues 改视觉锚点。
 * 与 optimize.ts 的分工：optimize 补全人格、色板角色和表情动作槽位；
 * repair 只改影响外貌一致性的描述字段，不改人格，也不改写已有 locks。
 */

import { AppError } from '../errors.ts'
import type { ChatContentPart, ChatMessage, OpenAIEndpoint } from '../openai/types.ts'
import { extractImportJson } from './import.ts'
import type { CharacterColor, CharacterDraft } from './types.ts'
import { MAX_LOCKS } from './types.ts'
import { sanitizePalette } from './validate.ts'

/** 视觉描述字段的长度上限；validateDraft 不检查这几个字段，这里兜底防止污染出图提示词。 */
export const REPAIR_TEXT_MAX = 300
const REPAIR_REASON_MAX = 200

const REPAIR_TEXT_FIELDS = ['face', 'outfit', 'markers', 'species', 'proportion', 'lineStyle'] as const
export type RepairTextField = (typeof REPAIR_TEXT_FIELDS)[number]

const SYSTEM_PROMPT = `你是角色 IP 设定的校准编辑。用户给你一张角色卡的当前字段、参考图，以及一轮试拍的一致性评分 issues。
试拍图是从这张卡生成的，评分指出它和参考图哪里不一致。你的任务是把卡里导致偏差的描述改准确。

只输出一个 JSON 对象，不要 Markdown 代码块、解释或多余字段：
{
  "face": "改后的头脸描述，未改动就省略",
  "outfit": "改后的服装描述，未改动就省略",
  "markers": "改后的标志物描述，未改动就省略",
  "species": "改后的物种与拟人度，未改动就省略",
  "proportion": "改后的头身比与体型，未改动就省略",
  "lineStyle": "改后的线条与上色，未改动就省略",
  "palette": [{ "name": "部位", "role": "primary | secondary | accent", "hex": "#RRGGBB" }],
  "appendLocks": ["新增的禁改项"],
  "reason": "一句话说明这轮改了哪几项、对应哪条 issue"
}

规则：
- 只输出需要修改的字段；没改的字段直接省略，不要原样返回已有内容。
- 已有 locks 是硬约束，不能改写或删除。如果某条 issue 指向的特征还没被锁住，用 appendLocks 追加。
- face 写脸型、眼睛、鼻子或喙、发型或呆毛；outfit 写结构、颜色、材质；markers 写一眼能认出的标志物。都要具体到能直接画出来。
- palette 只在评分指出配色偏差时输出；只写需要修正的部位，hex 必须是 #RRGGBB。
- 提不出具体改进时省略全部字段，只在 reason 里说明原因。
- 参考图是判断依据：改后的描述必须能在参考图里找到对应特征。
- 不要写"更准确""更协调"这类空话，用具体特征替换模糊表述。`

export interface CharacterRepairInput {
  draft: CharacterDraft
  /** 上一轮评分返回的具体差异 */
  issues: string[]
  /** 参考图 data URL，最多取 3 张 */
  referenceImages?: string[]
}

export interface CharacterRepairResult {
  face?: string
  outfit?: string
  markers?: string
  species?: string
  proportion?: string
  lineStyle?: string
  palette?: CharacterColor[]
  /** 只追加，不改写已有 locks */
  appendLocks?: string[]
  reason: string
}

export interface RepairCharacterOptions {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function readLockList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const items: string[] = []
  for (const item of value) {
    const text = readText(item, 60)
    if (!text || seen.has(text)) continue
    seen.add(text)
    items.push(text)
    if (items.length >= MAX_LOCKS) break
  }
  return items
}

/** 发给模型的当前卡字段；只包含影响出图外观的部分，不带镜头和出图参数。 */
export function buildRepairCardPayload(draft: CharacterDraft): Record<string, unknown> {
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
  }
}

export function buildRepairPrompt(input: CharacterRepairInput): string {
  const issues = input.issues.map((issue, index) => `${index + 1}. ${issue.trim()}`).filter((line) => line.length > 3)
  const issueBlock = issues.length > 0 ? issues.join('\n') : '（评分没有给出具体问题，请对照参考图自查）'
  return `当前角色卡：\n${JSON.stringify(buildRepairCardPayload(input.draft), null, 2)}\n\n本轮试拍的一致性问题：\n${issueBlock}`
}

export function parseRepairResult(raw: string): CharacterRepairResult {
  const parsed = extractImportJson(raw)
  if (!isRecord(parsed)) throw new AppError({ kind: 'validation', message: '校准修复结果不是 JSON 对象' })

  const result: CharacterRepairResult = {
    reason: readText(parsed.reason, REPAIR_REASON_MAX) || '模型没有说明改动理由',
  }
  for (const field of REPAIR_TEXT_FIELDS) {
    const value = readText(parsed[field], REPAIR_TEXT_MAX)
    if (value) result[field] = value
  }
  if (Array.isArray(parsed.palette)) {
    const palette = sanitizePalette(parsed.palette)
    if (palette.length > 0) result.palette = palette
  }
  const locks = readLockList(parsed.appendLocks)
  if (locks.length > 0) result.appendLocks = locks

  return result
}

/**
 * 把修复结果合并进卡。
 * 只覆盖模型明确给出的字段；appendLocks 追加去重，超出上限时截断。
 */
export function applyRepair(draft: CharacterDraft, result: CharacterRepairResult): CharacterDraft {
  const text: Partial<Record<RepairTextField, string>> = {}
  for (const field of REPAIR_TEXT_FIELDS) {
    const value = result[field]?.trim().slice(0, REPAIR_TEXT_MAX)
    if (value) text[field] = value
  }

  const next: CharacterDraft = { ...draft, ...text }
  if (result.palette && result.palette.length > 0) next.palette = result.palette
  if (result.appendLocks && result.appendLocks.length > 0) {
    const seen = new Set(next.locks)
    const merged = [...next.locks]
    for (const lock of result.appendLocks) {
      const value = lock.trim()
      if (!value || seen.has(value)) continue
      seen.add(value)
      merged.push(value)
    }
    next.locks = merged.slice(0, MAX_LOCKS)
  }

  return next
}

/** 调文本模型做一次校准修复；返回清洗后的结果，合并由 applyRepair 完成。 */
export async function repairCard(
  input: CharacterRepairInput,
  options: RepairCharacterOptions,
): Promise<CharacterRepairResult> {
  if (!options.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先在「设置」或 .env 配置文本模型' })
  }

  const content: ChatContentPart[] = [{ type: 'text', text: buildRepairPrompt(input) }]
  for (const source of (input.referenceImages ?? []).slice(0, 3)) {
    content.push({ type: 'image_url', image_url: { url: source, detail: 'low' } })
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content },
  ]

  // 动态加载：openai 客户端只在实际请求时需要，纯逻辑测试不拉整条网络栈。
  const { chatJson } = await import('../openai/json.ts')
  const result = await chatJson(
    options.endpoint,
    { model: options.model, messages, temperature: 0.3, extra: { thinking: { type: 'disabled' } } },
    {
      baseMaxTokens: 2000,
      maxMaxTokens: 4000,
      signal: options.signal,
      // 带图时首个 token 可能要等视觉预填充。
      connectTimeoutMs: 60_000,
      idleTimeoutMs: 180_000,
      logLabel: '角色卡校准修复',
      parse: parseRepairResult,
    },
  )

  return result.data
}
