/**
 * 内容页版式结构与文字分格：
 * 模型只负责“每行文字属于哪个分格”，textLineIndexes 由代码按最终保留下来的文字行派生，
 * 不再校验模型自由输出的下标覆盖关系。
 */
import { AppError } from '../errors.ts'
import { stripAuthorLines } from './author-filter.ts'
import type { LinkPageStructure } from './types'

const MAX_TEXT_LINES = 40

/** 旧版内容卡片固定上下双格；末页允许单格。 */
export const CARD_LAYOUT = '上下双格'

/** 新版全局金句卡：整页单格或上下双格，单/双格可在任意页混排。 */
export const QUOTE_SINGLE_LAYOUT = '金句整页'
export const QUOTE_DOUBLE_LAYOUT = '金句上下双格'

/** 新版封面沿用金句卡视觉模板，但使用独立 layout 避免被内容卡片判断误捕。 */
export const QUOTE_COVER_SINGLE_LAYOUT = '封面金句整页'
export const QUOTE_COVER_DOUBLE_LAYOUT = '封面金句双格'

export function isQuoteCardStructure(structure: LinkPageStructure | undefined): boolean {
  return structure?.layout === QUOTE_SINGLE_LAYOUT || structure?.layout === QUOTE_DOUBLE_LAYOUT
}

export function isQuoteCardCoverStructure(structure: LinkPageStructure | undefined): boolean {
  return structure?.layout === QUOTE_COVER_SINGLE_LAYOUT || structure?.layout === QUOTE_COVER_DOUBLE_LAYOUT
}

/** 旧版卡片与新金句卡都算内容卡片，封面版式不在此列。 */
export function isCardStructure(structure: LinkPageStructure | undefined): boolean {
  return structure?.layout === CARD_LAYOUT || isQuoteCardStructure(structure)
}

/** 金句卡版式需要的面板数量；封面和旧卡返回 null 表示不走金句卡绘制分支。 */
export function quoteCardPanelCount(structure: LinkPageStructure | undefined): 1 | 2 | null {
  if (!structure) return null
  if (structure.layout === QUOTE_SINGLE_LAYOUT || structure.layout === QUOTE_COVER_SINGLE_LAYOUT) return 1
  if (structure.layout === QUOTE_DOUBLE_LAYOUT || structure.layout === QUOTE_COVER_DOUBLE_LAYOUT) return 2
  return null
}

export function quoteCardLayoutLabel(structure: LinkPageStructure | undefined): string {
  if (!structure) return ''
  if (structure.layout === QUOTE_SINGLE_LAYOUT) return '整页单格'
  if (structure.layout === QUOTE_DOUBLE_LAYOUT) return '上下双格'
  if (structure.layout === CARD_LAYOUT) return '上下双格'
  return ''
}

