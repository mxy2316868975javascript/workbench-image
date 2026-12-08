/** 小红书发布前检查：元数据、页数/格数、封面、已选图和表演字段。 */

import {
  type ComicDraft,
  MAX_NOTE_CAPTION,
  MAX_NOTE_TAGS,
  MAX_NOTE_TITLE,
  MAX_PAGES,
  MIN_NOTE_TAGS,
  MIN_PAGES,
  normalizeNoteTags,
} from '../../lib/comic.ts'

export type PublishQaLevel = 'error' | 'warn' | 'info'
export type PublishQaCheckStatus = 'passed' | 'failed' | 'warn'

export interface PublishQaCheck {
  id: string
  label: string
  level: PublishQaLevel
  status: PublishQaCheckStatus
  detail: string | null
}

export interface PublishQaResult {
  checks: PublishQaCheck[]
  blockers: PublishQaCheck[]
  warnings: PublishQaCheck[]
  passed: boolean
}

function check(
  id: string,
  label: string,
  level: PublishQaLevel,
  ok: boolean,
  detail: string | null = null,
): PublishQaCheck {
  return { id, label, level, status: ok ? 'passed' : level === 'warn' ? 'warn' : 'failed', detail: ok ? null : detail }
}

function manual(id: string, label: string, level: PublishQaLevel, confirmed: boolean): PublishQaCheck {
  return confirmed
    ? { id, label, level, status: 'passed', detail: '已人工确认' }
    : { id, label, level, status: 'warn', detail: '需要人工确认' }
}

/** 纯规则检查；不读图片 Blob，导出前再校验图片可读性。 */
export function checkPublish(draft: ComicDraft, options: { manualConfirmed?: boolean } = {}): PublishQaResult {
  const { publish } = draft
  const tags = normalizeNoteTags(publish.tags)
  const pages = draft.pages
  const checks: PublishQaCheck[] = []

  checks.push(
    check(
      'note-title',
      `标题 1-${MAX_NOTE_TITLE} 字`,
      'error',
      Boolean(publish.title.trim()) && publish.title.length <= MAX_NOTE_TITLE && !publish.title.includes('\n'),
      publish.title.trim() ? `当前 ${publish.title.length} 字` : '标题为空',
    ),
    check(
      'note-caption',
      `正文 1-${MAX_NOTE_CAPTION} 字`,
      'error',
      Boolean(publish.caption.trim()) && publish.caption.length <= MAX_NOTE_CAPTION,
      publish.caption.trim() ? `当前 ${publish.caption.length} 字` : '正文为空',
    ),
    check(
      'note-tags',
      `标签 ${MIN_NOTE_TAGS}-${MAX_NOTE_TAGS} 个`,
      'error',
      tags.length >= MIN_NOTE_TAGS && tags.length <= MAX_NOTE_TAGS,
      `当前 ${tags.length} 个`,
    ),
    check('note-cover', '封面已生成', 'error', Boolean(publish.coverImageId), '还没有封面'),
    check(
      'note-pages',
      `页数 ${MIN_PAGES}-${MAX_PAGES} 页`,
      'error',
      pages.length >= MIN_PAGES && pages.length <= MAX_PAGES,
      `当前 ${pages.length} 页`,
    ),
  )

  const badPanels: string[] = []
  const missingImages: string[] = []
  const missingPerformance: string[] = []
  for (const [pageIndex, page] of pages.entries()) {
    if (page.panels.length !== 2) badPanels.push(`第 ${pageIndex + 1} 页不是 2 格`)
    for (const [slot, panel] of page.panels.entries()) {
      const label = `P${pageIndex + 1}-${slot + 1}`
      if (!panel.selectedImageId) missingImages.push(label)
      if (!panel.title.trim() || !panel.action.trim() || !panel.expression.trim()) missingPerformance.push(label)
    }
  }
  checks.push(
    check('page-panels', '每页固定 2 格', 'error', badPanels.length === 0, badPanels.join('；') || null),
    check('page-images', '每格已选用图片', 'error', missingImages.length === 0, missingImages.join('、') || null),
    check(
      'page-performance',
      '每格有标题/动作/表情',
      'error',
      missingPerformance.length === 0,
      missingPerformance.join('、') || null,
    ),
  )

  checks.push(
    manual('manual-ip-consistency', 'IP 形象与角色卡一致', 'warn', Boolean(options.manualConfirmed)),
    manual('manual-no-text', '画面内没有乱码文字/水印', 'warn', Boolean(options.manualConfirmed)),
    manual('manual-platform', '文案、标签符合平台规范', 'warn', Boolean(options.manualConfirmed)),
  )

  const blockers = checks.filter((item) => item.status === 'failed' && item.level === 'error')
  const warnings = checks.filter(
    (item) => item.status === 'warn' || (item.status === 'failed' && item.level === 'warn'),
  )
  return { checks, blockers, warnings, passed: blockers.length === 0 }
}
