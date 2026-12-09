/** 完成节点的信息汇总：把草稿里除图片外的内容整理成分区，并生成可复制的格式化文本。 */

import {
  BEAT_PURPOSES,
  type ComicDraft,
  type ComicPanelDraft,
  isQaConfirmed,
  normalizeNoteTags,
  TITLE_FONT_OPTIONS,
} from '../../../lib/comic.ts'
import { checkPublish } from '../publishQa.ts'

export interface DoneInfoField {
  label: string
  value: string
}

export interface DoneInfoEntry {
  /** 条目小标题，例如“第 1 页 · 上格”；没有时直接渲染字段。 */
  heading: string | null
  fields: DoneInfoField[]
  /** 不带字段名的整段文本，例如长文正文。 */
  paragraphs: string[]
}

export interface DoneInfoSection {
  id: string
  title: string
  entries: DoneInfoEntry[]
}

export interface ComicDoneInfo {
  sections: DoneInfoSection[]
  /** 与分区一致的全量纯文本，用于“复制全部”。 */
  text: string
}

const QUALITY_LABEL: Record<ComicDraft['quality'], string> = {
  auto: '自动',
  low: '低',
  medium: '中',
  high: '高',
}

const CONSISTENCY_LABEL: Record<ComicDraft['imageOptions']['consistency']['mode'], string> = {
  off: '关闭',
  score: '评分检查',
  'auto-retry': '自动重试',
}

const QA_STATUS_LABEL = {
  passed: '通过',
  warn: '提醒',
  failed: '未通过',
} as const

const SLOT_LABEL = ['上格', '下格'] as const

function field(label: string, value: string | null | undefined): DoneInfoField | null {
  const text = value?.trim()
  return text ? { label, value: text } : null
}

function compact(fields: Array<DoneInfoField | null>): DoneInfoField[] {
  return fields.filter((item): item is DoneInfoField => item !== null)
}

function entry(heading: string | null, fields: Array<DoneInfoField | null>): DoneInfoEntry | null {
  const items = compact(fields)
  if (!heading && items.length === 0) return null
  return { heading, fields: items, paragraphs: [] }
}

function section(id: string, title: string, entries: Array<DoneInfoEntry | null>): DoneInfoSection | null {
  const items = entries.filter((item): item is DoneInfoEntry => item !== null)
  return items.length > 0 ? { id, title, entries: items } : null
}

function formatTime(timestamp: number | null): string | null {
  return timestamp ? new Date(timestamp).toLocaleString('zh-CN', { hour12: false }) : null
}

