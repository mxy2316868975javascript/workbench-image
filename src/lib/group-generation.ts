/**
 * 组图生成用纯函数：
 * - 把「纯风格 Prompt + 原创 IP + 每段英文画面 Prompt」编译成单张图 Prompt；
 * - 把整套方案导出为可复制的 Markdown。
 * 内容优先：画面描述放在最前，风格放后面，避免长风格 Prompt 把每段内容淹没。
 */
import type { ReverseArticleSection, ReverseProject, TaskRecord } from './types'
import type { IpTemplateId } from './ip-template'
import { buildTemplateIdentityBlock, buildTemplateStyleBlock, getIpTemplate, isIpTemplateId } from './ip-template'

/** 组图 Prompt 需要的最小 IP 字段；IP 工坊投影与旧版 IP 都满足。 */
export interface GroupPromptIp {
  name: string
  brief: string
  appearance: string
  outfit: string
  colors: string
  personality: string
  /** 内置模板 id：有值时注入模板锁，而不是逐字段描述角色 */
  templateId?: IpTemplateId
  /** 仅用于 Markdown 导出时标注是否使用参考图；不参与文字 Prompt。 */
  sheetBlob?: Blob
}

const ORIGINALITY_GUARD =
  "Do not copy the source note's exact composition, character likeness, original sentences, or distinctive props; use only the abstract style grammar."

export const MAX_GROUP_PROMPT_CHARS = 2800
export const MAX_STYLE_PROMPT_CHARS = 800
export const MAX_IMAGE_PROMPT_CHARS = 800
const MAX_SERIES_TITLE_CHARS = 16
const MAX_IMAGE_TEXT_CHARS = 20

export interface GroupSectionPromptOptions {
  stylePrompt: string
  seriesTitle: string
  ip?: GroupPromptIp
  section: Pick<ReverseArticleSection, 'title' | 'text' | 'imageHint' | 'imageText' | 'imagePrompt'>
  index: number
  total: number
  useIpReference?: boolean
}

export interface GroupImageEntry {
  sectionId: string
  sectionIndex: number
  imageId: string
}

/** 按分段顺序聚合当前任务里的第一张图；调用方再按图片状态过滤未完成项 */
export function collectGroupImageEntries(
  sections: Array<Pick<ReverseArticleSection, 'id' | 'taskId'>>,
  tasks: Record<string, TaskRecord>,
): GroupImageEntry[] {
  const entries: GroupImageEntry[] = []
  sections.forEach((section, sectionIndex) => {
    const task = section.taskId ? tasks[section.taskId] : undefined
    const imageId = task?.imageIds?.[0]
    if (imageId) entries.push({ sectionId: section.id, sectionIndex, imageId })
  })
  return entries
}

function ipBlock(ip: GroupSectionPromptOptions['ip']): string {
  if (!ip?.name.trim()) return 'Main character: (no original IP selected).'
  if (isIpTemplateId(ip.templateId)) {
    const template = getIpTemplate(ip.templateId)
    return [
      `Main character: ${ip.name.trim()}.`,
      buildTemplateIdentityBlock(template),
      buildTemplateStyleBlock(template),
      'If the visual style below conflicts with the template, keep the template character design and palette ratios; use the visual style only for scene rendering.',
    ].join('\n')
  }
  const details = [
    ip.brief.trim(),
    ip.appearance.trim() && `Appearance: ${ip.appearance.trim()}.`,
    ip.outfit.trim() && `Outfit: ${ip.outfit.trim()}.`,
    ip.colors.trim() && `Colors: ${ip.colors.trim()}.`,
    ip.personality.trim() && `Personality: ${ip.personality.trim()}.`,
  ]
    .filter(Boolean)
    .join(' ')
  return `Main character: ${ip.name.trim()}.${details ? ` ${details}` : ''}`
}

export function buildGroupSectionPrompt(options: GroupSectionPromptOptions): string {
  const scene = options.section.imagePrompt.trim()
  const style = options.stylePrompt.trim()
  const seriesTitle = options.seriesTitle.trim()
  const imageText = options.section.imageText.trim()
  const textBlock = [
    'Text on image (Chinese, render exactly as written):',
    seriesTitle ? `Series title: 《${seriesTitle}》` : '',
    imageText ? `Main line: ${imageText}` : '',
    "Use the visual style's lettering treatment; place the series title smaller at the top and the main line large and centered. Ignore any no-text instruction in the scene description. No extra words, misspellings, labels or watermarks.",
  ]
    .filter(Boolean)
    .join('\n')
  return [
    `A single illustration for section ${options.index + 1} of ${options.total}.`,
    `Scene: ${scene || '（缺少画面描述，请重新生成画面方案）'}`,
    ipBlock(options.ip),
    options.useIpReference && options.ip?.name.trim()
      ? 'Use the character reference images only for identity (face, hairstyle, outfit, colors); create a new single illustration and do not reproduce the character sheet layout.'
      : '',
    style ? `Visual style: ${style}` : '',
    style
      ? 'Ignore any panel, split-layout, grid or comic-page instructions in the visual style; keep its linework, palette, lighting, materials and typography treatment. This is one single illustration.'
      : '',
    seriesTitle || imageText ? textBlock : '',
    'One clear visual idea; single panel; no comic panels or split layouts.',
    seriesTitle || imageText
      ? 'Only the specified Chinese text may appear; no other words, labels, captions or watermarks.'
      : 'No text, lettering, captions, labels or watermarks anywhere.',
    ORIGINALITY_GUARD,
  ]
    .filter(Boolean)
    .join('\n')
}

