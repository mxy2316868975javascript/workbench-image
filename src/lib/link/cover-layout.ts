/** 封面版式修复：标题行顺排、高密度人物槽位排布和碰撞预检。纯逻辑，便于测试。 */
import type { CoverSpec, CoverSpecBox, CoverSpecCharacter, CoverSpecText, CoverSpecTextRole } from './cover-spec.ts'

export interface CoverSlot {
  characterId: string
  box: CoverSpecBox
}

export interface PreparedCoverLayout {
  spec: CoverSpec
  dense: boolean
  slots: CoverSlot[]
  issues: string[]
}

const MARGIN = 0.018
const GAP = 0.006
const MIN_BOX = 0.012
const TOP_ROLES: CoverSpecTextRole[] = ['title', 'series', 'badge']
const ROLE_PRIORITY: Record<CoverSpecTextRole, number> = {
  title: 0,
  seal: 3,
  series: 4,
  badge: 5,
  caption: 6,
  watermark: 20,
  other: 10,
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function normalizeCoverText(value: string): string {
  return value.replace(/[\s.,!?;:'"()[\]{}<>《》〈〉【】（）「」『』·…—\-—，。！？、；：""'']/g, '').toLowerCase()
}

function isTopText(text: CoverSpecText): boolean {
  return TOP_ROLES.includes(text.role)
}

function boxArea(box: CoverSpecBox): number {
  return Math.max(0.000001, box.width * box.height)
}

export function boxIntersection(a: CoverSpecBox, b: CoverSpecBox): number {
  const left = Math.max(a.x, b.x)
  const top = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.width, b.x + b.width)
  const bottom = Math.min(a.y + a.height, b.y + b.height)
  if (right <= left || bottom <= top) return 0
  return (right - left) * (bottom - top)
}

export function boxOverlapRatio(a: CoverSpecBox, b: CoverSpecBox): number {
  const intersection = boxIntersection(a, b)
  if (intersection <= 0) return 0
  return intersection / Math.min(boxArea(a), boxArea(b))
}

function insideCanvas(box: CoverSpecBox, margin = MARGIN): boolean {
  return (
    box.x >= margin - 0.0001 &&
    box.y >= margin - 0.0001 &&
    box.x + box.width <= 1 - margin + 0.0001 &&
    box.y + box.height <= 1 - margin + 0.0001
  )
}

function clampBox(box: CoverSpecBox, margin = MARGIN): CoverSpecBox {
  const width = clamp(box.width, MIN_BOX, 1 - margin * 2)
  const height = clamp(box.height, MIN_BOX, 1 - margin * 2)
  const x = clamp(box.x, margin, Math.max(margin, 1 - margin - width))
  const y = clamp(box.y, margin, Math.max(margin, 1 - margin - height))
  return { x, y, width, height }
}

/** 清理重复文字：合并同文重复行，去掉已被副标题/标题包含的系列名或期数行。 */
export function dedupeCoverTexts(texts: CoverSpecText[]): CoverSpecText[] {
  const withNorm = texts
    .map((text, index) => ({ text, index, norm: normalizeCoverText(text.text) }))
    .filter((item) => item.norm.length > 0)
  const anchorNorms = withNorm.filter((item) => item.text.role === 'title').map((item) => item.norm)
  const filtered = withNorm.filter((item) => {
    if (item.text.role !== 'series' && item.text.role !== 'badge') return true
    return !anchorNorms.some((anchor) => anchor !== item.norm && anchor.includes(item.norm))
  })
  const bestByNorm = new Map<string, number>()
  filtered.forEach((item) => {
    const currentIndex = bestByNorm.get(item.norm)
    if (currentIndex === undefined) {
      bestByNorm.set(item.norm, item.index)
      return
    }
    const current = filtered.find((candidate) => candidate.index === currentIndex)
    if (!current) {
      bestByNorm.set(item.norm, item.index)
      return
    }
    const currentPriority = ROLE_PRIORITY[current.text.role] ?? 99
    const nextPriority = ROLE_PRIORITY[item.text.role] ?? 99
    if (nextPriority < currentPriority || (nextPriority === currentPriority && item.index < current.index)) {
      bestByNorm.set(item.norm, item.index)
    }
  })
  return filtered.filter((item) => bestByNorm.get(item.norm) === item.index).map((item) => item.text)
}

function stackTopTexts(texts: CoverSpecText[]): { topTexts: CoverSpecText[]; bottom: number } {
  const sorted = texts
    .filter(isTopText)
    .slice()
    .sort((left, right) => {
      if (Math.abs(left.box.y - right.box.y) > 0.01) return left.box.y - right.box.y
      return (ROLE_PRIORITY[left.role] ?? 99) - (ROLE_PRIORITY[right.role] ?? 99)
    })
  if (sorted.length === 0) return { topTexts: [], bottom: 0 }
  const startY = clamp(Math.min(...sorted.map((item) => item.box.y)), 0.015, 0.16)
  let cursor = startY
  const stacked = sorted.map((text) => {
    const isTitle = text.role === 'title'
    const lineCount = Math.max(1, text.text.split(/\r?\n+/).filter(Boolean).length)
    const maxHeight = isTitle ? 0.135 + 0.07 * Math.max(0, lineCount - 1) : 0.07
    const minHeight = isTitle ? 0.055 + 0.03 * Math.max(0, lineCount - 1) : 0.025
    const height = clamp(text.box.height, minHeight, maxHeight)
    const width = clamp(text.box.width, 0.25, 1 - MARGIN * 2)
    const x = clamp(text.box.x + (text.box.width - width) / 2, MARGIN, Math.max(MARGIN, 1 - MARGIN - width))
    const box = clampBox({ x, y: cursor, width, height })
    cursor = Math.min(0.92, box.y + box.height + GAP)
    return { ...text, box }
  })
  return { topTexts: stacked, bottom: Math.min(0.94, cursor) }
}

function applyTopTexts(texts: CoverSpecText[], topTexts: CoverSpecText[]): CoverSpecText[] {
  const byId = new Map(topTexts.map((item) => [item.id, item]))
  return texts.map((text) => byId.get(text.id) ?? text)
}

function maxCharacterOverlap(characters: CoverSpecCharacter[]): number {
  let max = 0
  for (let left = 0; left < characters.length; left += 1) {
    for (let right = left + 1; right < characters.length; right += 1) {
      const a = characters[left]
      const b = characters[right]
      if (!a || !b) continue
      max = Math.max(max, boxOverlapRatio(a.box, b.box))
    }
  }
  return max
}

export function isDenseCoverSpec(spec: CoverSpec): boolean {
  if (spec.characters.length >= 6) return true
  return spec.characters.length >= 3 && maxCharacterOverlap(spec.characters) > 0.22
}

function gridDimensions(count: number): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 }
  if (count <= 4) return { cols: 2, rows: Math.ceil(count / 2) }
  if (count <= 9) return { cols: 3, rows: Math.ceil(count / 3) }
  return { cols: 4, rows: Math.ceil(count / 4) }
}

