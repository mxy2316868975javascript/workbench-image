/** 通用封面设计系统：参考原图构图（保留原分区），统一主标题样式、配色 tokens 与版式校验。纯逻辑。 */
import { prepareCoverLayout } from './cover-layout.ts'
import type { CoverSpec, CoverSpecBox, CoverSpecCharacter, CoverSpecText } from './cover-spec.ts'

export type CoverDesignTemplate = 'hero' | 'feature' | 'preserve'

export interface CoverDesignTokens {
  paper: string
  paperSoft: string
  ink: string
  muted: string
  gold: string
  cinnabar: string
  navy: string
}

export const COVER_DESIGN_TOKENS: CoverDesignTokens = {
  paper: '#F7F1E6',
  paperSoft: '#FCF8F0',
  ink: '#1F1A16',
  muted: '#6B5A4A',
  gold: '#B58A3C',
  cinnabar: '#B23A2A',
  navy: '#1F2A44',
}

const MARGIN = 0.018

function makeBox(x: number, y: number, width: number, height: number): CoverSpecBox {
  return { x, y, width, height }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function clampBox(box: CoverSpecBox, margin = MARGIN): CoverSpecBox {
  const width = clamp(box.width, 0.01, 1 - margin * 2)
  const height = clamp(box.height, 0.01, 1 - margin * 2)
  const x = clamp(box.x, margin, Math.max(margin, 1 - margin - width))
  const y = clamp(box.y, margin, Math.max(margin, 1 - margin - height))
  return { x, y, width, height }
}

export interface CoverDesignModule {
  id: string
  characterId: string
  index: number
  character: CoverSpecCharacter
  moduleBox: CoverSpecBox
  artBox: CoverSpecBox
}

export interface CoverDesign {
  template: CoverDesignTemplate
  tokens: CoverDesignTokens
  title: string
  titleBox: CoverSpecBox
  ruleBox: CoverSpecBox
  footerBox: CoverSpecBox
  modules: CoverDesignModule[]
  texts: CoverSpecText[]
  spec: CoverSpec
}

function templateFor(spec: CoverSpec): CoverDesignTemplate {
  if (spec.characters.length <= 2) return 'hero'
  if (spec.characters.length <= 4) return 'feature'
  return 'preserve'
}

function headerBoxes(spec: CoverSpec): {
  title: string
  titleBox: CoverSpecBox
  ruleBox: CoverSpecBox
  footerBox: CoverSpecBox
} {
  const titleSpecs = spec.texts
    .filter((text) => text.role === 'title' && text.text.trim())
    .slice()
    .sort((left, right) => left.box.y - right.box.y || left.box.x - right.box.x)
  const titleLines = titleSpecs.flatMap((text) =>
    text.text
      .split(/\r?\n+/)
      .map((line) => line.trim())
      .filter(Boolean),
  )
  const titleText = titleLines.join('\n')
  const titleSpecBox = titleSpecs.length
    ? (() => {
        const left = Math.min(...titleSpecs.map((text) => text.box.x))
        const top = Math.min(...titleSpecs.map((text) => text.box.y))
        const right = Math.max(...titleSpecs.map((text) => text.box.x + text.box.width))
        const bottom = Math.max(...titleSpecs.map((text) => text.box.y + text.box.height))
        return { x: left, y: top, width: right - left, height: bottom - top }
      })()
    : null
  const lineCount = Math.max(1, titleLines.length)
  let titleBox = titleSpecBox ? clampBox(titleSpecBox, 0.04) : makeBox(0.06, 0.03, 0.88, 0.1)
  const titleMaxHeight = 0.13 + 0.09 * Math.max(0, lineCount - 1)
  const titleMinHeight = 0.06 + 0.08 * Math.max(0, lineCount - 1)
  titleBox = {
    x: clamp(titleBox.x, 0.05, 0.16),
    y: clamp(titleBox.y, 0.025, 0.075),
    width: clamp(titleBox.width, 0.55, 0.92),
    height: clamp(titleBox.height, titleMinHeight, titleMaxHeight),
  }
  const ruleBox = makeBox(0.16, Math.min(0.185, titleBox.y + titleBox.height + 0.008), 0.68, 0.0025)
  const footerBox = makeBox(0.045, 0.955, 0.91, 0.028)
  return { title: titleText, titleBox, ruleBox, footerBox }
}

function layoutPreserve(spec: CoverSpec): CoverDesignModule[] {
  return spec.characters.map((character, index) => {
    const artBox = clampBox(character.box)
    return {
      id: character.id,
      characterId: character.id,
      index: index + 1,
      character: { ...character, box: artBox },
      moduleBox: artBox,
      artBox,
    }
  })
}

/** 根据拆解规格生成一套参考原图构图的新设计：保留原图人物相对位置，只合成主标题文字。 */
export function buildCoverDesign(spec: CoverSpec): CoverDesign {
  const template = templateFor(spec)
  const header = headerBoxes(spec)
  const modules = layoutPreserve(spec)
  const texts: CoverSpecText[] = []
  if (header.title) {
    texts.push({
      id: 'design-title',
      text: header.title,
      role: 'title',
      box: header.titleBox,
      orientation: 'horizontal',
      color: COVER_DESIGN_TOKENS.ink,
      fontStyle: 'kai',
      align: 'center',
      weight: 'bold',
      required: true,
    })
  }
  const characters = modules.map((module) => module.character)
  const reconciledSpec: CoverSpec = {
    ...spec,
    characters,
    texts,
  }
  return {
    template,
    tokens: COVER_DESIGN_TOKENS,
    title: header.title,
    titleBox: header.titleBox,
    ruleBox: header.ruleBox,
    footerBox: header.footerBox,
    modules,
    texts,
    spec: reconciledSpec,
  }
}

export function validateCoverDesign(design: CoverDesign): string[] {
  const issues: string[] = []
  if (design.modules.length === 0) issues.push('封面没有人物模块')
  for (const module of design.modules) {
    const label = module.character.name || module.character.role || module.id
    if (design.template !== 'preserve') {
      if (module.artBox.y < design.titleBox.y + design.titleBox.height - 0.005) {
        issues.push(`模块进入标题区：${label}`)
      }
      if (module.artBox.y + module.artBox.height > design.footerBox.y + 0.001) {
        issues.push(`模块进入落款区：${label}`)
      }
    }
  }
  if (design.template !== 'preserve') {
    for (let left = 0; left < design.modules.length; left += 1) {
      for (let right = left + 1; right < design.modules.length; right += 1) {
        const a = design.modules[left]
        const b = design.modules[right]
        if (!a || !b) continue
        const overlapX =
          Math.min(a.moduleBox.x + a.moduleBox.width, b.moduleBox.x + b.moduleBox.width) -
          Math.max(a.moduleBox.x, b.moduleBox.x)
        const overlapY =
          Math.min(a.moduleBox.y + a.moduleBox.height, b.moduleBox.y + b.moduleBox.height) -
          Math.max(a.moduleBox.y, b.moduleBox.y)
        if (overlapX > 0.001 && overlapY > 0.001) {
          issues.push(`模块重叠：${a.character.name || a.id} / ${b.character.name || b.id}`)
        }
      }
    }
  }
  return [...new Set(issues)].slice(0, 20)
}

/** 生成前统一解析最终规格：先按模板修复版式，再对真正用于生成的规格做最终校验。 */
export function resolveCoverGenerationSpec(spec: CoverSpec): { spec: CoverSpec; issues: string[] } {
  const design = buildCoverDesign(spec)
  if (design.template === 'preserve') {
    return { spec: design.spec, issues: validateCoverDesign(design) }
  }
  const layout = prepareCoverLayout(design.spec)
  if (layout.issues.length > 0) return { spec: layout.spec, issues: layout.issues }
  const finalDesign = buildCoverDesign(layout.spec)
  return { spec: finalDesign.spec, issues: validateCoverDesign(finalDesign) }
}
