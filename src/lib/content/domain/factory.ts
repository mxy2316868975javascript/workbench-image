/**
 * 图文内容的纯工厂：创建可持久化的初始结构。
 * 不读写 IndexedDB，不依赖 React；默认单页两格，初始状态为 draft。
 */

import {
  DEFAULT_PANEL_SIZE,
  DEFAULT_TEMPLATE_ID,
  DEFAULT_TWO_PANEL_TEMPLATE,
  DEFAULT_USER_ID,
  DEFAULT_WORKSPACE_ID,
  M1_PANELS_PER_PAGE,
} from '../constants.ts'
import type {
  ContentPage,
  ContentPagePlan,
  ContentPost,
  ContentScript,
  PageRole,
  PanelRole,
  PanelSpec,
  Template,
  TextBlock,
  Visibility,
} from '../types.ts'

const DEFAULT_POST_TITLE = '未命名图文'
const DEFAULT_PAGE_ID = 'page-1'

export interface CreateContentPostInput {
  title?: string
  ipCharacterId?: string | null
  workspaceId?: string
  createdBy?: string
  updatedBy?: string
  visibility?: Visibility
  template?: Template
  id?: string
  pageId?: string
  now?: number
}

export interface CreateContentPageInput {
  role?: PageRole
  order?: number
  template?: Template
  templateId?: string
  id?: string
}

export interface CreatePanelSpecInput {
  id?: string
  index?: 0 | 1
  role?: PanelRole
  scene?: string
  action?: string
  expression?: string
  background?: string
  composition?: string
  textZone?: string
  size?: string
  negativePrompt?: string
  characterIds?: string[]
  props?: string[]
}

export interface CreatePagePlanInput {
  pageId?: string
  title?: string
  goal?: string
  panelTasks?: [string, string]
}

function randomId(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function createId(prefix: string): string {
  return `${prefix}-${randomId()}`
}

function trimmed(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function defaultPanelRole(index: 0 | 1): PanelRole {
  return index === 0 ? 'hook' : 'turn'
}

/** 空剧本；字段齐全，便于表单直接绑定。 */
export function createEmptyScript(): ContentScript {
  return {
    topic: '',
    hook: '',
    body: '',
    turn: '',
    ending: '',
    cta: '',
  }
}

export function createPanelSpec(input: CreatePanelSpecInput = {}): PanelSpec {
  const index: 0 | 1 = input.index === 1 ? 1 : 0
  return {
    id: trimmed(input.id) || createId('panel'),
    index,
    role: input.role ?? defaultPanelRole(index),
    scene: input.scene ?? '',
    characterIds: input.characterIds ? [...input.characterIds] : [],
    action: input.action ?? '',
    expression: input.expression ?? '',
    props: input.props ? [...input.props] : [],
    background: input.background ?? '',
    composition: input.composition ?? '',
    textZone: input.textZone ?? '',
    negativePrompt: input.negativePrompt ?? '',
    size: trimmed(input.size) || DEFAULT_PANEL_SIZE,
    promptOverride: '',
    seed: null,
    status: 'empty',
    selectedImageId: null,
    candidateImageIds: [],
    error: null,
  }
}

export function createPagePlan(input: CreatePagePlanInput = {}): ContentPagePlan {
  return {
    pageId: trimmed(input.pageId) || DEFAULT_PAGE_ID,
    title: input.title ?? '',
    goal: input.goal ?? '',
    panelTasks: [input.panelTasks?.[0] ?? '', input.panelTasks?.[1] ?? ''],
  }
}

/**
 * 按模板文字区创建文字块。
 * panels 传入页面面板时，文字块会通过模板槽位顺序绑定到页面面板 id；
 * idPrefix 建议传页面 id，避免多页之间文字块 id 冲突。
 */
export function createTextBlocks(
  template: Template = DEFAULT_TWO_PANEL_TEMPLATE,
  panels: readonly PanelSpec[] = [],
  idPrefix = '',
): TextBlock[] {
  const pagePanelIdByTemplateId = new Map<string, string>()
  template.panels.forEach((slot, index) => {
    const panel = panels[index]
    if (panel) pagePanelIdByTemplateId.set(slot.id, panel.id)
  })

  return template.textZones.map((zone) => {
    const slot = template.panels.find(
      (candidate) => zone.id === candidate.titleZone.id || zone.id.startsWith(`${candidate.id}-`),
    )
    const panelId = slot ? (pagePanelIdByTemplateId.get(slot.id) ?? null) : null
    const isTitle = zone.role === 'title' || zone.role === 'emphasis'
    return {
      id: idPrefix ? `${idPrefix}-text-${zone.id}` : `text-${zone.id}`,
      role: zone.role,
      panelId,
      content: '',
      x: zone.x,
      y: zone.y,
      width: zone.width,
      height: zone.height,
      align: zone.align,
      fontToken: isTitle ? 'titleFont' : 'bodyFont',
      colorToken: isTitle ? 'titleColor' : 'bodyColor',
      fontSize: zone.fontSize,
      lineHeight: zone.lineHeight,
      maxLines: zone.maxLines,
    }
  })
}

export function createContentPage(input: CreateContentPageInput = {}): ContentPage {
  const template = input.template ?? DEFAULT_TWO_PANEL_TEMPLATE
  const id = trimmed(input.id) || createId('page')
  const slots = template.panels.slice(0, M1_PANELS_PER_PAGE)
  const panels = slots.map((slot, index) => {
    const panelIndex: 0 | 1 = index === 0 ? 0 : 1
    return createPanelSpec({
      id: `${id}-panel-${index + 1}`,
      index: panelIndex,
      role: defaultPanelRole(panelIndex),
      size: DEFAULT_PANEL_SIZE,
      textZone: slot.titleZone.id,
    })
  })

  return {
    id,
    role: input.role ?? template.pageRole,
    order: input.order ?? 0,
    templateId: trimmed(input.templateId) || template.id || DEFAULT_TEMPLATE_ID,
    panels,
    textBlocks: createTextBlocks(template, panels, id),
    imageIds: [],
    composedImageId: null,
    qaStatus: 'pending',
  }
}

/** 新建图文：默认 1 页 2 格，使用默认两格模板；商业化字段走本地默认值。 */
export function createContentPost(input: CreateContentPostInput = {}): ContentPost {
  const now = typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now()
  const title = trimmed(input.title) || DEFAULT_POST_TITLE
  const template = input.template ?? DEFAULT_TWO_PANEL_TEMPLATE
  const page = createContentPage({ template, role: 'cover', order: 0, id: input.pageId })

  return {
    id: trimmed(input.id) || createId('post'),
    workspaceId: trimmed(input.workspaceId) || DEFAULT_WORKSPACE_ID,
    createdBy: trimmed(input.createdBy) || DEFAULT_USER_ID,
    updatedBy: trimmed(input.updatedBy) || trimmed(input.createdBy) || DEFAULT_USER_ID,
    visibility: input.visibility ?? 'private',
    title,
    ipCharacterId: input.ipCharacterId ?? null,
    status: 'draft',
    script: createEmptyScript(),
    pagePlan: [createPagePlan({ pageId: page.id, title })],
    pages: [page],
    caption: '',
    tags: [],
    coverPageId: page.id,
    version: 1,
    createdAt: now,
    updatedAt: now,
  }
}
