/** 检查器详情数据：把 draft / run 派生成可渲染的 section，保持纯函数便于测试。 */

import { formatDateTime, formatVersionStamp } from '../../../lib/date-time.ts'
import { visibleCoverLines } from '../../../lib/link/cover-brief.ts'
import {
  coverPlanOf,
  isDeliverySelected,
  planRoleLabel,
  planSourceIndexes,
  sortPlansByOutputOrder,
} from '../../../lib/link/plan-layout.ts'
import { isPlanComplete } from '../../../lib/link/plan-state.ts'
import { buildDelivery } from '../../../lib/link/preview.ts'
import { normalizeLinkUrl } from '../../../lib/link/project-key.ts'
import {
  cleanLinkSource,
  LINK_COPY_MAX_CHARS,
  LINK_CORE_TAG_COUNT,
  normalizeXhsTags,
  stripHashtags,
} from '../../../lib/link/publish-spec.ts'
import type { LinkDraft, LinkHealth, LinkImagePlan, LinkSource } from '../../../lib/link/types.ts'
import { platformLabel } from '../../../lib/link/types.ts'
import {
  CONTENT_TYPE_LABELS,
  DELIVERY_LABELS,
  type NoteCharacterRole,
  type NoteImageRole,
  type NoteTextKind,
} from '../../../lib/noteContent.ts'
import {
  hasStaleAnalysis,
  isCoverConfirmed,
  isSampleConfirmed,
  type LinkNodeRun,
  type LinkRunMap,
  needsCoverOcr,
} from './model.ts'

export type DetailTone = 'default' | 'warn' | 'danger' | 'success'

export interface DetailField {
  label: string
  value: string
  /** URL / ID / 版本 / 时间等字段等宽显示并允许断行。 */
  mono?: boolean
  /** 字段语义状态色。 */
  tone?: DetailTone
}

export interface DetailEntry {
  heading?: string
  fields: DetailField[]
  lines?: string[]
}

export interface DetailSection {
  id: string
  title: string
  meta?: string
  entries: DetailEntry[]
  collapsible?: boolean
  defaultOpen?: boolean
  /** 分区语义状态：警告、失败、校对通过等。 */
  tone?: DetailTone
}

const TEXT_KIND_LABELS: Record<NoteTextKind, string> = {
  title: '标题',
  heading: '小标题',
  bullet: '列表',
  paragraph: '段落',
  quote: '引用',
  other: '其他',
}

const IMAGE_ROLE_LABELS: Record<NoteImageRole, string> = {
  cover: '封面',
  slide: '内页',
  photo: '照片',
  screenshot: '截图',
  other: '其他',
}

const CHARACTER_ROLE_LABELS: Record<NoteCharacterRole, string> = {
  protagonist: '主角',
  supporting: '配角',
  narrator: '旁白',
}

const PLAN_STATUS_LABELS: Record<LinkImagePlan['status'], string> = {
  idle: '待生成',
  sample: '样图',
  generating: '生成中',
  done: '已生成',
  error: '失败',
}

interface FieldOptions {
  mono?: boolean
  tone?: DetailTone
}

function field(
  label: string,
  value: string | number | null | undefined,
  options: FieldOptions = {},
): DetailField | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  const item: DetailField = { label, value: text }
  if (options.mono) item.mono = true
  if (options.tone) item.tone = options.tone
  return item
}

function planStatusTone(status: LinkImagePlan['status']): DetailTone | undefined {
  if (status === 'error') return 'danger'
  if (status === 'done') return 'success'
  return undefined
}

function compact(fields: Array<DetailField | null>): DetailField[] {
  return fields.filter((item): item is DetailField => item !== null)
}

function entry(heading: string | undefined, fields: Array<DetailField | null>, lines?: string[]): DetailEntry | null {
  const items = compact(fields)
  const content = [...new Set((lines ?? []).map((line) => line.trim()).filter(Boolean))]
  if (!heading && items.length === 0 && content.length === 0) return null
  return { heading, fields: items, lines: content.length > 0 ? content : undefined }
}