/** 长度检查只提示，不静默截断；由用户决定是否精简 */
export function groupPromptWarnings(
  stylePrompt: string,
  imagePrompt: string,
  compiled: string,
  seriesTitle = '',
  imageText = '',
): string[] {
  const warnings: string[] = []
  if (stylePrompt.length > MAX_STYLE_PROMPT_CHARS) {
    warnings.push(`纯风格 Prompt ${stylePrompt.length} 字符，建议不超过 ${MAX_STYLE_PROMPT_CHARS} 字符`)
  }
  if (imagePrompt.length > MAX_IMAGE_PROMPT_CHARS) {
    warnings.push(`本段画面 Prompt ${imagePrompt.length} 字符，建议不超过 ${MAX_IMAGE_PROMPT_CHARS} 字符`)
  }
  if (seriesTitle.length > MAX_SERIES_TITLE_CHARS) {
    warnings.push(`系列标题 ${seriesTitle.length} 字，建议不超过 ${MAX_SERIES_TITLE_CHARS} 字`)
  }
  if (imageText.length > MAX_IMAGE_TEXT_CHARS) {
    warnings.push(`图上短句 ${imageText.length} 字，建议不超过 ${MAX_IMAGE_TEXT_CHARS} 字`)
  }
  if (compiled.length > MAX_GROUP_PROMPT_CHARS) {
    warnings.push(`最终生图 Prompt ${compiled.length} 字符，建议不超过 ${MAX_GROUP_PROMPT_CHARS} 字符`)
  }
  return warnings
}

export function buildGroupPlanMarkdown(project: ReverseProject, ip?: GroupPromptIp): string {
  const plan = project.groupPlan
  if (!plan) return ''
  const stylePrompt = plan.groupPrompt.trim() || project.sharedPrompt?.trim() || ''
  const lines: string[] = [
    `# ${plan.title || '组图方案'}`,
    '',
    `生成关键词：${plan.keywords || '未填写'}`,
    '',
    `图上系列标题：《${plan.imageSeriesTitle?.trim() || '未填写'}》`,
    '',
  ]

  if (ip) {
    lines.push(
      '## 原创 IP',
      '',
      `### ${ip.name}`,
      '',
      ip.brief.trim(),
      '',
      ip.appearance.trim() && `外观：${ip.appearance.trim()}`,
      ip.outfit.trim() && `服装：${ip.outfit.trim()}`,
      ip.colors.trim() && `配色：${ip.colors.trim()}`,
      ip.personality.trim() && `性格：${ip.personality.trim()}`,
      '',
      `设定表参考图：${ip.sheetBlob ? '已保存' : '未保存'}`,
      '',
    )
  } else {
    lines.push('## 原创 IP', '', '（未选择 IP）', '')
  }

  lines.push('## 纯视觉风格 Prompt', '', stylePrompt || '（未生成）', '')
  if (project.articleStyle?.trim()) {
    lines.push('### 原文文案风格', '', project.articleStyle.trim(), '')
  }
  if (project.sourceText?.trim()) {
    lines.push('### 原文转录', '', project.sourceText.trim(), '')
  }
  lines.push('## 新文章', '', plan.article.trim() || '（空）', '', '## 分段与画面', '')
  plan.sections.forEach((section, index) => {
    lines.push(
      `### ${index + 1}. ${section.title || '未命名段落'}`,
      '',
      section.text.trim(),
      '',
      `画面提示：${section.imageHint.trim() || '（空）'}`,
      '',
      `图上短句：${section.imageText.trim() || '（空）'}`,
      '',
      `英文画面 Prompt：${section.imagePrompt.trim() || '（空）'}`,
      '',
    )
  })

  lines.push('## 每段生图 Prompt', '')
  if (!ip) {
    lines.push('（未选择原创 IP，无法编译生图 Prompt）')
    return lines.join('\n')
  }
  plan.sections.forEach((section, index) => {
    const prompt = buildGroupSectionPrompt({
      stylePrompt,
      seriesTitle: plan.imageSeriesTitle ?? '',
      ip,
      section,
      index,
      total: plan.sections.length,
      useIpReference: !!ip.sheetBlob,
    })
    lines.push(
      `### ${index + 1}. ${section.title || '未命名段落'}`,
      '',
      '```text',
      prompt,
      '```',
      '',
    )
  })
  return lines.join('\n')
}

export { ORIGINALITY_GUARD }
