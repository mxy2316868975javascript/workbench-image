/**
 * 图文领域校验：只返回问题清单，不做修复。
 * 文字溢出必须由调用方测量后传入，校验器不猜测渲染结果。
 */

import { MAX_CAPTION_LENGTH, MAX_CONTENT_PAGES, MAX_PANELS_PER_PAGE, MAX_TAGS, MAX_TITLE_LENGTH } from '../constants.ts'
import type { ContentPost, PanelSpec, QARecord, TextBlock } from '../types.ts'

export type ValidationSeverity = 'error' | 'warning'

export interface ValidationIssue {
  severity: ValidationSeverity
  code: string
  path: string
  message: string
}

export interface ValidationResult {
  ok: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}

/** 排版层测量出的文字溢出结果；由调用方传入，校验器不自行测量。 */
export interface TextOverflowResult {
  pageId?: string
  blockId: string
  overflow: boolean
  message?: string
}

export interface ValidateTextBlocksOptions {
  overflows?: readonly TextOverflowResult[]
  panels?: readonly PanelSpec[]
  requireContent?: boolean
}

export interface ValidateContentPostOptions {
  overflows?: readonly TextOverflowResult[]
  /** 默认 true：每个面板必须已选用图片且图片就绪。 */
  requireImages?: boolean
  /** 默认 true：标题、正文文字块必须有内容。 */
  requireText?: boolean
}

export interface CanExportPostOptions {
  /** 导出前必须显式传入溢出测量结果，空数组表示测过且无溢出。 */
  overflows?: readonly TextOverflowResult[]
  qa?: QARecord | null
}

function issue(severity: ValidationSeverity, code: string, path: string, message: string): ValidationIssue {
  return { severity, code, path, message }
}

function error(code: string, path: string, message: string): ValidationIssue {
  return issue('error', code, path, message)
}

function warning(code: string, path: string, message: string): ValidationIssue {
  return issue('warning', code, path, message)
}

function toResult(issues: readonly ValidationIssue[]): ValidationResult {
  const errors = issues.filter((item) => item.severity === 'error')
  const warnings = issues.filter((item) => item.severity === 'warning')
  return { ok: errors.length === 0, errors, warnings }
}

function withPrefix(issues: readonly ValidationIssue[], prefix: string): ValidationIssue[] {
  return issues.map((item) => ({
    ...item,
    path: item.path ? `${prefix}.${item.path}` : prefix,
  }))
}