function arrangeDenseSlots(
  spec: CoverSpec,
  topBottom: number,
): {
  characters: CoverSpecCharacter[]
  slots: CoverSlot[]
} {
  const sortedCharacters = spec.characters.slice().sort((left, right) => {
    if (Math.abs(left.box.y - right.box.y) > 0.06) return left.box.y - right.box.y
    return left.box.x - right.box.x
  })
  const { cols, rows } = gridDimensions(sortedCharacters.length)
  const areaX = MARGIN
  const areaY = clamp(topBottom + 0.01, 0.1, 0.4)
  const areaWidth = 1 - MARGIN * 2
  const areaHeight = Math.max(0.2, 0.955 - areaY)
  const cellWidth = areaWidth / cols
  const cellHeight = areaHeight / rows
  const cellGap = Math.min(0.018, Math.min(cellWidth, cellHeight) * 0.12)
  const slots: CoverSlot[] = []
  const characters = sortedCharacters.map((character, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const cell = clampBox({
      x: areaX + col * cellWidth + cellGap / 2,
      y: areaY + row * cellHeight + cellGap / 2,
      width: Math.max(0.04, cellWidth - cellGap),
      height: Math.max(0.04, cellHeight - cellGap),
    })
    slots.push({ characterId: character.id, box: cell })
    return { ...character, box: cell }
  })
  return { characters, slots }
}