/** 校验内容卡片结构：旧版兼容，新版支持任意位置的整页单格与上下双格。 */
export function validateCardStructure(structure: LinkPageStructure, textLineCount: number): LinkPageStructure {
  const layout = structure.layout
  if (layout !== CARD_LAYOUT && layout !== QUOTE_SINGLE_LAYOUT && layout !== QUOTE_DOUBLE_LAYOUT) {
    throw new AppError({
      kind: 'validation',
      message: `卡片版式必须是「${CARD_LAYOUT}」「${QUOTE_SINGLE_LAYOUT}」或「${QUOTE_DOUBLE_LAYOUT}」`,
    })
  }
  if (structure.panelCount !== structure.panels.length) {
    throw new AppError({ kind: 'validation', message: '卡片结构分格数与 panels 数量不一致' })
  }
  const expected =
    layout === QUOTE_SINGLE_LAYOUT
      ? ['整页']
      : layout === QUOTE_DOUBLE_LAYOUT
        ? ['上格', '下格']
        : structure.panels.length === 2
          ? ['上格', '下格']
          : structure.panels.length === 1
            ? ['上格']
            : []
  if (expected.length === 0 || structure.panels.length !== expected.length) {
    const message =
      layout === QUOTE_SINGLE_LAYOUT
        ? '整页单格卡片必须且只能有 1 格'
        : layout === QUOTE_DOUBLE_LAYOUT
          ? '上下双格卡片必须且只能有 2 格'
          : '旧版内容卡片必须是上下两格，仅允许单格末页'
    throw new AppError({ kind: 'validation', message })
  }
  structure.panels.forEach((panel, index) => {
    if (panel.position !== expected[index]) {
      throw new AppError({ kind: 'validation', message: `第 ${index + 1} 格位置必须是「${expected[index]}」` })
    }
    if (!panel.content.trim()) throw new AppError({ kind: 'validation', message: `第 ${index + 1} 格缺少画面描述` })
    if (panel.textLineIndexes.length === 0) {
      throw new AppError({ kind: 'validation', message: `第 ${index + 1} 格没有分配文字行` })
    }
  })
  const assigned = structure.panels.flatMap((panel) => panel.textLineIndexes)
  if (assigned.length !== textLineCount) {
    throw new AppError({ kind: 'validation', message: '卡片文字行没有全部分配到分格' })
  }
  const seen = new Set<number>()
  for (const index of assigned) {
    if (!Number.isInteger(index) || index < 0 || index >= textLineCount || seen.has(index)) {
      throw new AppError({ kind: 'validation', message: '卡片文字行分格索引非法或重复' })
    }
    seen.add(index)
  }
  return structure
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

interface SkeletonPanel {
  position: string
  content: string
  rawIndexes: unknown[]
}

interface StructureSkeleton {
  layout: string
  panelCount: number
  panels: SkeletonPanel[]
  textPlacement: string
}

export interface ParsedPageContent {
  textLines: string[]
  structure: LinkPageStructure
  /** 模型给了旧格式、非法分格号或漏分配，代码做了确定性修复 */
  repaired: boolean
}

function parseSkeleton(value: unknown): StructureSkeleton {
  if (!isRecord(value)) {
    throw new AppError({ kind: 'validation', message: '模型没有返回画面结构' })
  }
  const layout = readText(value.layout, 80)
  const textPlacement = readText(value.textPlacement, 200)
  const rawPanels = Array.isArray(value.panels) ? value.panels : []
  const panels: SkeletonPanel[] = []
  for (const item of rawPanels.slice(0, 10)) {
    if (!isRecord(item)) continue
    const position = readText(item.position, 40)
    const content = readText(item.content, 300)
    if (!position || !content) continue
    const rawIndexes = Array.isArray(item.textLineIndexes) ? item.textLineIndexes : []
    panels.push({ position, content, rawIndexes })
  }
  if (!layout || !textPlacement || panels.length === 0) {
    throw new AppError({ kind: 'validation', message: '画面结构不完整：缺少版式、文字位置或分格' })
  }
  const declared = Number(value.panelCount)
  const panelCount = Number.isFinite(declared) && declared > 0 ? Math.trunc(declared) : panels.length
  if (panelCount !== panels.length) {
    throw new AppError({
      kind: 'validation',
      message: `画面结构分格数不一致：声明 ${panelCount} 格，实际 ${panels.length} 格`,
    })
  }
  return { layout, panelCount, panels, textPlacement }
}

function lineKept(line: string, author: string, terms: string[]): boolean {
  return stripAuthorLines([line], author, terms).length > 0
}

function finalize(
  skeleton: StructureSkeleton,
  textLines: string[],
  assignments: number[][],
  repaired: boolean,
): ParsedPageContent {
  return {
    textLines,
    structure: {
      layout: skeleton.layout,
      panelCount: skeleton.panelCount,
      panels: skeleton.panels.map((panel, index) => ({
        position: panel.position,
        content: panel.content,
        textLineIndexes: (assignments[index] ?? []).slice().sort((left, right) => left - right),
      })),
      textPlacement: skeleton.textPlacement,
    },
    repaired,
  }
}

/** 新协议：textLines 每项是 { panel, text }，每行自带唯一分格，不再依赖下标覆盖。 */
function parseSlotLines(
  entries: unknown[],
  skeleton: StructureSkeleton,
  author: string,
  terms: string[],
): ParsedPageContent {
  const textLines: string[] = []
  const assignments = skeleton.panels.map(() => [] as number[])
  let repaired = false
  for (const item of entries) {
    let text = ''
    let panelRaw: number
    if (typeof item === 'string') {
      text = readText(item, 60)
      panelRaw = 0
      repaired = true
    } else if (isRecord(item)) {
      text = readText(item.text ?? item.line, 60)
      panelRaw = Number(item.panel)
      if (!Number.isInteger(panelRaw) || panelRaw < 0 || panelRaw >= skeleton.panels.length) {
        repaired = true
        panelRaw = Number.isInteger(panelRaw) ? Math.min(Math.max(0, panelRaw), skeleton.panels.length - 1) : 0
      }
    } else {
      repaired = true
      continue
    }
    if (!text || !lineKept(text, author, terms)) continue
    if (textLines.length >= MAX_TEXT_LINES) {
      repaired = true
      break
    }
    const index = textLines.length
    textLines.push(text)
    assignments[panelRaw]?.push(index)
  }
  return finalize(skeleton, textLines, assignments, repaired)
}

/** 旧协议兜底：字符串 textLines + structure.panels[].textLineIndexes，按最终保留行重映射并补齐。 */
function parseLegacyLines(
  entries: unknown[],
  skeleton: StructureSkeleton,
  author: string,
  terms: string[],
): ParsedPageContent {
  const strings = entries.filter((item): item is string => typeof item === 'string')
  let repaired = strings.length !== entries.length
  const rawLines = strings.map((line) => readText(line, 60))
  const textLines: string[] = []
  const oldToNew = new Map<number, number>()
  for (let index = 0; index < rawLines.length; index += 1) {
    const line = rawLines[index] ?? ''
    if (!line || !lineKept(line, author, terms)) continue
    if (textLines.length >= MAX_TEXT_LINES) {
      repaired = true
      break
    }
    oldToNew.set(index, textLines.length)
    textLines.push(line)
  }
  const assignments = skeleton.panels.map(() => [] as number[])
  const seen = new Set<number>()
  skeleton.panels.forEach((panel, panelIndex) => {
    for (const raw of panel.rawIndexes) {
      const oldIndex = Number(raw)
      if (!Number.isInteger(oldIndex) || oldIndex < 0 || oldIndex >= rawLines.length) {
        repaired = true
        continue
      }
      const nextIndex = oldToNew.get(oldIndex)
      if (nextIndex === undefined) continue
      if (seen.has(nextIndex)) {
        repaired = true
        continue
      }
      seen.add(nextIndex)
      assignments[panelIndex]?.push(nextIndex)
    }
  })
  const missing: number[] = []
  for (let index = 0; index < textLines.length; index += 1) {
    if (!seen.has(index)) missing.push(index)
  }
  if (missing.length > 0) {
    repaired = true
    for (const lineIndex of missing) {
      let target = 0
      for (let panelIndex = 1; panelIndex < assignments.length; panelIndex += 1) {
        if ((assignments[panelIndex]?.length ?? 0) < (assignments[target]?.length ?? 0)) target = panelIndex
      }
      assignments[target]?.push(lineIndex)
      seen.add(lineIndex)
    }
  }
  return finalize(skeleton, textLines, assignments, repaired)
}

export function parsePageContent(
  input: { structure: unknown; textLines: unknown },
  author = '',
  terms: string[] = [],
): ParsedPageContent {
  const skeleton = parseSkeleton(input.structure)
  const entries = Array.isArray(input.textLines) ? input.textLines : []
  const usesSlots = entries.some((item) => isRecord(item) && ('text' in item || 'line' in item || 'panel' in item))
  return usesSlots
    ? parseSlotLines(entries, skeleton, author, terms)
    : parseLegacyLines(entries, skeleton, author, terms)
}

/**
 * 封面自由构图没有原图分格约束，但样图版本会哈希 structure。
 * 确认封面后用固定结构记录当前文字行数，避免残留原封面分格导致刷新后版本失配。
 */
export function coverStructureOf(
  textLines: string[],
  layout: import('./types').LinkCoverLayout = 'independent',
  legacy = false,
): LinkPageStructure {
  const count = textLines.filter((line) => line.trim()).length
  const indexes = Array.from({ length: count }, (_, index) => index)
  if (legacy) {
    if (layout === 'two-panel') {
      return {
        layout: '封面上下双格',
        panelCount: 2,
        panels: [
          {
            position: '上格',
            content: '封面标题与系列文字区，保持标题和副标题清晰可读',
            textLineIndexes: indexes,
          },
          {
            position: '下格',
            content: '封面主视觉画面区，按 coverVisual 重新组织主体、场景和构图',
            textLineIndexes: [],
          },
        ],
        textPlacement: '上格：标题、系列名、期数；下格：主视觉插画；署名在整张右下角',
      }
    }
    return {
      layout: '封面自由构图（不锁定原图分格）',
      panelCount: 1,
      panels: [
        {
          position: '整幅封面',
          content: '按参考图主体重新组织场景与构图',
          textLineIndexes: indexes,
        },
      ],
      textPlacement: '标题与副标题位于画面上方，按顺序从上到下排列',
    }
  }
  if (layout === 'two-panel') {
    return {
      layout: QUOTE_COVER_DOUBLE_LAYOUT,
      panelCount: 2,
      panels: [
        {
          position: '上格',
          content: '围绕封面标题绘制呼应的小场景插画，保持标题和系列文字清晰可读',
          textLineIndexes: indexes,
        },
        {
          position: '下格',
          content: '封面主视觉画面区，按 coverVisual 重新组织主体、场景和构图',
          textLineIndexes: [],
        },
      ],
      textPlacement: '上格：顶部大标题区+下方小场景；下格：主视觉插画；底部落款带由程序叠加',
    }
  }
  return {
    layout: QUOTE_COVER_SINGLE_LAYOUT,
    panelCount: 1,
    panels: [
      {
        position: '整页',
        content: '按参考图主体重新组织场景与构图',
        textLineIndexes: indexes,
      },
    ],
    textPlacement: '整页顶部大标题区（选中标题最大，其余封面行较小），下方主视觉插画',
  }
}

/** 生成内容页提示词里的版式硬约束区块。 */
export function formatStructureLock(structure: LinkPageStructure | undefined): string {
  if (!structure) return ''
  return [
    '版式结构锁（必须严格保持不变）：',
    `- 整体版式：${structure.layout}；共 ${structure.panelCount} 个分格/面板。`,
    `- 文字位置：${structure.textPlacement}。`,
    ...structure.panels.map((panel) => {
      const refs =
        panel.textLineIndexes.length > 0
          ? panel.textLineIndexes.map((index) => `第${index + 1}行`).join('、')
          : '无文字'
      return `- ${panel.position}：${panel.content}；放置文字：${refs}。`
    }),
    '- 严格遵守：不能改变分格数量、分割方式、文字区位置和阅读顺序；只能在每格内部重绘背景、配色、道具、装饰和细节。',
  ].join('\n')
}