function section(
  id: string,
  title: string,
  entries: Array<DetailEntry | null>,
  options: Pick<DetailSection, 'meta' | 'collapsible' | 'defaultOpen' | 'tone'> = {},
): DetailSection | null {
  const items = entries.filter((item): item is DetailEntry => item !== null)
  if (items.length === 0) return null
  return { id, title, entries: items, ...options }
}

function sections(...items: Array<DetailSection | null>): DetailSection[] {
  return items.filter((item): item is DetailSection => item !== null)
}

function truncate(value: string, maxLength: number): string {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}

function formatNumber(value: number | null): string {
  return value === null ? '—' : new Intl.NumberFormat('zh-CN').format(value)
}

function formatPercent(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`
}

function planStatusLabel(plan: LinkImagePlan): string {
  return PLAN_STATUS_LABELS[plan.status]
}

function loginPhase(draft: LinkDraft, run: LinkNodeRun | undefined): string {
  if (draft.source) return '已登录'
  if (!run) return '未开始'
  if (run.status === 'running') return run.substep === 'scan' ? '等待扫码' : '检查登录态'
  if (run.status === 'waiting') return '等待扫码'
  if (run.status === 'error') return '登录失败'
  if (run.status === 'aborted') return '已停止'
  return '未开始'
}

function healthLabel(health: LinkHealth | null): string {
  if (!health) return '检查中'
  return health.ego ? '可用' : '未安装'
}

function sourceLinkFields(source: LinkSource): Array<DetailField | null> {
  return [
    field('作者 ID', source.authorId, { mono: true }),
    field('内容 ID', source.contentId, { mono: true }),
    field('原链接', source.url, { mono: true }),
    field('解析链接', source.resolvedUrl, { mono: true }),
    field('封面', source.coverUrl, { mono: true }),
    field('视频', source.videoUrl, { mono: true }),
  ]
}

export function buildLinkDetails(draft: LinkDraft, historyCount: number): DetailSection[] {
  const source = draft.source
  const sourceTitle = source ? stripHashtags(source.title) : ''
  return sections(
    section('link-recognized', '识别结果', [
      entry(undefined, [
        field('平台', draft.platform ? platformLabel(draft.platform) : '未识别'),
        field('输入链接', draft.url || '未输入', { mono: true }),
        field('标准化', draft.url ? normalizeLinkUrl(draft.url) : '', { mono: true }),
        field('内容 ID', source?.contentId, { mono: true }),
        field('解析链接', source?.resolvedUrl, { mono: true }),
        field('已抓取', source ? `${sourceTitle || '未命名'} · ${source.author || '未知作者'}` : '否'),
      ]),
    ]),
    section(
      'link-project',
      '项目',
      [
        entry(undefined, [
          field('项目名', draft.projectName || sourceTitle || '未命名项目'),
          field('创建时间', formatDateTime(draft.createdAt), { mono: true }),
          field('最近更新', formatDateTime(draft.updatedAt), { mono: true }),
          field('历史记录', `${historyCount} 条`),
          field('内容版本', formatVersionStamp(draft.contentVersion), { mono: true }),
        ]),
      ],
      { collapsible: true, defaultOpen: true },
    ),
  )
}

export function buildLoginDetails(draft: LinkDraft, run: LinkRunMap, health: LinkHealth | null): DetailSection[] {
  const loginRun = run.login
  return sections(
    section('login-env', '登录环境', [
      entry(undefined, [
        field('平台', draft.platform ? platformLabel(draft.platform) : '未识别'),
        field('ego-browser', healthLabel(health)),
        field('支持平台', health?.platforms.map((platform) => platformLabel(platform)).join('、')),
        field('当前阶段', loginPhase(draft, loginRun)),
        field('最后消息', loginRun?.detail || loginRun?.error),
      ]),
    ]),
  )
}

export function buildContentDetails(draft: LinkDraft): DetailSection[] {
  const source = draft.source
  if (!source) return []
  return sections(
    section('content-tech', '链接与技术信息', [entry(undefined, sourceLinkFields(source))], {
      collapsible: true,
      defaultOpen: false,
    }),
    source.caption
      ? section(
          'content-caption',
          '正文全文',
          [entry(undefined, [field('字数', `${source.caption.length} 字`)], [source.caption])],
          { collapsible: true, defaultOpen: false },
        )
      : null,
    source.imageUrls.length > 0
      ? section(
          'content-images',
          '配图清单',
          [
            entry(
              undefined,
              [field('数量', `${source.imageUrls.length} 张`)],
              source.imageUrls.map((url, index) => `第 ${index + 1} 张：${url}`),
            ),
          ],
          { collapsible: true, defaultOpen: false },
        )
      : null,
    draft.warnings.length > 0
      ? section('content-warnings', '抓取警告', [entry(undefined, [], draft.warnings)], { tone: 'warn' })
      : null,
  )
}

export function buildCleanDetails(draft: LinkDraft): DetailSection[] {
  const source = draft.source
  if (!source) return []
  const cleaned = cleanLinkSource({ title: source.title, caption: source.caption, tags: source.tags })
  const tags = cleaned.tags
  return sections(
    section('clean-stats', '互动数据', [
      entry(undefined, [
        field('点赞', formatNumber(source.stats.likes)),
        field('收藏', formatNumber(source.stats.collects)),
        field('评论', formatNumber(source.stats.comments)),
        field('分享', formatNumber(source.stats.shares)),
      ]),
    ]),
    section('clean-archive', '归档结果', [
      entry(undefined, [
        field('配图', `${source.imageUrls.length} 张`),
        field('标签', `${tags.length} 个`),
        field('封面', source.coverUrl ? '已设置' : '未设置'),
        field('正文', cleaned.caption ? `${cleaned.caption.length} 字` : '无'),
        field('视频', source.videoUrl ? '有' : '无'),
      ]),
    ]),
    tags.length > 0
      ? section('clean-tags', '标签', [
          entry(
            undefined,
            [],
            tags.map((tag) => `#${tag}`),
          ),
        ])
      : null,
    source.imageUrls.length > 0
      ? section(
          'clean-images',
          '配图清单',
          [
            entry(
              undefined,
              [field('数量', `${source.imageUrls.length} 张`)],
              source.imageUrls.map((url, index) => `第 ${index + 1} 张：${url}`),
            ),
          ],
          { collapsible: true, defaultOpen: false },
        )
      : null,
    draft.warnings.length > 0
      ? section('clean-warnings', '警告', [entry(undefined, [], draft.warnings)], { tone: 'warn' })
      : null,
  )
}

