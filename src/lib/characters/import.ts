/**
 * 小红书分析结果的导入契约。
 * 链接由本地 dev/preview 服务读取并交给视觉模型，应用解析结果并入库。
 */
import { AppError } from '../errors.ts'
import { draftFromCard } from './draft.ts'
import {
  type CharacterDraft,
  type CharacterShot,
  type CharacterShotPromptMode,
  type CharacterShotView,
  DEFAULT_SHOT_SIZE,
  MAX_SHOTS,
  SHOT_NEGATIVE_MAX_LENGTH,
  SHOT_PROMPT_MAX_LENGTH,
  STYLE_MAX_LENGTH,
} from './types.ts'
import { sanitizeCard, validateDraft } from './validate.ts'

export type CharacterShotRole = CharacterShot['role']
export type CharacterImportShot = CharacterShot

export interface CharacterImportSource {
  url: string
  title: string
  author: string
}

export interface CharacterImport {
  source: CharacterImportSource
  character: CharacterDraft
  shots: CharacterShot[]
  /** 笔记原图，编辑器可直接作为初始参考图 */
  sourceImages: string[]
}

export { DEFAULT_SHOT_SIZE }
export const MAX_IMPORT_SHOTS = MAX_SHOTS - 3

const SIZE_PATTERN = /^\d{3,4}x\d{3,4}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new AppError({ kind: 'validation', message: `${label} 必须是对象` })
  }
  return value
}

/** 容忍 ```json 围栏和前后解释文字。 */
export function extractImportJson(raw: string): unknown {
  const text = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const candidate = (fenced?.[1] ?? text).trim()

  try {
    return JSON.parse(candidate)
  } catch {
    /* 继续尝试截取首尾括号 */
  }

  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(candidate.slice(start, end + 1))
    } catch {
      /* 落到统一错误 */
    }
  }

  throw new AppError({ kind: 'validation', message: '没有找到合法的 JSON，请粘贴完整的分析结果' })
}

function uniqueShotId(raw: string, used: Set<string>): string {
  const base = raw.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'shot'
  let id = base
  let index = 2
  while (used.has(id)) {
    id = `${base}-${index}`
    index += 1
  }
  used.add(id)
  return id
}

function readPromptMode(value: unknown): CharacterShotPromptMode {
  return value === 'full' ? 'full' : 'legacy'
}

function readView(value: unknown): CharacterShotView | null {
  return value === 'front' || value === 'side' || value === 'back' ? value : null
}

function readSeed(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(2 ** 32 - 1, Math.trunc(value)))
}

function readShot(value: unknown, index: number, used: Set<string>): CharacterShot {
  const record = asRecord(value, `shots[${index}]`)
  const prompt = readString(record.prompt, SHOT_PROMPT_MAX_LENGTH)
  if (!prompt) {
    throw new AppError({ kind: 'validation', message: `第 ${index + 1} 个镜头缺少 prompt` })
  }

  const rawSize = readString(record.size, 16)
  const view = readView(record.view)
  const role = view ? 'reference' : record.role === 'cover' ? 'cover' : 'reference'

  return {
    id: uniqueShotId(readString(record.id, 64) || `shot-${index + 1}`, used),
    purpose: readString(record.purpose, 40) || `镜头 ${index + 1}`,
    prompt,
    promptMode: readPromptMode(record.promptMode),
    negativePrompt:
      typeof record.negativePrompt === 'string'
        ? record.negativePrompt.trim().slice(0, SHOT_NEGATIVE_MAX_LENGTH)
        : null,
    size: SIZE_PATTERN.test(rawSize) ? rawSize : DEFAULT_SHOT_SIZE,
    seed: readSeed(record.seed),
    role,
    referenceIds: [],
    candidateCount: record.candidateCount === 2 || record.candidateCount === 4 ? record.candidateCount : 1,
    view,
  }
}

/**
 * 解析并清洗分析 JSON。
 * 角色字段复用 sanitizeCard，保证和 IndexedDB 读取走同一套规则。
 */
