/**
 * 小黑单张生图 Prompt 编译器。
 *
 * 保真规则：
 * - 默认模式逐字使用上游模板，只替换 Theme / Structure / Core idea /
 *   Composition / Elements / Labels 六个变量。
 * - 不追加 anchor、afterParagraph、动作池、结构画法、series title，也不改 16:9。
 * - 自定义 IP 是高级扩展，只替换 IP 段；其余文字保持不变。
 */
import {
  XIAOHEI_COLOR_USE,
  XIAOHEI_CONSTRAINTS,
  XIAOHEI_COPY_BLACKLIST,
  XIAOHEI_EDIT_REMOVE_TITLE,
  XIAOHEI_EDIT_STRENGTHEN_CHARACTER,
  XIAOHEI_IP,
  XIAOHEI_STRUCTURE_NAMES,
  XIAOHEI_VISUAL_DNA,
  type XiaoheiStructureName,
} from './xiaohei'
import type { IpTemplateId } from '../ip-template'
import {
  buildTemplateConstraints,
  buildTemplateIdentityBlock,
  buildTemplateVisualDna,
  getIpTemplate,
  isIpTemplateId,
  type IpTemplate,
} from '../ip-template'

export interface ShotPromptFields {
  theme: string
  structure: XiaoheiStructureName | string
  coreIdea: string
  characterAction?: string
  composition: string
  elements: string[]
  labels: string[]
}

export interface ShotPromptIp {
  mode: 'xiaohei' | 'custom'
  name: string
  brief?: string
  appearance?: string
  outfit?: string
  colors?: string
  personality?: string
  /** 内置 IP 模板：画风与角色锁直接替换小黑视觉 DNA */
  templateId?: IpTemplateId
}

export class ShotPromptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShotPromptError'
  }
}

function hasText(value: string | undefined): boolean {
  return !!value?.trim()
}

function assertReady(fields: ShotPromptFields): void {
  if (!hasText(fields.theme)) throw new ShotPromptError('缺少配图主题')
  if (!hasText(fields.coreIdea)) throw new ShotPromptError('缺少核心意思')
  if (!hasText(fields.composition)) {
    throw new ShotPromptError('缺少画面构图，请先生成或填写 composition')
  }
  if (!XIAOHEI_STRUCTURE_NAMES.includes(fields.structure as XiaoheiStructureName)) {
    throw new ShotPromptError(`结构类型不在小黑 skill 的 8 种之内：${fields.structure}`)
  }
  if (!Array.isArray(fields.elements) || fields.elements.every((item) => !item.trim())) {
    throw new ShotPromptError('缺少建议元素')
  }
  if (!Array.isArray(fields.labels) || fields.labels.every((item) => !item.trim())) {
    throw new ShotPromptError('缺少中文标注词')
  }
}

function templateOf(ip: ShotPromptIp | undefined): IpTemplate | undefined {
  return ip && isIpTemplateId(ip.templateId) ? getIpTemplate(ip.templateId) : undefined
}

/** 上游 IP 段原文；自定义 IP 只替换这一段。 */
export function buildIpBlock(ip: ShotPromptIp | undefined): string {
  if (!ip || ip.mode === 'xiaohei') return XIAOHEI_IP
  const template = templateOf(ip)
  if (template) {
    return [
      buildTemplateIdentityBlock(template),
      `Both characters must perform the core conceptual action together, not decorate the scene. Keep their fixed outfits and expression baseline in every image.`,
    ].join('\n')
  }
  const name = ip.name.trim() || 'the original character'
  const details = [
    ip.brief?.trim() && `Identity: ${ip.brief.trim()}.`,
    ip.appearance?.trim() && `Appearance: ${ip.appearance.trim()}.`,
    ip.outfit?.trim() && `Outfit: ${ip.outfit.trim()}.`,
    ip.colors?.trim() && `Colors: ${ip.colors.trim()}.`,
    ip.personality?.trim() && `Personality: ${ip.personality.trim()}.`,
  ]
    .filter(Boolean)
    .join(' ')
  return `${name}.${details ? ` ${details}` : ''} ${name} must perform the core conceptual action, not decorate the scene. Make ${name} serious, deadpan, and slightly bizarre, not cute.`
}

/** 模板有几张图共用的画风锁；小黑模式没有模板。 */
function visualDnaFor(ip: ShotPromptIp | undefined, noText: boolean): string {
  const template = templateOf(ip)
  if (template) return buildTemplateVisualDna(template)
  return noText ? XIAOHEI_NOTEXT_VISUAL_DNA : XIAOHEI_VISUAL_DNA
}