export function buildVisionDetails(draft: LinkDraft): DetailSection[] {
  const content = draft.noteContent
  if (!content) return []
  const quality = content.quality
  return sections(
    section('vision-summary', '解析概览', [
      entry(undefined, [
        field('图片', `${content.images.length} 张`),
        field('文案', `${content.segments.length} 段`),
        field('角色', `${content.characters.length} 个`),
        field('字数', quality.chars),
        field('句子', quality.sentences),
        field('OCR 覆盖', formatPercent(quality.ocrCoverage)),
        field('可用性', quality.usable ? '可用' : '偏少', { tone: quality.usable ? 'success' : 'warn' }),
        field('OCR 版本', formatVersionStamp(draft.noteVisionVersion), { mono: true }),
      ]),
    ]),
    section(
      'vision-images',
      '逐图明细',
      content.images.map((image) =>
        entry(
          `第 ${image.index + 1} 张`,
          [
            field('角色', IMAGE_ROLE_LABELS[image.role]),
            field('置信度', formatPercent(image.confidence), { tone: image.confidence < 0.5 ? 'warn' : undefined }),
            field('文字块', `${image.textBlocks.length} 块`),
            field('描述', truncate(image.description, 120)),
            field('画风', truncate(image.style, 80)),
            field('道具', truncate(image.props.join('、'), 80)),
            field(
              '人物',
              truncate(
                image.characters
                  .map((character) => `${character.name}（${CHARACTER_ROLE_LABELS[character.role]}）`)
                  .join('、'),
                100,
              ),
            ),
          ],
          image.textBlocks.map((block) => `[${TEXT_KIND_LABELS[block.type]}] ${truncate(block.text, 160)}`),
        ),
      ),
      { collapsible: true, defaultOpen: true },
    ),
    section(
      'vision-segments',
      '文案段落',
      content.segments.map((segment) =>
        entry(
          `#${segment.id}`,
          [
            field('类型', TEXT_KIND_LABELS[segment.kind]),
            field('来源', segment.source),
            field('选中', segment.selected ? '是' : '否'),
          ],
          [truncate(segment.text, 220)],
        ),
      ),
      { collapsible: true, defaultOpen: false },
    ),
    section(
      'vision-characters',
      '角色',
      content.characters.map((character) =>
        entry(character.name || '未命名角色', [
          field('定位', CHARACTER_ROLE_LABELS[character.role]),
          field('描述', truncate(character.description, 140)),
          field('画风', truncate(character.style, 80)),
          field('参考图', `${character.referenceImageIds.length} 张`),
        ]),
      ),
      { collapsible: true, defaultOpen: false },
    ),
    draft.imagePlan.length > 0
      ? section(
          'vision-plan',
          '画面计划',
          draft.imagePlan.map((plan) =>
            entry(
              planRoleLabel(plan),
              [field('状态', planStatusLabel(plan)), field('画面', truncate(plan.illustration, 140) || '未整理')],
              plan.textLines,
            ),
          ),
          { collapsible: true, defaultOpen: false },
        )
      : null,
    quality.warnings.length > 0
      ? section('vision-warnings', '质量警告', [entry(undefined, [], quality.warnings)], { tone: 'warn' })
      : null,
  )
}

