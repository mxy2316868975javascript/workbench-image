/** 小红书发布前检查：元数据、页数/格数、封面、已选图和表演字段。 */

import {
  type ComicDraft,
  MAX_NOTE_TAGS,
  MAX_PAGES,
  MIN_NOTE_TAGS,
  MIN_PAGES,
  normalizeNoteTags,
  publishLimits,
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
  const limits = publishLimits(draft.contentLanguage)
  const unit = draft.contentLanguage === 'en' ? '字符' : '字'
  const checks: PublishQaCheck[] = []

  checks.push(
    check(
      'note-title',
      `标题 1-${limits.title} ${unit}`,
      'error',
      Boolean(publish.title.trim()) && publish.title.length <= limits.title && !publish.title.includes('\n'),
      publish.title.trim() ? `当前 ${publish.title.length} ${unit}` : '标题为空',
    ),
    check(
      'note-caption',
      `正文 1-${limits.caption} ${unit}`,
      'error',
      Boolean(publish.caption.trim()) && publish.caption.length <= limits.caption,
      publish.caption.trim() ? `当前 ${publish.caption.length} ${unit}` : '正文为空',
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

  // 分发提醒只作为建议，不阻断导出。
  const distributionKeywords = [
    ...(draft.distribution?.searchTerms ?? []),
    ...(draft.script.brief?.distribution?.audienceKeywords ?? []),
    ...(draft.script.brief?.distribution?.sceneKeywords ?? []),
    ...(draft.script.brief?.distribution?.categoryKeywords ?? []),
  ]
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)

  if (distributionKeywords.length > 0) {
    const hasKeyword = (text: string) => {
      const normalized = text.toLowerCase()
      return distributionKeywords.some((keyword) => normalized.includes(keyword))
    }
    checks.push(
      check(
        'distribution-title',
        '标题含人群/场景词',
        'warn',
        hasKeyword(publish.title),
        '标题里没找到已设置的人群或场景词',
      ),
      check(
        'distribution-hook',
        '正文前两行含搜索词',
        'warn',
        hasKeyword(publish.caption.slice(0, 80)),
        '前 80 字没找到目标搜索词',
      ),
    )
  }

  const genericTags = new Set(['情感', '漫画', '治愈', '日常', '生活', '心情', '记录', '分享', '成长'])
  const specificTags = tags.filter(
    (tag) => !genericTags.has(tag) && (Array.from(tag).length >= 3 || tag.length >= 4),
  ).length
  const captionTail = publish.caption.trim().slice(-100)
  checks.push(
    check('distribution-tags', '标签有至少 3 个具体词', 'warn', specificTags >= 3, `当前 ${specificTags} 个具体标签`),
    check(
      'distribution-interaction',
      '正文结尾有互动提问',
      'warn',
      /[？?]/.test(captionTail) || /(你|吗|呢|说说|评论|哪|怎么)/.test(captionTail),
      '结尾没有提问或互动引导',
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
