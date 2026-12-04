/**
 * QA 自动检查：剧本、页面、画面、文字溢出、授权、标题和标签。
 * 高严重级别失败会阻止导出；人工自检项保留在同一个 QARecord 里。
 */

import { M1_PANELS_PER_PAGE, MAX_CAPTION_LENGTH, MAX_TAGS, MAX_TITLE_LENGTH } from '../constants.ts'
import { findOverflowBlocks } from '../render/layout.ts'
import type {
  AssetLicense,
  ContentPage,
  ContentPost,
  QACategory,
  QACheck,
  QACheckStatus,
  QARecord,
  QASeverity,
  Template,
  TextRole,
} from '../types.ts'

export interface QaAssetRef {
  id: string
  license: AssetLicense
}

export interface AutoCheckInput {
  post: ContentPost
  page?: ContentPage | null
  template?: Template | null
  /** 已载入的图片地址；传了空对象表示“图都没载入”，不传表示不检查可载入性 */
  imageUrls?: Record<string, string | null | undefined>
  assets?: QaAssetRef[]
  existing?: QARecord | null
  now?: number
  id?: string
}

interface ManualCheckDef {
  id: string
  label: string
  category: QACategory
  severity: QASeverity
}

export const DEFAULT_MANUAL_CHECKS: ManualCheckDef[] = [
  {
    id: 'manual-ip-consistency',
    label: 'IP 形象与角色卡一致',
    category: 'visual',
    severity: 'medium',
  },
  {
    id: 'manual-platform-copyright',
    label: '无未授权品牌、商标或他人作品露出',
    category: 'license',
    severity: 'high',
  },
  {
    id: 'manual-platform-compliance',
    label: '文案、标签和画面符合发布平台规范',
    category: 'platform',
    severity: 'medium',
  },
]

const SCRIPT_LABELS: Array<{ key: keyof ContentPost['script']; label: string }> = [
  { key: 'hook', label: '钩子' },
  { key: 'body', label: '展开' },
  { key: 'turn', label: '反转' },
  { key: 'ending', label: '收尾' },
]

const ROLE_LABELS: Record<TextRole, string> = {
  title: '标题',
  body: '正文',
  emphasis: '强调',
  caption: '说明',
  tag: '标签',
}

function check(
  id: string,
  label: string,
  category: QACategory,
  severity: QASeverity,
  status: QACheckStatus,
  detail: string | null = null,
): QACheck {
  return { id, label, category, mode: 'auto', severity, status, detail }
}

function manual(def: ManualCheckDef, status: QACheckStatus, detail: string | null = null): QACheck {
  return { ...def, mode: 'manual', status, detail }
}

function scriptCheck(post: ContentPost): QACheck {
  const missing = SCRIPT_LABELS.filter((item) => !String(post.script[item.key] ?? '').trim()).map((item) => item.label)
  return check(
    'script-complete',
    '剧本四段完整',
    'content',
    'high',
    missing.length === 0 ? 'passed' : 'failed',
    missing.length === 0 ? null : `缺少：${missing.join('、')}`,
  )
}

function ctaCheck(post: ContentPost): QACheck {
  const empty = !post.script.cta.trim()
  return check('script-cta', '行动号召', 'content', 'low', empty ? 'failed' : 'passed', empty ? '缺少 CTA' : null)
}

function titleChecks(post: ContentPost): QACheck[] {
  const title = post.title.trim()
  const present = check(
    'title-present',
    '标题不为空',
    'platform',
    'high',
    title ? 'passed' : 'failed',
    title ? null : '标题为空，导出包无法命名',
  )
  const length = check(
    'title-length',
    `标题不超过 ${MAX_TITLE_LENGTH} 字`,
    'platform',
    'medium',
    title.length > MAX_TITLE_LENGTH ? 'failed' : 'passed',
    title.length > MAX_TITLE_LENGTH ? `当前 ${title.length} 字` : null,
  )
  return [present, length]
}