export function buildAnalyzeDetails(draft: LinkDraft): DetailSection[] {
  const analysis = draft.analysis
  const structure = draft.noteContent?.structure
  const content = draft.noteContent
  return sections(
    analysis
      ? section('analyze-meta', '分析元信息', [
          entry(undefined, [
            field('来源', analysis.source === 'llm' ? '模型分析' : '规则分析'),
            field('模型', analysis.model),
            field('时间', formatDateTime(analysis.createdAt), { mono: true }),
            field('分析版本', formatVersionStamp(draft.analysisVersion), { mono: true }),
            field('内容版本', formatVersionStamp(draft.contentVersion), { mono: true }),
            field('状态', hasStaleAnalysis(draft) ? '已过期' : '与内容一致', {
              tone: hasStaleAnalysis(draft) ? 'warn' : 'success',
            }),
          ]),
        ])
      : null,
    structure
      ? section('analyze-structure', '内容结构', [
          entry(undefined, [
            field('类型', CONTENT_TYPE_LABELS[structure.contentType]),
            field('交付建议', DELIVERY_LABELS[structure.delivery.recommended]),
            field('预计页数', structure.delivery.estimatedPages),
            field('章节', `${structure.sections.length} 节`),
            field('要点', `${structure.keyPoints.length} 条`),
            field('金句', `${structure.quotes.length} 条`),
            field('CTA', truncate(structure.cta, 120)),
          ]),
          ...structure.sections.map((item) =>
            entry(item.title, [
              field('段落', `${item.segmentIds.length} 段`),
              field('图片', `${item.imageIds.length} 张`),
            ]),
          ),
          structure.keyPoints.length > 0 ? entry('要点', [], structure.keyPoints) : null,
          structure.quotes.length > 0 ? entry('金句', [], structure.quotes) : null,
        ])
      : null,
    content
      ? section(
          'analyze-input',
          '分析依据',
          [
            entry(undefined, [
              field('正文', content.caption.cleaned ? `${content.caption.cleaned.length} 字` : '无'),
              field('OCR 段落', `${content.segments.length} 段`),
              field('OCR 覆盖', formatPercent(content.quality.ocrCoverage)),
              field('角色', `${content.characters.length} 个`),
            ]),
          ],
          { collapsible: true, defaultOpen: true },
        )
      : null,
    draft.warnings.length > 0
      ? section('analyze-warnings', '回退与警告', [entry(undefined, [], draft.warnings)], { tone: 'warn' })
      : null,
  )
}