function constraintsFor(ip: ShotPromptIp | undefined, noText: boolean): string {
  const template = templateOf(ip)
  if (template) return buildTemplateConstraints(template)
  return noText ? XIAOHEI_NOTEXT_CONSTRAINTS : XIAOHEI_CONSTRAINTS
}

/** 自定义 IP 时只把颜色规则里的角色名换掉，颜色语义保持不变。 */
function colorUseFor(ip: ShotPromptIp | undefined): string {
  const template = templateOf(ip)
  if (template) {
    return `Keep the fixed palette ratio: ${template.style.colorRules
      .map((rule) => `${rule.namePrompt} ${rule.hex} ${rule.ratio} (${rule.usagePrompt})`)
      .join('; ')}.`
  }
  if (!ip || ip.mode === 'xiaohei') return XIAOHEI_COLOR_USE
  const name = ip.name.trim() || 'the original character'
  return XIAOHEI_COLOR_USE.replace('and 小黑.', `and ${name}.`)
}

/** 与 upstream-fixtures 的模板结构逐行一致；fidelity 测试会逐字比较。 */
export function buildShotPrompt(fields: ShotPromptFields, ip?: ShotPromptIp): string {
  assertReady(fields)
  const elements = fields.elements.map((item) => item.trim()).filter(Boolean).join(' / ')
  const labels = fields.labels.map((item) => item.trim()).filter(Boolean).join(' / ')
  return [
    'Generate one standalone 16:9 horizontal Chinese article illustration.',
    '',
    'Visual DNA:',
    XIAOHEI_VISUAL_DNA,
    '',
    'Recurring IP character required:',
    buildIpBlock(ip),
    '',
    'Theme:',
    fields.theme.trim(),
    '',
    'Structure type:',
    fields.structure,
    '',
    'Core idea:',
    fields.coreIdea.trim(),
    '',
    'Composition:',
    fields.composition.trim(),
    '',
    'Suggested elements:',
    elements,
    '',
    'Chinese handwritten labels:',
    labels,
    '',
    'Color use:',
    colorUseFor(ip),
    '',
    'Constraints:',
    constraintsFor(ip, false),
  ].join('\n')
}

/**
 * 单张无字母版：AI 只画插画层，标题/核心观点/labels 由 Canvas 排版层绘制。
 * 与 buildShotPrompt 的区别是移除中文标注要求，并给顶部/底部留出文案区。
 */
export const XIAOHEI_NOTEXT_VISUAL_DNA =
  'Pure white background. Minimalist black hand-drawn line art. Slightly wobbly pen lines. Lots of empty white space. Flat minimal color accents (red/orange/blue) used only for objects, arrows and emphasis, never for text. Clean absurd product-sketch feeling. No gradients, no shadows, no paper texture, no complex background, no commercial vector style, no PPT infographic look, no cute mascot poster, no children\'s illustration, no realistic UI.'

const XIAOHEI_NOTEXT_CONSTRAINTS =
  'One image explains only one core structure. Keep the main subject around 40%-60% of the canvas, centered slightly below the middle. Preserve at least 35% blank white space. Leave the top 12% and the bottom 20% of the canvas completely empty for typography added later. Do not write a title, a caption, a label, an annotation, a number, a letter, a Chinese character, a watermark or a signature. Do not draw speech bubbles containing words. Do not make it a formal diagram, course slide, or dense explainer. Do not copy prior examples or reuse known case compositions unless explicitly requested; invent a fresh visual metaphor for this specific article. It should be clear but not instructional, interesting but not childish, strange but clean. Only the recurring IP character appears: no other people, no second character, no disembodied hands, no crowd, no silhouettes of other people.'

/** 默认小黑的解剖约束；自定义 IP（例如本来就是猫）不加这一段。 */
export const XIAOHEI_NOTEXT_ANATOMY =
  '小黑 anatomy: a smooth solid-black blob with white dot eyes and thin little legs. No cat ears, no animal ears, no fur, no tail, no whiskers, no snout.'

function assertReadyNoText(fields: ShotPromptFields): void {
  if (!hasText(fields.theme)) throw new ShotPromptError('缺少配图主题')
  if (!hasText(fields.coreIdea)) throw new ShotPromptError('缺少核心意思')
  if (!hasText(fields.composition)) {
    throw new ShotPromptError('缺少画面构图，请先生成或填写 composition')
  }
  if (!XIAOHEI_STRUCTURE_NAMES.includes(fields.structure as XiaoheiStructureName)) {
    throw new ShotPromptError(`结构类型不在小黑 skill 的 8 种之内：${fields.structure}`)
  }
  if (!Array.isArray(fields.elements) || fields.elements.every((item) => !item.trim())) {
    throw new ShotPromptError('缺少建议元素')
  }
}