function isPositive(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function preview(text: string, fallback: string): string {
  const value = text.trim()
  if (!value) return fallback
  return value.length > 12 ? `${value.slice(0, 12)}…` : value
}

/** 校验单个面板的画面脚本字段；不判断图片是否已生成。 */
export function validatePanelSpec(panel: PanelSpec): ValidationResult {
  const issues: ValidationIssue[] = []

  if (!panel.id.trim()) issues.push(error('panel.id_required', 'id', '面板 id 不能为空'))
  if (panel.index !== 0 && panel.index !== 1) {
    issues.push(error('panel.index_invalid', 'index', '面板序号只能是 0 或 1'))
  }
  if (!panel.scene.trim()) issues.push(error('panel.scene_required', 'scene', '面板场景不能为空'))
  if (!panel.action.trim()) issues.push(error('panel.action_required', 'action', '面板动作不能为空'))
  if (!panel.expression.trim()) {
    issues.push(error('panel.expression_required', 'expression', '面板表情不能为空'))
  }
  if (!panel.background.trim()) {
    issues.push(error('panel.background_required', 'background', '面板背景不能为空'))
  }
  if (!panel.composition.trim()) {
    issues.push(error('panel.composition_required', 'composition', '面板构图不能为空'))
  }
  if (!panel.textZone.trim()) {
    issues.push(error('panel.text_zone_required', 'textZone', '面板文字区不能为空'))
  }
  if (!panel.size.trim()) issues.push(error('panel.size_required', 'size', '面板尺寸不能为空'))

  if (panel.seed !== null && (!Number.isInteger(panel.seed) || !Number.isFinite(panel.seed))) {
    issues.push(error('panel.seed_invalid', 'seed', 'seed 必须是整数或 null'))
  }
  if (!/^\d+x\d+$/.test(panel.size.trim()) && panel.size.trim()) {
    issues.push(warning('panel.size_format', 'size', `面板尺寸应为「宽x高」，当前为 ${panel.size}`))
  }
  if (panel.characterIds.length === 0) {
    issues.push(warning('panel.characters_missing', 'characterIds', '未指定角色，形象一致性可能下降'))
  }

  return toResult(issues)
}

/** 校验文字块结构、必填内容和调用方传入的溢出结果。 */
export function validateTextBlocks(
  blocks: readonly TextBlock[],
  options: ValidateTextBlocksOptions = {},
): ValidationResult {
  const issues: ValidationIssue[] = []
  const requireContent = options.requireContent ?? true
  const blockById = new Map<string, TextBlock>()
  const seenIds = new Set<string>()

  if (blocks.length === 0) issues.push(error('text.blocks_required', 'textBlocks', '页面至少需要一个文字块'))

  blocks.forEach((block, index) => {
    const path = `textBlocks[${index}]`
    const id = block.id.trim()
    if (!id) {
      issues.push(error('text.id_required', `${path}.id`, '文字块 id 不能为空'))
    } else if (seenIds.has(id)) {
      issues.push(error('text.id_duplicate', `${path}.id`, `文字块 id 重复：${id}`))
    } else {
      seenIds.add(id)
      blockById.set(id, block)
    }

    if (requireContent && !block.content.trim()) {
      if (block.role === 'title') {
        issues.push(error('text.title_required', `${path}.content`, '标题文字不能为空'))
      } else if (block.role === 'body') {
        issues.push(error('text.content_required', `${path}.content`, '正文文字不能为空'))
      } else {
        issues.push(warning('text.content_empty', `${path}.content`, '文字块内容为空，导出前请确认'))
      }
    }

    if (!isPositive(block.width)) {
      issues.push(error('text.width_invalid', `${path}.width`, '文字块宽度必须大于 0'))
    }
    if (!isPositive(block.height)) {
      issues.push(error('text.height_invalid', `${path}.height`, '文字块高度必须大于 0'))
    }
    if (!isPositive(block.fontSize)) {
      issues.push(error('text.font_size_invalid', `${path}.fontSize`, '字号必须大于 0'))
    }
    if (!isPositive(block.lineHeight)) {
      issues.push(error('text.line_height_invalid', `${path}.lineHeight`, '行高必须大于 0'))
    }
    if (!Number.isInteger(block.maxLines) || block.maxLines < 1) {
      issues.push(error('text.max_lines_invalid', `${path}.maxLines`, '最大行数必须是不小于 1 的整数'))
    }

    if (block.panelId && options.panels && !options.panels.some((panel) => panel.id === block.panelId)) {
      issues.push(error('text.panel_missing', `${path}.panelId`, `文字块引用了不存在的面板：${block.panelId}`))
    }
  })

  if (blocks.length > 0 && !blocks.some((block) => block.role === 'title')) {
    issues.push(error('text.title_missing', 'textBlocks', '页面缺少标题文字块'))
  }

  if (options.overflows === undefined) {
    issues.push(warning('text.overflow_not_checked', 'textBlocks', '未提供文字溢出检查结果，无法确认是否溢出'))
  } else {
    options.overflows.forEach((overflow, index) => {
      const path = `overflows[${index}]`
      const block = blockById.get(overflow.blockId)
      if (!block) {
        issues.push(warning('text.overflow_unknown_block', path, `溢出结果引用了不存在的文字块：${overflow.blockId}`))
        return
      }
      if (overflow.overflow) {
        const message = overflow.message ?? `文字溢出：${block.role}「${preview(block.content, block.id)}」`
        issues.push(error('text.overflow', path, message))
      }
    })
  }

  return toResult(issues)
}

/** 校验图文结构、标题/正文字数、面板数量和面板图片选择。 */
export function validateContentPost(post: ContentPost, options: ValidateContentPostOptions = {}): ValidationResult {
  const issues: ValidationIssue[] = []
  const requireImages = options.requireImages ?? true
  const requireText = options.requireText ?? true

  if (!post.id.trim()) issues.push(error('post.id_required', 'id', '图文 id 不能为空'))
  if (!post.title.trim()) {
    issues.push(error('post.title_required', 'title', '图文标题不能为空'))
  } else if (post.title.length > MAX_TITLE_LENGTH) {
    issues.push(
      error('post.title_too_long', 'title', `标题不超过 ${MAX_TITLE_LENGTH} 字，当前 ${post.title.length} 字`),
    )
  }

  if (!post.caption.trim()) {
    issues.push(error('post.caption_required', 'caption', '正文不能为空'))
  } else if (post.caption.length > MAX_CAPTION_LENGTH) {
    issues.push(
      error('post.caption_too_long', 'caption', `正文不超过 ${MAX_CAPTION_LENGTH} 字，当前 ${post.caption.length} 字`),
    )
  }

  if (post.tags.length > MAX_TAGS) {
    issues.push(error('post.tags_too_many', 'tags', `标签最多 ${MAX_TAGS} 个，当前 ${post.tags.length} 个`))
  }
  if (new Set(post.tags).size !== post.tags.length) {
    issues.push(warning('post.tags_duplicate', 'tags', '标签存在重复项，导出前会去重'))
  }

  if (post.pages.length === 0) {
    issues.push(error('post.pages_required', 'pages', '图文至少需要一页'))
  }
  if (post.pages.length > MAX_CONTENT_PAGES) {
    issues.push(error('post.pages_too_many', 'pages', `图文最多 ${MAX_CONTENT_PAGES} 页，当前 ${post.pages.length} 页`))
  }

  const pageIds = new Set<string>()
  post.pages.forEach((page, pageIndex) => {
    const pagePath = `pages[${pageIndex}]`
    if (!page.id.trim()) {
      issues.push(error('page.id_required', `${pagePath}.id`, '页面 id 不能为空'))
    } else if (pageIds.has(page.id)) {
      issues.push(error('page.id_duplicate', `${pagePath}.id`, `页面 id 重复：${page.id}`))
    } else {
      pageIds.add(page.id)
    }

    if (!Number.isInteger(page.order) || page.order < 0) {
      issues.push(error('page.order_invalid', `${pagePath}.order`, '页面顺序必须是不小于 0 的整数'))
    }

    if (page.panels.length === 0) {
      issues.push(error('page.panels_required', `${pagePath}.panels`, '页面至少需要一个面板'))
    } else if (page.panels.length > MAX_PANELS_PER_PAGE) {
      issues.push(
        error(
          'page.panels_too_many',
          `${pagePath}.panels`,
          `每页最多 ${MAX_PANELS_PER_PAGE} 个面板，当前 ${page.panels.length} 个`,
        ),
      )
    }

    const panelIds = new Set<string>()
    const panelIndexes = new Set<number>()
    page.panels.forEach((panel, panelIndex) => {
      const panelPath = `${pagePath}.panels[${panelIndex}]`
      if (!panel.id.trim()) {
        issues.push(error('panel.id_required', `${panelPath}.id`, '面板 id 不能为空'))
      } else if (panelIds.has(panel.id)) {
        issues.push(error('panel.id_duplicate', `${panelPath}.id`, `面板 id 重复：${panel.id}`))
      } else {
        panelIds.add(panel.id)
      }

      if (panelIndexes.has(panel.index)) {
        issues.push(error('panel.index_duplicate', `${panelPath}.index`, `面板序号重复：${panel.index}`))
      } else {
        panelIndexes.add(panel.index)
      }

      const panelResult = validatePanelSpec(panel)
      issues.push(...withPrefix(panelResult.errors, panelPath))
      issues.push(...withPrefix(panelResult.warnings, panelPath))

      if (!requireImages) return
      if (panel.status === 'error') {
        issues.push(
          error(
            'panel.image_error',
            `${panelPath}.status`,
            panel.error ? `面板图片生成失败：${panel.error}` : '面板图片生成失败',
          ),
        )
      } else if (!panel.selectedImageId) {
        issues.push(error('panel.image_not_selected', `${panelPath}.selectedImageId`, '面板尚未选用图片'))
      } else if (panel.status !== 'ready') {
        issues.push(error('panel.image_not_ready', `${panelPath}.status`, `面板图片尚未就绪（当前 ${panel.status}）`))
      }
    })

    const pageOverflows = options.overflows?.filter((overflow) => !overflow.pageId || overflow.pageId === page.id)
    const textResult = validateTextBlocks(page.textBlocks, {
      overflows: pageOverflows,
      panels: page.panels,
      requireContent: requireText,
    })
    issues.push(...withPrefix(textResult.errors, pagePath))
    issues.push(...withPrefix(textResult.warnings, pagePath))
  })

  if (post.pages.length > 0 && !pageIds.has(post.coverPageId)) {
    issues.push(error('post.cover_page_missing', 'coverPageId', '封面页 id 不在页面列表中'))
  }

  return toResult(issues)
}

/** 导出闸门：状态、QA、合成图、面板选图和文字溢出都必须满足。 */
export function canExportPost(post: ContentPost, options: CanExportPostOptions = {}): ValidationResult {
  const issues: ValidationIssue[] = []
  const overflows = options.overflows

  if (overflows === undefined) {
    issues.push(error('export.overflow_not_checked', 'overflows', '缺少文字溢出检查结果，无法确认导出安全'))
  }

  const contentResult = validateContentPost(post, {
    overflows: overflows ?? [],
    requireImages: true,
    requireText: true,
  })
  issues.push(...contentResult.errors, ...contentResult.warnings)

  if (post.status !== 'approved') {
    issues.push(
      error('export.status_not_approved', 'status', `只有 approved 状态的图文可以导出（当前 ${post.status}）`),
    )
  }

  post.pages.forEach((page, index) => {
    const pagePath = `pages[${index}]`
    if (page.qaStatus !== 'passed') {
      issues.push(error('export.page_qa_not_passed', `${pagePath}.qaStatus`, '页面 QA 尚未通过'))
    }
    if (!page.composedImageId) {
      issues.push(error('export.page_not_composed', `${pagePath}.composedImageId`, '页面尚未生成合成图'))
    }
  })

  if (options.qa) {
    const qa = options.qa
    if (qa.status !== 'passed') {
      issues.push(error('export.qa_not_passed', 'qa.status', `QA 记录未通过（当前 ${qa.status}）`))
    }
    qa.checks.forEach((check, index) => {
      if (check.status === 'passed' || check.status === 'na') return
      const path = `qa.checks[${index}]`
      if (check.severity === 'high') {
        issues.push(error('export.qa_high_check_unresolved', path, `高严重级别检查未通过：${check.label}`))
      } else {
        issues.push(warning('export.qa_check_unresolved', path, `检查未通过：${check.label}`))
      }
    })
  }

  return toResult(issues)
}