export function buildCoverDetails(draft: LinkDraft): DetailSection[] {
  const brief = draft.coverBrief
  const detection = draft.coverDetection
  const mode = detection?.mode ?? 'extra-cover'
  const sourceTitle = stripHashtags(draft.source?.title ?? '')
  const briefTags = normalizeXhsTags(brief?.tags ?? []).slice(0, LINK_CORE_TAG_COUNT)
  const coverLine = stripHashtags(brief?.coverLine ?? '')
  const coverLines = visibleCoverLines(brief)
    .map((line) => ({ ...line, text: stripHashtags(line.text) }))
    .filter((line) => line.text)
  const briefCaption = (brief?.caption ?? []).map(stripHashtags).filter(Boolean)
  return sections(
    section(
      'cover-status',
      '封面状态',
      [
        entry(undefined, [
          field('封面来源', mode === 'first-image-cover' ? '首图是独立封面' : '保留全部原图，额外生成封面'),
          field('封面版式', draft.coverLayout === 'two-panel' ? '上下双格' : '独立封面'),
          field(
            '判断来源',
            detection
              ? detection.source === 'manual'
                ? detection.reason.startsWith('手动设置：')
                  ? truncate(detection.reason, 100)
                  : `手动：${truncate(detection.reason, 100)}`
                : `自动：${truncate(detection.reason, 100)}`
              : '待判断',
          ),
          field('标题数', brief ? `${brief.titles.length} 条` : '未生成'),
          field('状态', isCoverConfirmed(draft) ? '已确认' : brief ? '待选标题' : '等待生成', {
            tone: isCoverConfirmed(draft) ? 'success' : undefined,
          }),
          field('建议版本', draft.coverVersion, { mono: true }),
          field('确认版本', draft.confirmedCoverVersion, { mono: true }),
          field('署名', draft.generationConfig.signature || '不署名'),
        ]),
      ],
      isCoverConfirmed(draft) ? { tone: 'success' } : {},
    ),
    brief
      ? section('cover-titles', '标题候选', [
          ...brief.titles.map((title, index) =>
            entry(
              index === brief.selectedTitle ? `候选 ${index + 1}（已选）` : `候选 ${index + 1}`,
              [],
              [stripHashtags(title)],
            ),
          ),
          entry(
            brief.selectedTitle === null ? '不选标题（已选）' : '不选标题',
            [],
            [sourceTitle ? `沿用原标题：${sourceTitle}` : '沿用原标题'],
          ),
        ])
      : null,
    brief
      ? section('cover-copy', '封面文案', [
          entry(undefined, [
            field('封面主文案', truncate(coverLine, 60)),
            field('主视觉', truncate(brief.coverVisual, 120)),
            field('正文字数', briefCaption.join('').length),
            field('原封面行', `${draft.coverSource?.lines.length ?? 0} 行`),
            field(
              '封面识别',
              !draft.source?.coverUrl
                ? '无原封面'
                : draft.coverSource?.ocrVersion === draft.contentVersion
                  ? '已单独识别'
                  : needsCoverOcr(draft)
                    ? '待单独识别'
                    : mode === 'extra-cover' && draft.source.imageUrls.includes(draft.source.coverUrl)
                      ? '无独立封面'
                      : '随配图解析',
            ),
          ]),
          entry(
            '封面文字（从上到下）',
            [],
            coverLines.length > 0
              ? coverLines.map(
                  (line) => `${line.role === 'title' ? '主' : line.role === 'badge' ? '期' : '副'}｜${line.text}`,
                )
              : ['无'],
          ),
          entry('原封面文字（已备份）', [], draft.coverSource?.lines.length ? draft.coverSource.lines : ['无']),
          entry('正文首句', [], [stripHashtags(brief.hook) || '无']),
          entry('自动正文', [], briefCaption.length > 0 ? briefCaption : ['无']),
          entry('结尾引导', [], [stripHashtags(brief.cta) || '无']),
          entry('发布标签', [], briefTags.length > 0 ? briefTags.map((tag) => `#${tag}`) : ['无']),
        ])
      : null,
  )
}

