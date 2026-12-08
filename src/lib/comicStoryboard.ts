/** 分镜拆批与合并：长分镜按页拆成小批，避免推理模型把预算全花在思考上。 */

import type { PagePlanItem, StoryboardPage, StoryboardPanel } from './comic.ts'

const DEFAULT_CHUNK_PAGES = 3

export function emptyStoryboardPanel(): StoryboardPanel {
  return { headline: '', action: '', expression: '', scene: '', shot: '', composition: '', props: '' }
}

/** 按页数切批；size 非法时按 1 页处理。 */
export function chunkPagePlan(pagePlan: PagePlanItem[], size = DEFAULT_CHUNK_PAGES): PagePlanItem[][] {
  if (pagePlan.length === 0) return []
  const pageSize = Math.max(1, Math.trunc(size))
  const chunks: PagePlanItem[][] = []
  for (let index = 0; index < pagePlan.length; index += pageSize) {
    chunks.push(pagePlan.slice(index, index + pageSize))
  }
  return chunks
}

function normalizePanel(panel: StoryboardPanel | undefined): StoryboardPanel {
  return {
    headline: panel?.headline ?? '',
    action: panel?.action ?? '',
    expression: panel?.expression ?? '',
    scene: panel?.scene ?? '',
    shot: panel?.shot ?? '',
    composition: panel?.composition ?? '',
    props: panel?.props ?? '',
  }
}

/** 按 pageId 合并批次，缺失页/格补空，最终顺序以 pagePlan 为准。 */
export function mergeStoryboardChunks(chunks: StoryboardPage[][], pagePlan: PagePlanItem[]): StoryboardPage[] {
  const byPageId = new Map<string, StoryboardPage>()
  for (const chunk of chunks) {
    for (const page of chunk) byPageId.set(page.pageId, page)
  }

  return pagePlan.map((plan) => {
    const found = byPageId.get(plan.id)
    return {
      pageId: plan.id,
      panels: [normalizePanel(found?.panels[0]), normalizePanel(found?.panels[1])],
    }
  })
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** 检查一批原始分镜页是否覆盖了 chunk，并且每格都有标题/动作/表情/场景。 */
export function missingStoryboardPanels(rawPages: unknown, chunk: PagePlanItem[]): string[] {
  const pages = Array.isArray(rawPages) ? rawPages : []
  const byPageId = new Map<string, Record<string, unknown>>()
  for (const item of pages) {
    const record = asRecord(item)
    const pageId = readText(record?.pageId)
    if (pageId) byPageId.set(pageId, record as Record<string, unknown>)
  }

  const missing: string[] = []
  chunk.forEach((page, index) => {
    const record = byPageId.get(page.id) ?? asRecord(pages[index])
    const panels = Array.isArray(record?.panels) ? record.panels : []
    for (let slot = 0; slot < 2; slot += 1) {
      const panel = asRecord(panels[slot])
      const fields = [
        !readText(panel?.headline) ? '标题' : '',
        !readText(panel?.action) ? '动作' : '',
        !readText(panel?.expression) ? '表情' : '',
        !readText(panel?.scene) ? '场景' : '',
      ].filter(Boolean)
      if (fields.length > 0) missing.push(`${page.id}-${slot + 1} 缺少${fields.join('/')}`)
    }
  })
  return missing
}