/** 统一修复封面布局：只保留主标题、去重、标题顺排、高密度人物槽位排布。 */
export function prepareCoverLayout(spec: CoverSpec): PreparedCoverLayout {
  const cleanTexts = dedupeCoverTexts(spec.texts.filter((text) => text.role === 'title' && text.text.trim())).filter(
    (text) => text.role !== 'watermark',
  )
  const { topTexts, bottom } = stackTopTexts(cleanTexts)
  const texts = applyTopTexts(cleanTexts, topTexts)
  const dense = isDenseCoverSpec(spec)
  let characters = spec.characters.map((character) => ({ ...character, box: clampBox(character.box) }))
  let slots: CoverSlot[] = []
  if (dense) {
    const arranged = arrangeDenseSlots({ ...spec, characters }, bottom)
    characters = arranged.characters
    slots = arranged.slots
  } else {
    // 低密度：若人物框压到顶部文字，整体下移人物框，避免标题压脸
    if (topTexts.length > 0) {
      characters = characters.map((character) => {
        const hit = topTexts.some((text) => boxOverlapRatio(text.box, character.box) > 0.03)
        if (!hit || character.box.y >= bottom + 0.005) return character
        const shift = Math.min(character.box.y + character.box.height, bottom + 0.012 - character.box.y)
        return { ...character, box: clampBox({ ...character.box, y: character.box.y + shift }) }
      })
    }
    slots = characters.map((character) => ({ characterId: character.id, box: character.box }))
  }
  const repaired: CoverSpec = {
    ...spec,
    texts,
    characters,
  }
  const layout: PreparedCoverLayout = { spec: repaired, dense, slots, issues: [] }
  layout.issues = validateCoverLayout(layout)
  return layout
}

/** 预检：返回仍未解决的版式问题；空数组表示可以进入生成。 */
export function validateCoverLayout(layout: PreparedCoverLayout): string[] {
  const issues: string[] = []
  const { spec, dense } = layout
  const texts = spec.texts.filter((text) => text.text.trim() && text.role !== 'watermark')
  const seen = new Map<string, CoverSpecText>()
  for (const text of texts) {
    const key = normalizeCoverText(text.text)
    if (!key) continue
    const previous = seen.get(key)
    if (previous) issues.push(`文字重复：${previous.text} / ${text.text}`)
    else seen.set(key, text)
  }
  for (let left = 0; left < texts.length; left += 1) {
    for (let right = left + 1; right < texts.length; right += 1) {
      const a = texts[left]
      const b = texts[right]
      if (!a || !b) continue
      if (boxOverlapRatio(a.box, b.box) > 0.06) issues.push(`文字重叠：${a.text} / ${b.text}`)
    }
  }
  for (const text of texts) {
    if (!insideCanvas(text.box, 0.005)) issues.push(`文字越界：${text.text}`)
    for (const character of spec.characters) {
      if (boxOverlapRatio(text.box, character.box) > 0.12) {
        issues.push(`文字压住人物：${text.text} / ${character.name}`)
      }
    }
  }
  if (dense) {
    for (let left = 0; left < spec.characters.length; left += 1) {
      for (let right = left + 1; right < spec.characters.length; right += 1) {
        const a = spec.characters[left]
        const b = spec.characters[right]
        if (a && b && boxOverlapRatio(a.box, b.box) > 0.08) {
          issues.push(`人物重叠：${a.name} / ${b.name}`)
        }
      }
    }
  }
  return [...new Set(issues)].slice(0, 20)
}