export function parseCharacterImport(raw: string): CharacterImport {
  const json = asRecord(extractImportJson(raw), '分析结果')
  const characterRecord = asRecord(json.character, 'character')
  const style = readString(json.style, STYLE_MAX_LENGTH)

  const card = sanitizeCard({ ...characterRecord, style, id: 'import-draft' })
  if (!card) {
    throw new AppError({ kind: 'validation', message: 'character 缺少名称，或清洗后为空' })
  }

  const character = draftFromCard(card)
  const shotsRaw = json.shots
  if (!Array.isArray(shotsRaw) || shotsRaw.length === 0) {
    throw new AppError({ kind: 'validation', message: 'shots 至少需要 1 个镜头' })
  }
  if (shotsRaw.length > MAX_IMPORT_SHOTS) {
    throw new AppError({ kind: 'validation', message: `shots 最多 ${MAX_IMPORT_SHOTS} 个镜头` })
  }

  const used = new Set<string>()
  const shots = shotsRaw.map((item, index) => readShot(item, index, used))

  let sawCover = false
  for (const shot of shots) {
    if (shot.role !== 'cover') continue
    if (!sawCover) {
      sawCover = true
    } else {
      shot.role = 'reference'
    }
  }
  if (!sawCover) {
    const first = shots[0]
    if (first) first.role = 'cover'
  }

  const referenceCount = shots.filter((shot) => shot.role === 'reference').length
  const errors = validateDraft(character, referenceCount)
  if (errors.length > 0) {
    throw new AppError({ kind: 'validation', message: errors.join('；') })
  }

  const sourceRecord = isRecord(json.source) ? json.source : {}
  const sourceImages = Array.isArray(json.sourceImages)
    ? json.sourceImages
        .filter((item): item is string => typeof item === 'string' && item.startsWith('data:image/'))
        .slice(0, 4)
    : []
  return {
    source: {
      url: readString(sourceRecord.url, 500),
      title: readString(sourceRecord.title, 120),
      author: readString(sourceRecord.author, 60),
    },
    character: { ...character, shots },
    shots,
    sourceImages,
  }
}

/** 把来源追加进备注；已经包含同一个链接时跳过。 */
export function appendSourceNote(notes: string, source: CharacterImportSource): string {
  if (!source.url || notes.includes(source.url)) return notes

  const label = `来源：${[source.title, source.url].filter(Boolean).join(' ')}`
  return notes ? `${notes}\n${label}` : label
}

export const IMPORT_SAMPLE = JSON.stringify(
  {
    source: {
      url: 'https://xhslink.cn/o/example',
      title: '你有没有一瞬间，想放弃这段关系？',
      author: '鹅叔',
    },
    character: {
      name: '鹅叔',
      species: '白鹅拟人，双足站立',
      proportion: '头身比 1:3.5，颈长约占身高 1/3，肩窄',
      face: '宽扁橙红喙，小圆眼半睁，头顶三撮乱呆毛，无眉',
      palette: [
        { name: '羽毛', role: 'primary', hex: '#F5F2EA' },
        { name: '阴影', role: 'secondary', hex: '#D9D2C4' },
        { name: '喙', role: 'accent', hex: '#E8622C' },
        { name: '指甲', role: 'accent', hex: '#8B5FBF' },
      ],
      outfit: '绿色衬衫 #3E8E7E，紫色斜纹领带 #6B4A9E，袖子常卷起',
      markers: '紫色指甲、乱呆毛',
      lineStyle: '断续墨线、边缘毛糙，马克笔平涂带纸纹',
      locks: ['颈长', '喙形', '眼大小', '紫指甲', '绿+紫配色'],
      flexible: '表情、姿势、手里道具',
      acting: '脸保持无奈克制；身体可以僵住或后仰；手要露出并抓住领带或杯子；不要站桩。',
      persona: {
        personality: '嘴硬心软，习惯把关心说成抱怨；遇事先叹气再解决。',
        voice: '短句，反问多，很少用感叹号；口头禅是「随你」。',
        background: '在旧城开了一间只在傍晚营业的小店，见过太多来来往往的人。',
        boundaries: ['不卖萌', '不灌鸡汤', '不主动说教'],
      },
      notes: '表情基线是无奈和克制，笑也只动嘴角。',
      tags: ['拟人', '鹅', '情感漫画'],
    },
    style: '手绘墨水线稿，断续墨边，马克笔平涂，米白纸张颗粒，白底',
    shots: [
      {
        id: 'cover',
        purpose: '封面 / 多视图设定',
        prompt: '同一角色的正面、侧面、背面与三种表情，四宫格均匀排布，全身入画',
        size: '1024x1536',
        role: 'cover',
      },
      {
        id: 'outfit',
        purpose: '服装细节',
        prompt: '上半身特写，展示衬衫领口、紫色斜纹领带和卷起的袖口',
        size: '1024x1536',
        role: 'reference',
      },
      {
        id: 'expression',
        purpose: '表情参考',
        prompt: '同一角色三种半身表情：无奈、克制、嘴角微扬，横向排布',
        size: '1536x1024',
        role: 'reference',
      },
    ],
  },
  null,
  2,
)
