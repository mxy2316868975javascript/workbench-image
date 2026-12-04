/** 模板仓储：模板是全局复用资产，最小 CRUD，读取时收窄版式字段。 */
import {
  CONTENT_PAGE_HEIGHT,
  CONTENT_PAGE_WIDTH,
  DEFAULT_TWO_PANEL_TEMPLATE,
  DEFAULT_USER_ID,
  DEFAULT_WORKSPACE_ID,
  MAX_PANELS_PER_PAGE,
} from '../content/constants.ts'
import type {
  AssetLicense,
  PageRole,
  Template,
  TemplatePanelSlot,
  TemplateTokens,
  TextRole,
  TextZone,
} from '../content/types'
import { getDB } from './core.ts'

const PAGE_ROLES: readonly PageRole[] = ['cover', 'inner', 'ending']
const TEXT_ROLES: readonly TextRole[] = ['title', 'body', 'emphasis', 'caption', 'tag']
const ALIGNS = ['left', 'center', 'right'] as const
const TEMPLATE_STATUSES = ['draft', 'approved', 'archived'] as const
const LICENSES: readonly AssetLicense[] = ['owned', 'licensed', 'generated', 'unknown']

function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

function text(raw: unknown, fallback = ''): string {
  return typeof raw === 'string' ? raw : fallback
}

function trimmed(raw: unknown, max = 120): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : ''
}

function oneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

function finiteNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
}

function positiveNumber(raw: unknown, fallback: number): number {
  const value = finiteNumber(raw, fallback)
  return value > 0 ? value : fallback
}

function sanitizeZone(raw: unknown, index: number): TextZone | null {
  const record = asRecord(raw)
  if (!record) return null
  return {
    id: trimmed(record.id) || `zone-${index + 1}`,
    role: oneOf(record.role, TEXT_ROLES, 'body'),
    x: Math.max(0, finiteNumber(record.x, 0)),
    y: Math.max(0, finiteNumber(record.y, 0)),
    width: Math.max(0, finiteNumber(record.width, 0)),
    height: Math.max(0, finiteNumber(record.height, 0)),
    align: oneOf(record.align, ALIGNS, 'left'),
    fontSize: Math.max(1, Math.trunc(positiveNumber(record.fontSize, 32))),
    lineHeight: Math.max(0.5, positiveNumber(record.lineHeight, 1.2)),
    maxLines: Math.max(1, Math.trunc(positiveNumber(record.maxLines, 2))),
  }
}

function sanitizePanelSlot(raw: unknown, index: number): TemplatePanelSlot | null {
  const record = asRecord(raw)
  if (!record) return null
  const titleZone = sanitizeZone(record.titleZone, index)
  if (!titleZone) return null
  return {
    id: trimmed(record.id) || `panel-${index + 1}`,
    index: Math.max(0, Math.trunc(finiteNumber(record.index, index))),
    x: Math.max(0, finiteNumber(record.x, 0)),
    y: Math.max(0, finiteNumber(record.y, 0)),
    width: Math.max(0, finiteNumber(record.width, 0)),
    height: Math.max(0, finiteNumber(record.height, 0)),
    titleZone,
  }
}

function sanitizeTokens(raw: unknown): TemplateTokens {
  const record = asRecord(raw)
  const fallback = DEFAULT_TWO_PANEL_TEMPLATE.tokens
  return {
    titleFont: text(record?.titleFont, fallback.titleFont),
    bodyFont: text(record?.bodyFont, fallback.bodyFont),
    titleColor: text(record?.titleColor, fallback.titleColor),
    bodyColor: text(record?.bodyColor, fallback.bodyColor),
    accentColor: text(record?.accentColor, fallback.accentColor),
    paperColor: text(record?.paperColor, fallback.paperColor),
    panelBorderColor: text(record?.panelBorderColor, fallback.panelBorderColor),
  }
}

export function sanitizeContentTemplate(raw: unknown): Template | null {
  const record = asRecord(raw)
  if (!record) return null
  const id = trimmed(record.id)
  const name = trimmed(record.name, 80)
  if (!id || !name) return null

  const canvas = asRecord(record.canvas)
  const panels: TemplatePanelSlot[] = []
  if (Array.isArray(record.panels)) {
    for (const [index, item] of record.panels.slice(0, MAX_PANELS_PER_PAGE).entries()) {
      const panel = sanitizePanelSlot(item, index)
      if (panel) panels.push(panel)
    }
  }
  const textZones: TextZone[] = []
  if (Array.isArray(record.textZones)) {
    for (const [index, item] of record.textZones.slice(0, 40).entries()) {
      const zone = sanitizeZone(item, index)
      if (zone) textZones.push(zone)
    }
  }

  const now = Date.now()
  const createdAt = Math.max(0, finiteNumber(record.createdAt, now))
  return {
    id,
    workspaceId: trimmed(record.workspaceId) || DEFAULT_WORKSPACE_ID,
    createdBy: trimmed(record.createdBy) || DEFAULT_USER_ID,
    updatedBy: trimmed(record.updatedBy) || DEFAULT_USER_ID,
    visibility: oneOf(record.visibility, ['private', 'workspace', 'public'] as const, 'private'),
    name,
    pageRole: oneOf(record.pageRole, PAGE_ROLES, 'cover'),
    canvas: {
      width: Math.max(1, Math.trunc(positiveNumber(canvas?.width, CONTENT_PAGE_WIDTH))),
      height: Math.max(1, Math.trunc(positiveNumber(canvas?.height, CONTENT_PAGE_HEIGHT))),
    },
    panels,
    textZones,
    tokens: sanitizeTokens(record.tokens),
    version: Math.max(1, Math.trunc(finiteNumber(record.version, 1))),
    status: oneOf(record.status, TEMPLATE_STATUSES, 'draft'),
    license: oneOf(record.license, LICENSES, 'unknown'),
    createdAt,
    updatedAt: Math.max(createdAt, finiteNumber(record.updatedAt, createdAt)),
  }
}

export async function saveContentTemplate(template: Template): Promise<Template> {
  const clean = sanitizeContentTemplate(template)
  if (!clean) throw new Error('模板不合法，未保存')
  const db = await getDB()
  const tx = db.transaction('contentTemplates', 'readwrite')
  const store = tx.objectStore('contentTemplates')
  const existing = await store.get(clean.id)
  const next: Template = {
    ...clean,
    createdAt: existing ? Math.max(0, finiteNumber(existing.createdAt, clean.createdAt)) : clean.createdAt,
    updatedAt: Date.now(),
  }
  await store.put(next)
  await tx.done
  return next
}

export async function getContentTemplate(id: string): Promise<Template | null> {
  return sanitizeContentTemplate(await (await getDB()).get('contentTemplates', id))
}

export async function listContentTemplates(): Promise<Template[]> {
  const rows = await (await getDB()).getAllFromIndex('contentTemplates', 'by-updated')
  return rows
    .map(sanitizeContentTemplate)
    .filter((template): template is Template => template !== null)
    .reverse()
}

export async function deleteContentTemplate(id: string): Promise<void> {
  await (await getDB()).delete('contentTemplates', id)
}