export function buildReviewDetails(draft: LinkDraft): DetailSection[] {
  const content = draft.noteContent
  const selected = content?.segments.filter((segment) => segment.selected) ?? []
  const delivery = buildDelivery(draft)
  return sections(
    section(
      'review-segments',
      '待确认段落',
      selected.length > 0
        ? selected.map((segment) =>
            entry(`#${segment.id} · ${TEXT_KIND_LABELS[segment.kind]}`, [], [truncate(segment.text, 220)]),
          )
        : [entry(undefined, [field('选中', '0 段')], ['未选择任何段落，交付会回退到原始正文。'])],
      { collapsible: true, defaultOpen: true },
    ),
    section('review-delivery', '交付预览', [
      entry(undefined, [
        field('标题', delivery.title),
        field('段落', `${selected.length} 段`),
        field('标签', `${delivery.tags.length} 个`),
        field('摘要', draft.analysis?.summary ? '已有' : '无'),
        field('观察', `${draft.analysis?.insights.length ?? 0} 条`),
      ]),
    ]),
    content
      ? section(
          'review-quality',
          '内容质量',
          [
            entry(undefined, [
              field('字数', content.quality.chars),
              field('句子', content.quality.sentences),
              field('OCR 覆盖', formatPercent(content.quality.ocrCoverage)),
              field('可用性', content.quality.usable ? '可用' : '偏少'),
            ]),
          ],
          { collapsible: true, defaultOpen: false },
        )
      : null,
    section(
      'review-version',
      '确认状态',
      [
        entry(undefined, [
          field('确认版本', formatVersionStamp(draft.confirmedVersion) || '未确认', { mono: true }),
          field('分析版本', formatVersionStamp(draft.analysisVersion), { mono: true }),
          field('内容版本', formatVersionStamp(draft.contentVersion), { mono: true }),
          field('状态', draft.confirmedVersion ? (hasStaleAnalysis(draft) ? '已过期' : '已确认') : '待确认', {
            tone: draft.confirmedVersion ? (hasStaleAnalysis(draft) ? 'warn' : 'success') : undefined,
          }),
        ]),
      ],
      draft.confirmedVersion ? { tone: hasStaleAnalysis(draft) ? 'warn' : 'success' } : {},
    ),
  )
}

function contentLayoutLabel(layout: LinkDraft['contentLayout']): string {
  return layout === 'single' ? '只用单格' : layout === 'double' ? '上下双格' : '跟随解析'
}

function planStructureLines(structure: LinkImagePlan['structure']): string[] {
  if (!structure) return []
  return [
    `版式：${structure.layout}（${structure.panelCount} 格）`,
    `文字位置：${structure.textPlacement}`,
    ...structure.panels.map((panel) => {
      const refs =
        panel.textLineIndexes.length > 0
          ? panel.textLineIndexes.map((index) => `文字 ${index + 1}`).join('、')
          : '无文字'
      return `${panel.position}：${panel.content}（${refs}）`
    }),
  ]
}