function tagText(tags: string[]): string {
  return tags
    .map((tag) => tag.trim().replace(/^#+/, ''))
    .filter(Boolean)
    .map((tag) => `#${tag}`)
    .join(' ')
}

function titleFontLabel(draft: ComicDraft): string {
  const option = TITLE_FONT_OPTIONS.find((item) => item.value === draft.titleFont.family)
  const label = option?.label ?? '站酷快乐体'
  if (draft.titleFont.family === 'custom' && draft.titleFont.customName?.trim()) {
    return `${label}（${draft.titleFont.customName.trim()}）`
  }
  return label
}

function castName(panel: ComicPanelDraft, draft: ComicDraft): string {
  const names = panel.castIds
    .map((id) => draft.cast.find((member) => member.id === id)?.name.trim())
    .filter((name): name is string => Boolean(name))
  return names.length > 0 ? names.join('、') : '全部角色'
}

function basicSection(draft: ComicDraft, projectName: string): DoneInfoSection | null {
  const options = draft.imageOptions
  return section('basic', '基本信息', [
    entry(null, [
      field('项目', projectName || '未命名项目'),
      field('画风', draft.style),
      field('页数', `${draft.pages.length} 页 · ${draft.pages.length * 2} 格`),
      field('质量', QUALITY_LABEL[draft.quality]),
      field('候选数', `每次 ${draft.candidateCount} 张`),
      field('标题字体', titleFontLabel(draft)),
    ]),
    entry('生成设置', [
      field('种子', options.seedMode === 'fixed' ? `固定 ${options.seed ?? '未指定'}` : '随机'),
      field(
        '一致性',
        `${CONSISTENCY_LABEL[options.consistency.mode]}（阈值 ${options.consistency.threshold}，最多重试 ${options.consistency.maxRetries} 次）`,
      ),
      field('负向提示词', options.negativePrompt),
    ]),
  ])
}

function distributionSection(draft: ComicDraft): DoneInfoSection | null {
  const distribution = draft.distribution
  if (!distribution) return null
  return section('distribution', '分发设置', [
    entry(null, [
      field('账号定位', distribution.persona),
      field('目标人群', distribution.audience),
      field('目标搜索词', distribution.searchTerms.join('、')),
      field('互动问题', distribution.interactionPrompt),
    ]),
  ])
}

function castSection(draft: ComicDraft): DoneInfoSection | null {
  return section(
    'cast',
    '角色组',
    draft.cast.map((member, index) =>
      entry(`${index + 1}. ${member.name || '未命名角色'}`, [
        field('描述', member.description),
        field('角色卡', member.cardId ? '已关联' : '未关联'),
        field('参考图', member.referenceIds.length > 0 ? `${member.referenceIds.length} 张` : null),
      ]),
    ),
  )
}

function sourceSection(draft: ComicDraft): DoneInfoSection | null {
  const note = draft.note
  const noteEntry = note
    ? {
        heading: '原笔记',
        fields: compact([field('标题', note.title), field('标签', tagText(note.tags)), field('描述', note.desc)]),
        paragraphs: [],
      }
    : null

  const source = draft.script.source.trim()
  const sourceEntry: DoneInfoEntry | null = source ? { heading: '正文 / 文案', fields: [], paragraphs: [source] } : null

  return section('source', '来源', [noteEntry, sourceEntry])
}

function briefSection(draft: ComicDraft): DoneInfoSection | null {
  const brief = draft.script.brief
  if (!brief) return null
  const distribution = brief.distribution
  return section('brief', '内容简报', [
    entry(null, [
      field('核心观点', brief.claim),
      field('目标读者', brief.audience),
      field('情绪', brief.emotion),
      field('行动', brief.action),
      field('关键词', brief.keywords.join('、')),
      field('人群词', distribution?.audienceKeywords.join('、')),
      field('场景词', distribution?.sceneKeywords.join('、')),
      field('品类词', distribution?.categoryKeywords.join('、')),
      field('争议点', distribution?.tension),
      field('互动问题', distribution?.interactionQuestion),
    ]),
  ])
}

function beatsSection(draft: ComicDraft): DoneInfoSection | null {
  return section(
    'beats',
    '情绪曲线',
    draft.script.beats.map((beat, index) => {
      const purpose = BEAT_PURPOSES.find((item) => item.value === beat.purpose)?.label ?? beat.purpose
      return entry(`${index + 1}. ${purpose}`, [field('摘要', beat.summary), field('情绪', beat.emotion)])
    }),
  )
}

function pagePlanSection(draft: ComicDraft): DoneInfoSection | null {
  const beatLabels = new Map<string, string>(
    draft.script.beats.map((beat, index) => [beat.id, `${index + 1}. ${beat.summary}`]),
  )
  return section(
    'pagePlan',
    '页面规划',
    draft.script.pagePlan.map((page, index) => {
      const related = page.beatIds.map((id) => beatLabels.get(id)).filter((label): label is string => Boolean(label))
      return entry(`${index + 1}. ${page.title || '未命名页面'}`, [
        field('目标', page.goal),
        field('关联转折', related.join('；')),
      ])
    }),
  )
}

function storyboardSection(draft: ComicDraft): DoneInfoSection | null {
  const entries = draft.script.storyboard.flatMap((page, pageIndex) =>
    page.panels.map((panel, slot) =>
      entry(`第 ${pageIndex + 1} 页 · ${SLOT_LABEL[slot] ?? `第 ${slot + 1} 格`}`, [
        field('标题', panel.headline),
        field('场景', panel.scene),
        field('动作', panel.action),
        field('表情', panel.expression),
        field('景别', panel.shot),
        field('构图', panel.composition),
        field('道具', panel.props),
      ]),
    ),
  )
  return section('storyboard', '分镜与表演', entries)
}

function pagesSection(draft: ComicDraft): DoneInfoSection | null {
  const entries = draft.pages.flatMap((page, pageIndex) =>
    page.panels.map((panel, slot) =>
      entry(`第 ${pageIndex + 1} 页 · ${SLOT_LABEL[slot] ?? `第 ${slot + 1} 格`}`, [
        field('画面标题', panel.title),
        field('场景', panel.scene),
        field('动作', panel.action),
        field('表情', panel.expression),
        field('景别', panel.shot),
        field('构图', panel.composition),
        field('道具', panel.props),
        field('出场角色', castName(panel, draft)),
        field('额外参考图', panel.referenceIds.length > 0 ? `${panel.referenceIds.length} 张` : null),
        field('提示词覆盖', panel.promptOverride),
        field('已选图', panel.selectedImageId ? '是' : '否'),
      ]),
    ),
  )
  return section('pages', '内页与生图配置', entries)
}

function publishSection(draft: ComicDraft): DoneInfoSection | null {
  const tags = normalizeNoteTags(draft.publish.tags)
  if (!draft.publish.title.trim() && !draft.publish.caption.trim() && tags.length === 0) return null
  return section('publish', '发布文案', [
    entry(null, [
      field('标题', draft.publish.title),
      field('正文', draft.publish.caption),
      field('标签', tagText(tags)),
      field('封面', draft.publish.coverImageId ? '已生成' : '未生成'),
    ]),
  ])
}

function qaSection(draft: ComicDraft): DoneInfoSection | null {
  const qa = checkPublish(draft, { manualConfirmed: isQaConfirmed(draft) })
  const checks = qa.checks.map((item) =>
    entry(item.label, [field('状态', QA_STATUS_LABEL[item.status]), field('说明', item.detail)]),
  )
  const status = entry('发布状态', [
    field('发布检查', qa.passed ? '通过' : `${qa.blockers.length} 个阻断`),
    field('提醒', qa.warnings.length > 0 ? `${qa.warnings.length} 项` : null),
    field('人工确认', formatTime(draft.publish.qaConfirmedAt)),
    field('最近导出', formatTime(draft.publish.exportedAt)),
  ])
  return section('qa', '发布检查与状态', [status, ...checks])
}

export interface PublishClipboard {
  title: string
  caption: string
  /** 已带 # 前缀、空格分隔，可直接粘贴到小红书 */
  tags: string
  /** 正文加标签，适合直接粘贴进小红书正文框 */
  captionWithTags: string
  /** 标题、正文、标签按发布顺序拼接 */
  combined: string
}

/** 发布用的纯文本；不带字段名，复制后可以直接粘贴。 */
export function buildPublishClipboard(draft: ComicDraft): PublishClipboard {
  const title = draft.publish.title.trim()
  const caption = draft.publish.caption.trim()
  const tags = tagText(normalizeNoteTags(draft.publish.tags))
  return {
    title,
    caption,
    tags,
    captionWithTags: [caption, tags].filter(Boolean).join('\n\n'),
    combined: [title, caption, tags].filter(Boolean).join('\n\n'),
  }
}

export function buildComicDoneInfo(draft: ComicDraft, projectName: string): ComicDoneInfo {
  const sections = [
    basicSection(draft, projectName),
    distributionSection(draft),
    castSection(draft),
    sourceSection(draft),
    briefSection(draft),
    beatsSection(draft),
    pagePlanSection(draft),
    storyboardSection(draft),
    pagesSection(draft),
    publishSection(draft),
    qaSection(draft),
  ].filter((item): item is DoneInfoSection => item !== null)

  return { sections, text: renderDoneInfoText(sections, projectName) }
}

export function renderDoneInfoSection(section: DoneInfoSection): string {
  const lines = [`## ${section.title}`]
  for (const item of section.entries) {
    if (item.heading) lines.push(`### ${item.heading}`)
    for (const itemField of item.fields) {
      lines.push(`- ${itemField.label}：${itemField.value.replace(/\n/g, '\n  ')}`)
    }
    for (const paragraph of item.paragraphs) lines.push(paragraph)
  }
  return lines.join('\n')
}

export function renderDoneInfoText(sections: DoneInfoSection[], projectName: string): string {
  return [`# 漫画项目：${projectName || '未命名项目'}`, ...sections.map(renderDoneInfoSection)].join('\n\n')
}
