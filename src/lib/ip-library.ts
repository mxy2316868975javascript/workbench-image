/**
 * 原创 IP 库：只接收 AI 生成的角色设定表，作为组图里的固定画面主角。
 * 纯函数负责校验、设定表 Prompt 和 JSON 导入导出，便于单测。
 */
import { deserializeBlob, serializeBlob, type SerializedBlob } from './backup'
import { uid } from './image-utils'
import {
  buildTemplateSheetPrompt,
  getIpTemplate,
  isIpTemplateId,
  templateToIpFields,
  type IpTemplateId,
} from './ip-template'
import type { ReverseIpCharacter, ReverseIpStatus } from './types'

export const MAX_IP_CHARACTERS = 30
export const IP_LIBRARY_FORMAT = 'image-workbench-ip-library'
export const IP_LIBRARY_VERSION = 1

export interface IpLibraryBackup {
  format: typeof IP_LIBRARY_FORMAT
  version: typeof IP_LIBRARY_VERSION
  exportedAt: number
  characters: Array<Omit<ReverseIpCharacter, 'sheetBlob' | 'sheetTaskId' | 'error'> & { sheet?: SerializedBlob }>
}

export interface IpFormValues {
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  styleNote: string
}

export const EMPTY_IP_FORM: IpFormValues = {
  name: '',
  brief: '',
  appearance: '',
  outfit: '',
  colors: '',
  personality: '',
  styleNote: '',
}

function pick(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeStatus(raw: unknown, hasSheet: boolean): ReverseIpStatus {
  if (hasSheet) return 'ready'
  if (raw === 'failed') return 'failed'
  return 'draft'
}

export function sanitizeIpCharacter(raw: unknown): ReverseIpCharacter | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const name = pick(obj.name)
  const sheetBlob = obj.sheetBlob instanceof Blob ? obj.sheetBlob : undefined
  if (!name && !sheetBlob) return undefined
  const now = Date.now()
  return {
    id: pick(obj.id) || uid('ip_'),
    name: name || '未命名 IP',
    brief: pick(obj.brief),
    appearance: pick(obj.appearance),
    outfit: pick(obj.outfit),
    colors: pick(obj.colors),
    personality: pick(obj.personality),
    styleNote: pick(obj.styleNote) || undefined,
    templateId: isIpTemplateId(obj.templateId) ? obj.templateId : undefined,
    sheetBlob,
    sheetMime: pick(obj.sheetMime) || sheetBlob?.type || undefined,
    sheetTaskId: pick(obj.sheetTaskId) || undefined,
    status: normalizeStatus(obj.status, !!sheetBlob),
    error: pick(obj.error) || undefined,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : now,
  }
}

/** 恢复 IP 库：丢弃损坏项、去重、限制数量 */
export function sanitizeIpLibrary(raw: unknown): ReverseIpCharacter[] {
  if (!Array.isArray(raw)) return []
  const out: ReverseIpCharacter[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    if (out.length >= MAX_IP_CHARACTERS) break
    const character = sanitizeIpCharacter(entry)
    if (!character || seen.has(character.id)) continue
    seen.add(character.id)
    out.push(character)
  }
  return out
}

/** 从内置模板创建一条 IP 库条目：身份与画风由模板锁固定，无需上传照片。 */
export function createIpFromTemplate(templateId: IpTemplateId, now = Date.now()): ReverseIpCharacter {
  const template = getIpTemplate(templateId)
  const fields = templateToIpFields(template)
  return {
    id: uid('ip_'),
    name: fields.name,
    brief: fields.brief,
    appearance: fields.appearance,
    outfit: fields.outfit,
    colors: fields.colors,
    personality: fields.personality,
    styleNote: fields.styleNote,
    templateId,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  }
}

/** 把 IP 设定拼成一段可读描述，供画面方案和生图 Prompt 使用 */
export function describeIp(ip: ReverseIpCharacter): string {
  const template = isIpTemplateId(ip.templateId) ? getIpTemplate(ip.templateId) : undefined
  return [
    template && `Template: ${template.name} v${template.version}. ${template.invariants.join('; ')}`,
    ip.brief && `Identity: ${ip.brief}`,
    ip.appearance && `Appearance: ${ip.appearance}`,
    ip.outfit && `Outfit: ${ip.outfit}`,
    ip.colors && `Colors: ${ip.colors}`,
    ip.personality && `Personality: ${ip.personality}`,
  ]
    .filter(Boolean)
    .join('. ')
}