export function buildPlanDetails(draft: LinkDraft): DetailSection[] {
  const plans = sortPlansByOutputOrder(draft.imagePlan)
  const first = coverPlanOf(plans) ?? plans[0]
  if (!first) return []
  return sections(
    section(
      'sample-plan',
      '画面计划',
      [
        entry(
          planRoleLabel(first),
          [
            field('状态', planStatusLabel(first), { tone: planStatusTone(first.status) }),
            field('图片 ID', first.imageId || '未生成', { mono: true }),
            field(
              '原图',
              first.sourceIndex === null
                ? first.role === 'cover'
                  ? '无原图（按封面文案生成）'
                  : '无原图（按原文金句生成）'
                : first.sourceUrl,
              { mono: true },
            ),
          ],
          [
            first.illustration ? `画面：${first.illustration}` : '画面：未整理',
            ...planStructureLines(first.structure),
            ...first.textLines.map((line, index) => `文字 ${index + 1}：${line}`),
          ],
        ),
      ],
      { collapsible: true, defaultOpen: true },
    ),
    section(
      'sample-config',
      '生成配置',
      [
        entry(undefined, [
          field('发布规格', '小红书 3:4（1080×1440）'),
          field('生成尺寸', draft.generationConfig.size, { mono: true }),
          field('内容卡版式', contentLayoutLabel(draft.contentLayout)),
          field('样图版本', draft.sampleVersion, { mono: true }),
          field('已确认', isSampleConfirmed(draft) ? '是' : '否', {
            tone: isSampleConfirmed(draft) ? 'success' : undefined,
          }),
        ]),
      ],
      { collapsible: true, defaultOpen: false },
    ),
  )
}

export function buildSampleCheckDetails(draft: LinkDraft): DetailSection[] {
  const check = draft.sampleCheck
  if (!check) return []
  const tone: DetailTone = check.matched ? 'success' : 'warn'
  return sections(
    section(
      'sample-check',
      '文字校对',
      [
        entry(
          undefined,
          [
            field('结果', check.matched ? '通过' : '需检查', { tone }),
            field('缺失', `${check.missing.length} 行`, { tone: check.missing.length > 0 ? 'warn' : undefined }),
            field('多余', `${check.extra.length} 行`, { tone: check.extra.length > 0 ? 'warn' : undefined }),
            field('错误', `${check.mismatched.length} 处`, {
              tone: check.mismatched.length > 0 ? 'warn' : undefined,
            }),
          ],
          [
            ...check.missing.map((line) => `缺：${line}`),
            ...check.extra.map((line) => `多：${line}`),
            ...check.mismatched.map((item) => `错：${item.expected} → ${item.actual}`),
          ],
        ),
      ],
      { collapsible: true, defaultOpen: !check.matched, tone },
    ),
  )
}

export function buildBatchDetails(draft: LinkDraft): DetailSection[] {
  const plans = sortPlansByOutputOrder(draft.imagePlan)
  if (plans.length === 0) return []
  const missing = plans
    .filter((plan) => plan.role === 'page' && isDeliverySelected(plan) && !isPlanComplete(plan))
    .map((plan) => planRoleLabel(plan))
  return sections(
    section(
      'batch-status',
      '逐张状态',
      plans.map((plan) =>
        entry(planRoleLabel(plan), [
          field('状态', `${planStatusLabel(plan)}${plan.status === 'idle' && plan.stopped ? '（已停止）' : ''}`, {
            tone: planStatusTone(plan.status),
          }),
          ...(plan.error ? [field('失败原因', truncate(plan.error, 160), { tone: 'danger' })] : []),
          field('图片 ID', plan.imageId || '未生成', { mono: true }),
          field('文字行', `${plan.textLines.length} 行`),
          field(
            '原图',
            planSourceIndexes(plan).length > 0
              ? `原图 ${planSourceIndexes(plan)
                  .map((index) => index + 1)
                  .join('/')}`
              : plan.sourceIndex === null
                ? plan.role === 'cover'
                  ? '无原图（按封面文案生成）'
                  : '无原图（按原文金句生成）'
                : plan.sourceUrl,
            { mono: true },
          ),
        ]),
      ),
      {
        collapsible: true,
        defaultOpen: true,
        tone: plans.some((plan) => plan.status === 'error') ? 'danger' : undefined,
      },
    ),
    section(
      'batch-plans',
      '画面计划',
      plans.map((plan) => {
        const sourceIndexes = planSourceIndexes(plan)
        const panelCount = plan.structure?.panels.length ?? 0
        const originalLabel =
          sourceIndexes.length > 0
            ? `原图 ${sourceIndexes.map((index) => index + 1).join('/')}`
            : plan.sourceIndex === null
              ? plan.role === 'cover'
                ? '无原图（按封面文案生成）'
                : '无原图（按原文金句生成）'
              : plan.sourceUrl
        return entry(
          planRoleLabel(plan),
          [
            field('画面', truncate(plan.illustration, 140) || '未整理'),
            ...(panelCount > 0 ? [field('分格', `${panelCount} 格`)] : []),
            field('原图', originalLabel, { mono: true }),
          ],
          [...planStructureLines(plan.structure), ...plan.textLines],
        )
      }),
      { collapsible: true, defaultOpen: false },
    ),
    missing.length > 0
      ? section('batch-missing', '缺失', [entry(undefined, [field('序号', missing.join('、'))])], { tone: 'warn' })
      : null,
  )
}