/** 单张母版 Prompt：不要求模型画任何文字，labels 只交给排版层。 */
export function buildNoTextShotPrompt(fields: ShotPromptFields, ip?: ShotPromptIp): string {
  assertReadyNoText(fields)
  const elements = fields.elements.map((item) => item.trim()).filter(Boolean).join(' / ')
  const xiaohei = !ip || ip.mode === 'xiaohei'
  return [
    'Generate one standalone 16:9 horizontal Chinese article illustration.',
    '',
    'Visual DNA:',
    visualDnaFor(ip, true),
    '',
    'Recurring IP character required:',
    buildIpBlock(ip),
    '',
    'Theme:',
    fields.theme.trim(),
    '',
    'Structure type:',
    fields.structure,
    '',
    'Core idea:',
    fields.coreIdea.trim(),
    '',
    'Composition:',
    fields.composition.trim(),
    '',
    'Suggested elements:',
    elements,
    '',
    'Color use:',
    colorUseFor(ip),
    '',
    ...(xiaohei ? ['Anatomy:', XIAOHEI_NOTEXT_ANATOMY, ''] : []),
    'No text of any kind:',
    'There must be NO Chinese characters, NO letters, NO numbers, NO labels, NO annotations, NO captions, NO title, NO watermark and NO signature.',
    '',
    'Constraints:',
    constraintsFor(ip, true),
  ].join('\n')
}

export type XiaoheiEditKind = 'remove-title' | 'strengthen-character'

/** 上游编辑 Prompt：去标题必须提供要删除的文字，避免改写原文。 */
export function buildEditPrompt(
  kind: XiaoheiEditKind,
  titleText?: string,
  characterName?: string,
): string {
  if (kind === 'strengthen-character') {
    const name = characterName?.trim()
    return name && name !== '小黑'
      ? XIAOHEI_EDIT_STRENGTHEN_CHARACTER.split('小黑').join(name)
      : XIAOHEI_EDIT_STRENGTHEN_CHARACTER
  }
  const title = titleText?.trim()
  if (!title) throw new ShotPromptError('去标题需要先填写左上角标题文字')
  return XIAOHEI_EDIT_REMOVE_TITLE.replace('{要删除的文字}', title)
}

/** UI 辅助：命中上游 9 个反复刻构图时提示换隐喻。不进入最终 Prompt。 */
export function findCopyRisk(composition: string): string | undefined {
  const text = composition.trim()
  if (!text) return undefined
  return XIAOHEI_COPY_BLACKLIST.find((item) => {
    const keywords = item.split(/[/、]/).map((part) => part.trim()).filter(Boolean)
    return keywords.length > 0 && keywords.every((keyword) => text.includes(keyword))
  })
}

export interface ShotWarning {
  field: 'labels' | 'elements' | 'composition' | 'structure'
  message: string
}

/** 只提示，不改写用户输入，也不阻断提交。 */
export function shotWarnings(fields: ShotPromptFields): ShotWarning[] {
  const warnings: ShotWarning[] = []
  const labels = fields.labels.map((item) => item.trim()).filter(Boolean)
  const elements = fields.elements.map((item) => item.trim()).filter(Boolean)
  if (labels.length > 8) {
    warnings.push({ field: 'labels', message: '中文标注超过 8 处，建议删到 5-8 处' })
  }
  if (labels.length > 0 && labels.length < 5) {
    warnings.push({ field: 'labels', message: '中文标注少于 5 处，按上游建议补到 5-8 处' })
  }
  const longLabel = labels.find((label) => label.length > 8)
  if (longLabel) {
    warnings.push({ field: 'labels', message: `标注「${longLabel}」超过 8 个字，建议缩短` })
  }
  if (elements.length > 4) {
    warnings.push({ field: 'elements', message: '建议元素超过 4 个，容易画得太满' })
  }
  if (!fields.composition.trim()) {
    warnings.push({ field: 'composition', message: '还没有画面构图，生成前需要先发明一个隐喻' })
  } else {
    const risk = findCopyRisk(fields.composition)
    if (risk) {
      warnings.push({ field: 'composition', message: `接近上游旧案例「${risk}」，建议换主物件或小黑动作` })
    }
  }
  return warnings
}

/** 文件名只做最小清洗，保留中文主题。 */
export function slugifyTitle(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[：，。！？、；【】「」《》]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return (cleaned || 'illustration').slice(0, 40)
}

/** 上游命名：01-topic-name.png */
export function buildShotFilename(index: number, theme: string): string {
  return `${String(index + 1).padStart(2, '0')}-${slugifyTitle(theme)}.png`
}
