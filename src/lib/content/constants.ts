/** 图文内容工作台的共享常量：限制、默认模板、默认工作流 id。 */

import type { Template, TemplatePanelSlot, TextZone } from './types'

export const CONTENT_SCHEMA_VERSION = 1

export const CONTENT_PAGE_WIDTH = 1080
export const CONTENT_PAGE_HEIGHT = 1440

export const DEFAULT_WORKSPACE_ID = 'local'
export const DEFAULT_USER_ID = 'local'

export const MAX_CONTENT_PAGES = 9
export const MAX_PANELS_PER_PAGE = 4
export const MAX_TAGS = 20
export const MAX_TITLE_LENGTH = 60
export const MAX_CAPTION_LENGTH = 1000
export const MAX_REFERENCE_IMAGES = 3
export const MAX_PANEL_CANDIDATES = 4

export const DEFAULT_PANEL_SIZE = '1024x1536'
export const M1_PAGE_COUNT = 1
export const M1_PANELS_PER_PAGE = 2

export const DEFAULT_TEMPLATE_ID = 'default-two-panel-v1'
export const DEFAULT_TEMPLATE_VERSION = 1
export const DEFAULT_WORKFLOW_ID = 'content-single-page-v1'
export const DEFAULT_WORKFLOW_VERSION = 1

export const CONTENT_WORKFLOW_NODE_IDS = [
  'start',
  'script',
  'plan',
  'spec',
  'image',
  'layout',
  'qa',
  'export',
  'end',
] as const

export type ContentWorkflowNodeId = (typeof CONTENT_WORKFLOW_NODE_IDS)[number]

const MARGIN = 28
const GAP = 24
const PANEL_WIDTH = CONTENT_PAGE_WIDTH - MARGIN * 2
const PANEL_HEIGHT = (CONTENT_PAGE_HEIGHT - MARGIN * 2 - GAP) / 2

function titleZone(panelId: string, x: number, y: number): TextZone {
  return {
    id: `${panelId}-title`,
    role: 'title',
    x: x + 60,
    y: y + 32,
    width: PANEL_WIDTH - 120,
    height: 150,
    align: 'left',
    fontSize: 64,
    lineHeight: 1.14,
    maxLines: 2,
  }
}

function bodyZone(panelId: string, x: number, y: number): TextZone {
  return {
    id: `${panelId}-body`,
    role: 'body',
    x: x + 60,
    y: y + 200,
    width: PANEL_WIDTH - 120,
    height: 170,
    align: 'left',
    fontSize: 38,
    lineHeight: 1.35,
    maxLines: 3,
  }
}

const firstPanelId = 'panel-1'
const secondPanelId = 'panel-2'
const firstY = MARGIN
const secondY = MARGIN + PANEL_HEIGHT + GAP

const firstTitle = titleZone(firstPanelId, MARGIN, firstY)
const secondTitle = titleZone(secondPanelId, MARGIN, secondY)

const DEFAULT_PANELS: TemplatePanelSlot[] = [
  {
    id: firstPanelId,
    index: 0,
    x: MARGIN,
    y: firstY,
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
    titleZone: firstTitle,
  },
  {
    id: secondPanelId,
    index: 1,
    x: MARGIN,
    y: secondY,
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
    titleZone: secondTitle,
  },
]

export const DEFAULT_TWO_PANEL_TEMPLATE: Template = {
  id: DEFAULT_TEMPLATE_ID,
  name: '默认两格',
  pageRole: 'cover',
  canvas: { width: CONTENT_PAGE_WIDTH, height: CONTENT_PAGE_HEIGHT },
  panels: DEFAULT_PANELS,
  textZones: [
    firstTitle,
    bodyZone(firstPanelId, MARGIN, firstY),
    secondTitle,
    bodyZone(secondPanelId, MARGIN, secondY),
  ],
  tokens: {
    titleFont: 'ZCOOL KuaiLe',
    bodyFont: 'PingFang SC',
    titleColor: '#1b1b18',
    bodyColor: '#3a3a34',
    accentColor: '#c2410c',
    paperColor: '#faf6ec',
    panelBorderColor: '#1b1b18',
  },
  version: DEFAULT_TEMPLATE_VERSION,
  status: 'approved',
  license: 'owned',
  workspaceId: DEFAULT_WORKSPACE_ID,
  createdBy: DEFAULT_USER_ID,
  updatedBy: DEFAULT_USER_ID,
  visibility: 'private',
  createdAt: 0,
  updatedAt: 0,
}