export function buildDeliveryDetails(draft: LinkDraft): DetailSection[] {
  const delivery = buildDelivery(draft)
  const generated = delivery.images.filter((image) => image.generated)
  const missing = delivery.images.filter((image) => !image.generated)
  const publishTone: DetailTone =
    delivery.publish.errors.length > 0 ? 'danger' : delivery.publish.warnings.length > 0 ? 'warn' : 'success'
  const summaryTone: DetailTone =
    delivery.publish.errors.length > 0
      ? 'danger'
      : delivery.publish.warnings.length > 0 || missing.length > 0
        ? 'warn'
        : 'success'
  return sections(
    section(
      'preview-summary',
      '交付概览',
      [
        entry(undefined, [
          field('标题', delivery.publish.title || delivery.title),
          field('标题字数', `${delivery.publish.counts.title}/20`, { mono: true }),
          field('正文字数', `${delivery.publish.counts.bodyWithTags}/${LINK_COPY_MAX_CHARS}`, { mono: true }),
          field('话题标签', `${delivery.publish.counts.tags}/${LINK_CORE_TAG_COUNT}`, { mono: true }),
          field(
            '发布校验',
            delivery.publish.errors.length > 0
              ? `错误 ${delivery.publish.errors.length} 项`
              : delivery.publish.warnings.length > 0
                ? `${delivery.publish.warnings.length} 条提示`
                : '通过',
            { tone: publishTone },
          ),
          field('作者', delivery.author),
          field('平台', delivery.platform),
          field('段落', `${delivery.paragraphs.length} 段`),
          field('标签', `${delivery.tags.length} 个`),
          field('摘要', delivery.summary ? '已有' : '无'),
          field('观察', `${delivery.insights.length} 条`),
          field('生成图', `${generated.length} 张`),
          field('缺图', `${missing.length} 张`, { tone: missing.length > 0 ? 'warn' : undefined }),
        ]),
      ],
      { tone: summaryTone },
    ),
    section(
      'preview-images',
      '图片清单',
      delivery.images.map((image) =>
        entry(image.label, [
          field('原图', image.sourceUrl || '无', { mono: true }),
          ...(image.layout ? [field('版式', image.layout)] : []),
          ...(image.sourceIndexes && image.sourceIndexes.length > 1
            ? [field('原图来源', image.sourceIndexes.map((index) => `原图 ${index + 1}`).join('、'))]
            : []),
          ...(image.panels && image.panels.length > 0 ? [field('分格', `${image.panels.length} 格`)] : []),
          field('生成图', image.generated || '未生成', { mono: true }),
        ]),
      ),
      { collapsible: true, defaultOpen: false },
    ),
    section('preview-version', '版本', [
      entry(undefined, [
        field('预览时间', formatDateTime(draft.previewedAt), { mono: true }),
        field('内容版本', formatVersionStamp(draft.contentVersion), { mono: true }),
        field('分析版本', formatVersionStamp(draft.analysisVersion), { mono: true }),
        field('确认版本', formatVersionStamp(draft.confirmedVersion), { mono: true }),
      ]),
    ]),
    delivery.warnings.length > 0
      ? section('preview-warnings', '警告', [entry(undefined, [], delivery.warnings)], { tone: 'warn' })
      : null,
  )
}