function tagsCheck(post: ContentPost): QACheck {
  const raw = post.tags.map((tag) => tag.trim()).filter(Boolean)
  const normalized = raw.map((tag) => tag.replace(/^#+/, '').toLowerCase())
  const duplicates = normalized.filter((tag, index) => normalized.indexOf(tag) !== index)
  const problems: string[] = []
  if (raw.length === 0) problems.push('至少填写 1 个标签')
  if (raw.length > MAX_TAGS) problems.push(`超过 ${MAX_TAGS} 个，当前 ${raw.length} 个`)
  if (duplicates.length > 0) problems.push(`重复：${Array.from(new Set(duplicates)).join('、')}`)
  return check(
    'tags',
    '标签数量与去重',
    'platform',
    'medium',
    problems.length === 0 ? 'passed' : 'failed',
    problems.length === 0 ? null : problems.join('；'),
  )
}

function captionCheck(post: ContentPost): QACheck {
  const caption = post.caption.trim()
  const problems: string[] = []
  if (!caption) problems.push('正文为空')
  if (caption.length > MAX_CAPTION_LENGTH) problems.push(`超过 ${MAX_CAPTION_LENGTH} 字`)
  return check(
    'caption',
    '正文长度',
    'platform',
    'medium',
    problems.length === 0 ? 'passed' : 'failed',
    problems.length === 0 ? null : problems.join('；'),
  )
}

function licenseCheck(input: AutoCheckInput): QACheck {
  const unknown: string[] = []
  if (!input.template) {
    unknown.push('模板未加载')
  } else if (input.template.license === 'unknown' || !input.template.license) {
    unknown.push(`模板 ${input.template.id}`)
  }
  for (const asset of input.assets ?? []) {
    if (asset.license === 'unknown' || !asset.license) unknown.push(`素材 ${asset.id}`)
  }
  return check(
    'license',
    '素材授权明确',
    'license',
    'high',
    unknown.length === 0 ? 'passed' : 'failed',
    unknown.length === 0 ? null : unknown.join('、'),
  )
}

function panelCountCheck(input: AutoCheckInput, expected: number): QACheck {
  const page = input.page
  if (!page) return check('page-panels', '每页格数', 'layout', 'high', 'na', '未选择页面')
  const actual = page.panels.length
  return check(
    'page-panels',
    `每页 ${expected} 格`,
    'layout',
    'high',
    actual === expected ? 'passed' : 'failed',
    actual === expected ? null : `实际 ${actual} 格`,
  )
}

function panelSpecCheck(page: ContentPage | null | undefined): QACheck {
  if (!page) return check('panel-spec', '画面脚本完整', 'visual', 'medium', 'na', '未选择页面')
  if (page.panels.length === 0) {
    return check('panel-spec', '画面脚本完整', 'visual', 'medium', 'failed', '页面没有画面格')
  }
  const missing: string[] = []
  page.panels.forEach((panel, index) => {
    const fields: string[] = []
    if (!panel.scene.trim()) fields.push('场景')
    if (!panel.action.trim()) fields.push('动作')
    if (fields.length > 0) missing.push(`第 ${index + 1} 格缺少${fields.join('、')}`)
  })
  return check(
    'panel-spec',
    '画面脚本完整',
    'visual',
    'medium',
    missing.length === 0 ? 'passed' : 'failed',
    missing.length === 0 ? null : missing.join('；'),
  )
}

function panelImageCheck(input: AutoCheckInput): QACheck {
  const page = input.page
  if (!page) return check('panel-image', '每格已选图', 'visual', 'high', 'na', '未选择页面')
  if (page.panels.length === 0) {
    return check('panel-image', '每格已选图', 'visual', 'high', 'failed', '页面没有画面格')
  }
  const problems: string[] = []
  page.panels.forEach((panel, index) => {
    const label = `第 ${index + 1} 格`
    if (panel.status === 'error') problems.push(`${label}生成失败`)
    if (!panel.selectedImageId) {
      problems.push(`${label}未选图`)
      return
    }
    if (input.imageUrls && !input.imageUrls[panel.selectedImageId]) {
      problems.push(`${label}图片未载入`)
    }
  })
  return check(
    'panel-image',
    '每格已选图',
    'visual',
    'high',
    problems.length === 0 ? 'passed' : 'failed',
    problems.length === 0 ? null : problems.join('；'),
  )
}

function textChecks(page: ContentPage | null | undefined): QACheck[] {
  if (!page) {
    return [
      check('text-blocks', '文字块已生成', 'layout', 'medium', 'na', '未选择页面'),
      check('text-overflow', '文字不溢出', 'layout', 'high', 'na', '未选择页面'),
      check('text-empty', '文字内容不为空', 'layout', 'low', 'na', '未选择页面'),
    ]
  }

  const blocks = page.textBlocks
  const blocksCheck = check(
    'text-blocks',
    '文字块已生成',
    'layout',
    'medium',
    blocks.length > 0 ? 'passed' : 'failed',
    blocks.length > 0 ? null : '页面还没有文字块',
  )

  const overflow = findOverflowBlocks(blocks)
  const overflowDetail = overflow
    .slice(0, 4)
    .map(({ block, layout }) => {
      const panelIndex = block.panelId ? page.panels.findIndex((panel) => panel.id === block.panelId) : -1
      const where = panelIndex >= 0 ? `第 ${panelIndex + 1} 格` : '页面'
      return `${where}${ROLE_LABELS[block.role]}：${layout.totalLines} 行 / 最多 ${block.maxLines} 行`
    })
    .join('；')
  const overflowCheck = check(
    'text-overflow',
    '文字不溢出',
    'layout',
    'high',
    blocks.length === 0 ? 'na' : overflow.length > 0 ? 'failed' : 'passed',
    blocks.length === 0 ? null : overflow.length > 0 ? overflowDetail : null,
  )

  const empty = blocks.length === 0 || blocks.every((block) => !block.content.trim())
  const emptyCheck = check(
    'text-empty',
    '文字内容不为空',
    'layout',
    'low',
    blocks.length === 0 ? 'na' : empty ? 'failed' : 'passed',
    blocks.length === 0 ? null : empty ? '所有文字块都为空' : null,
  )

  return [blocksCheck, overflowCheck, emptyCheck]
}

export function qaStatusOf(checks: QACheck[]): QARecord['status'] {
  if (checks.some((item) => item.status === 'failed')) return 'failed'
  if (checks.some((item) => item.status === 'pending')) return 'pending'
  return 'passed'
}

/** 运行自动检查，并保留已有的人工自检状态。 */
export function runAutoChecks(input: AutoCheckInput): QARecord {
  const now = input.now ?? Date.now()
  const expectedPanels = input.template?.panels.length ?? M1_PANELS_PER_PAGE
  const existingById = new Map((input.existing?.checks ?? []).map((item) => [item.id, item]))

  const autoChecks: QACheck[] = [
    scriptCheck(input.post),
    ctaCheck(input.post),
    ...titleChecks(input.post),
    tagsCheck(input.post),
    captionCheck(input.post),
    licenseCheck(input),
    panelCountCheck(input, expectedPanels),
    panelSpecCheck(input.page),
    panelImageCheck(input),
    ...textChecks(input.page),
  ]

  const manualChecks = DEFAULT_MANUAL_CHECKS.map((def) => {
    const previous = existingById.get(def.id)
    return manual(def, previous?.status ?? 'pending', previous?.detail ?? null)
  })

  const checks = [...autoChecks, ...manualChecks]
  return {
    id: input.id ?? `${input.post.id}:${input.page?.id ?? 'post'}:${now}`,
    postId: input.post.id,
    pageId: input.page?.id ?? null,
    checks,
    status: qaStatusOf(checks),
    notes: input.existing?.notes ?? '',
    createdAt: input.existing?.createdAt ?? now,
    checkedAt: now,
  }
}

export function blocksExport(qa: QARecord | null | undefined): boolean {
  if (!qa) return true
  return qa.checks.some((item) => item.status === 'failed' && item.severity === 'high')
}

export function exportBlockers(qa: QARecord | null | undefined): QACheck[] {
  if (!qa) return []
  return qa.checks.filter((item) => item.status === 'failed' && item.severity === 'high')
}

/** 人工勾选后重算总状态；自动检查项不受 UI 影响。 */
export function setCheckStatus(qa: QARecord, checkId: string, status: QACheckStatus, now = Date.now()): QARecord {
  let changed = false
  const checks = qa.checks.map((item) => {
    if (item.id !== checkId) return item
    changed = true
    return { ...item, status }
  })
  if (!changed) return qa
  return { ...qa, checks, status: qaStatusOf(checks), checkedAt: now }
}