function templateIdOf(ip: { templateId?: unknown }): IpTemplateId | undefined {
  return isIpTemplateId(ip.templateId) ? ip.templateId : undefined
}

/** AI 生成角色设定表的 Prompt；只描述角色身份，不把原笔记内容带进来 */
export function buildIpSheetPrompt(
  ip: Pick<ReverseIpCharacter, 'name' | 'brief' | 'appearance' | 'outfit' | 'colors' | 'personality' | 'styleNote' | 'templateId'>,
): string {
  const templateId = templateIdOf(ip)
  if (templateId) return buildTemplateSheetPrompt(getIpTemplate(templateId))
  const name = ip.name.trim() || 'Original Character'
  return [
    `Create a professional character reference sheet (model sheet) for an original character named "${name}".`,
    ip.brief.trim() ? `Identity and role: ${ip.brief.trim()}.` : '',
    ip.appearance.trim() ? `Appearance: ${ip.appearance.trim()}.` : '',
    ip.outfit.trim() ? `Outfit: ${ip.outfit.trim()}.` : '',
    ip.colors.trim() ? `Color palette: ${ip.colors.trim()}.` : '',
    ip.personality.trim() ? `Personality expressed through pose and expression: ${ip.personality.trim()}.` : '',
    'Layout: one sheet with exactly 6 views arranged in a 2x3 grid. Top row: 3 head-and-shoulders portraits with different expressions (neutral, smiling, surprised). Bottom row: 3 full-body views (front, side, back).',
    'All 6 views must depict the SAME character with identical face, hairstyle, outfit, proportions and colors.',
    'Clean neutral light-gray background, no text, no labels, no watermark, no color palette chips, no scene, no other characters.',
    ip.styleNote?.trim() ? `Visual style: ${ip.styleNote.trim()}.` : 'Clean, consistent character design suitable for later editorial illustration.',
    'If the visual style mentions panels, grids, comic layouts, typography or text, ignore those instructions; use only its linework, color, lighting and material language.',
    'Output the character sheet image only.',
  ]
    .filter(Boolean)
    .join('\n')
}

/** 导出 IP 库为 JSON（设定表转 base64），方便换浏览器或备份 */
export async function exportIpLibraryJson(characters: ReverseIpCharacter[]): Promise<string> {
  const payload: IpLibraryBackup = {
    format: IP_LIBRARY_FORMAT,
    version: IP_LIBRARY_VERSION,
    exportedAt: Date.now(),
    characters: await Promise.all(
      characters.map(async ({ sheetBlob, sheetTaskId: _task, error: _error, ...rest }) => ({
        ...rest,
        sheet: sheetBlob ? await serializeBlob(sheetBlob) : undefined,
      })),
    ),
  }
  return JSON.stringify(payload, null, 2)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 导入 IP 库 JSON；兼容直接传角色数组 */
export async function importIpLibraryJson(text: string): Promise<ReverseIpCharacter[]> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('IP 库文件不是合法 JSON')
  }
  const rawList = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.characters)
      ? parsed.characters
      : null
  if (!rawList) throw new Error('IP 库文件缺少 characters 数组')

  const out: ReverseIpCharacter[] = []
  const seen = new Set<string>()
  for (const entry of rawList) {
    if (!isRecord(entry)) continue
    let sheetBlob: Blob | undefined
    if (isRecord(entry.sheet) && typeof entry.sheet.dataUrl === 'string') {
      try {
        sheetBlob = deserializeBlob({
          mime: typeof entry.sheet.mime === 'string' ? entry.sheet.mime : 'image/png',
          dataUrl: entry.sheet.dataUrl,
        })
      } catch {
        sheetBlob = undefined
      }
    }
    const character = sanitizeIpCharacter({
      ...entry,
      sheetBlob,
      status: sheetBlob ? 'ready' : 'draft',
    })
    if (!character || seen.has(character.id)) continue
    seen.add(character.id)
    out.push(character)
    if (out.length >= MAX_IP_CHARACTERS) break
  }
  if (out.length === 0) throw new Error('IP 库文件里没有可导入的角色')
  return out
}
