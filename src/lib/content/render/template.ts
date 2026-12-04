/**
 * 模板 → 文字块：模板负责坐标和样式，页面只保存用户改过的文案。
 * 纯数据函数，预览、导出和 QA 共用同一份 textBlocks。
 */

import type { ContentPage, ContentPost, Template, TemplatePanelSlot, TextBlock, TextRole, TextZone } from '../types.ts'

export interface TextBlockSeed {
  /** 页面级标题区（不属于任何格）的初始文案 */
  pageTitle?: string
  /** 按 panel.index 取每格的标题/正文等初始文案 */
  panels?: Array<Partial<Record<TextRole, string>>>
}

function zonePanel(template: Template, zone: TextZone): TemplatePanelSlot | null {
  const byId = template.panels.find((panel) => zone.id === panel.id || zone.id.startsWith(`${panel.id}-`))
  if (byId) return byId
  // 模板 id 变化时按几何位置兜底，避免旧文字块挂不到格子上。
  const centerX = zone.x + zone.width / 2
  const centerY = zone.y + zone.height / 2
  return (
    template.panels.find(
      (panel) =>
        centerX >= panel.x &&
        centerX <= panel.x + panel.width &&
        centerY >= panel.y &&
        centerY <= panel.y + panel.height,
    ) ?? null
  )
}

function seedContent(zone: TextZone, panel: TemplatePanelSlot | null, seed: TextBlockSeed): string {
  if (!panel) return zone.role === 'title' ? (seed.pageTitle ?? '') : ''
  return seed.panels?.[panel.index]?.[zone.role] ?? ''
}

/** 模板槽位对应到页面里的 PanelSpec.id；页面缺格时退回模板 id。 */
function pagePanelId(page: ContentPage, panel: TemplatePanelSlot | null): string | null {
  if (!panel) return null
  return page.panels.find((item) => item.index === panel.index)?.id ?? panel.id
}

function fontTokenFor(zone: TextZone, template: Template): string {
  return zone.role === 'title' || zone.role === 'emphasis' ? template.tokens.titleFont : template.tokens.bodyFont
}

function colorTokenFor(zone: TextZone, template: Template): string {
  if (zone.role === 'emphasis') return template.tokens.accentColor
  if (zone.role === 'title') return template.tokens.titleColor
  return template.tokens.bodyColor
}

/**
 * 按模板 textZone 生成文字块。
 * 已有 textBlock 的文案按 id（其次 panelId+role）保留，坐标和样式始终跟随模板；
 * 模板里没有的自定义文字块原样追加，避免用户手加的内容被清掉。
 */
export function buildTextBlocks(template: Template, page: ContentPage, seed: TextBlockSeed = {}): TextBlock[] {
  const existingById = new Map(page.textBlocks.map((block) => [block.id, block]))
  const existingByRole = new Map<string, TextBlock>()
  for (const block of page.textBlocks) {
    const key = `${block.panelId ?? 'page'}:${block.role}`
    if (!existingByRole.has(key)) existingByRole.set(key, block)
  }

  const usedIds = new Set<string>()
  const blocks: TextBlock[] = template.textZones.map((zone) => {
    const panel = zonePanel(template, zone)
    const panelId = pagePanelId(page, panel)
    const canonicalId = `${page.id}-${zone.id}`
    // 兼容 domain/factory 的 `${pageId}-text-${zoneId}` id：按 panelId+role 命中后沿用原 id。
    const existing = existingById.get(canonicalId) ?? existingByRole.get(`${panelId ?? 'page'}:${zone.role}`) ?? null
    const id = existing?.id ?? canonicalId
    usedIds.add(id)
    const seeded = seedContent(zone, panel, seed)
    const content = existing?.content.trim() ? existing.content : seeded || existing?.content || ''

    return {
      id,
      role: zone.role,
      panelId,
      content,
      x: zone.x,
      y: zone.y,
      width: zone.width,
      height: zone.height,
      align: zone.align,
      fontToken: fontTokenFor(zone, template),
      colorToken: colorTokenFor(zone, template),
      fontSize: zone.fontSize,
      lineHeight: zone.lineHeight,
      maxLines: zone.maxLines,
    }
  })

  for (const block of page.textBlocks) {
    if (!usedIds.has(block.id)) blocks.push(block)
  }
  return blocks
}

/**
 * 页面已经有非空文案时以页面为准；全新页面（文字块存在但全为空）用种子文案补一遍，
 * 避免首次预览只有空白。合成时沿用页面已有文字块的 id，方便后续编辑回写。
 */
export function resolvePageTextBlocks(page: ContentPage, template: Template, seed?: TextBlockSeed): TextBlock[] {
  const hasContent = page.textBlocks.some((block) => block.content.trim())
  if (page.textBlocks.length > 0 && hasContent) return page.textBlocks
  return buildTextBlocks(template, page, seed)
}

/** 从剧本和页面规划取默认文案，保证首次预览不是空白页。 */
export function seedFromPost(post: ContentPost, page: ContentPage): TextBlockSeed {
  const plan = post.pagePlan.find((item) => item.pageId === page.id) ?? post.pagePlan[page.order] ?? null
  const tasks = plan?.panelTasks ?? ['', '']
  return {
    pageTitle: plan?.title || post.title,
    panels: [
      {
        title: post.script.hook || tasks[0] || '',
        body: post.script.body,
      },
      {
        title: post.script.turn || tasks[1] || '',
        body: post.script.ending || post.script.cta,
      },
    ],
  }
}

/** 文字块字体：fontToken 可以是字体名，也可以是 title/body 语义 token。 */
function isTitleRole(role: TextBlock['role']): boolean {
  return role === 'title' || role === 'emphasis'
}

/** 文字块字体：fontToken 可以是具体字体名，也可以是 titleFont/bodyFont 语义 token。 */
export function blockFontFamily(block: TextBlock, template: Template): string {
  const token = block.fontToken.trim()
  if (!token) return isTitleRole(block.role) ? template.tokens.titleFont : template.tokens.bodyFont
  if (token === 'title' || token === 'titleFont' || token === 'heading') return template.tokens.titleFont
  if (token === 'body' || token === 'bodyFont' || token === 'caption') return template.tokens.bodyFont
  return token
}

/** 文字块颜色：支持 #RRGGBB 和 accentColor/titleColor/bodyColor 语义 token。 */
export function blockColor(block: TextBlock, template: Template): string {
  const token = block.colorToken.trim()
  if (token === 'accent' || token === 'accentColor') return template.tokens.accentColor
  if (token === 'title' || token === 'titleColor') return template.tokens.titleColor
  if (token === 'body' || token === 'bodyColor') return template.tokens.bodyColor
  if (token === 'paper' || token === 'paperColor') return template.tokens.paperColor
  if (token.startsWith('#')) return token
  return isTitleRole(block.role) ? template.tokens.titleColor : template.tokens.bodyColor
}
