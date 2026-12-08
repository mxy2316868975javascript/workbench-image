import type { ComicScript, StoryboardPage, StoryboardPanel } from '@/lib/comic'

/** 分镜体检的纯规则层：不依赖模型、不依赖 React，方便单测。 */

export type StoryboardIssueSeverity = 'fix' | 'warn' | 'error'

export type StoryboardIssueField = keyof StoryboardPanel

export interface StoryboardIssue {
  id: string
  pageId: string
  /** null 表示整页/整条规则，不是某一格 */
  slot: 0 | 1 | null
  severity: StoryboardIssueSeverity
  code: string
  field: StoryboardIssueField | null
  message: string
  suggestion: string | null
}

export interface StoryboardScanSummary {
  errors: number
  fixes: number
  warnings: number
  text: string
}

export interface StoryboardFieldDiff {
  pageId: string
  slot: 0 | 1
  field: StoryboardIssueField
  before: string
  after: string
}

const ALL_FIELDS: StoryboardIssueField[] = ['headline', 'scene', 'action', 'expression', 'shot', 'composition', 'props']

const PERFORMANCE_FIELDS: ReadonlySet<StoryboardIssueField> = new Set([
  'action',
  'expression',
  'shot',
  'composition',
  'props',
])

const REQUIRED_STORY_FIELDS: StoryboardIssueField[] = ['headline', 'scene']
const REQUIRED_PERFORMANCE_FIELDS: StoryboardIssueField[] = ['action', 'expression']
const OPTIONAL_PERFORMANCE_FIELDS: StoryboardIssueField[] = ['shot', 'composition', 'props']

const MAX_HEADLINE_CHARS = 24
const MAX_ACTION_CHARS = 120
const MAX_PROPS_CHARS = 80
const REPEAT_SHOT_LIMIT = 3
const MAX_ISSUES = 40

const SEVERITY_RANK: Record<StoryboardIssueSeverity, number> = { error: 0, fix: 1, warn: 2 }

function panelLabel(pageIndex: number, slot: 0 | 1): string {
  return `第 ${pageIndex + 1} 页${slot === 0 ? '上' : '下'}格`
}

function pageLabel(pageIndex: number): string {
  return `第 ${pageIndex + 1} 页`
}

function issue(
  pageId: string,
  pageIndex: number,
  slot: 0 | 1 | null,
  severity: StoryboardIssueSeverity,
  code: string,
  field: StoryboardIssueField | null,
  message: string,
  suggestion: string | null = null,
): StoryboardIssue {
  const where = slot === null ? pageLabel(pageIndex) : panelLabel(pageIndex, slot)
  return {
    id: `${pageId}-${slot ?? 'page'}-${code}`,
    pageId,
    slot,
    severity,
    code,
    field,
    message: `${where}：${message}`,
    suggestion,
  }
}

function repeatedPanelValues(
  storyboard: StoryboardPage[],
  field: keyof StoryboardPanel,
): Array<{
  pageId: string
  pageIndex: number
  slot: 0 | 1
  value: string
  shot: string
}> {
  const rows: Array<{ pageId: string; pageIndex: number; slot: 0 | 1; value: string; shot: string }> = []
  storyboard.forEach((page, pageIndex) => {
    page.panels.forEach((panel, index) => {
      const slot = index as 0 | 1
      rows.push({ pageId: page.pageId, pageIndex, slot, value: panel[field].trim(), shot: panel.shot.trim() })
    })
  })
  return rows
}

/**
 * 规则扫描：只报确定的问题，不做审美判断。
 * 缺 headline/scene 属于故事层，标 error；缺/重复表演字段属于可机械修正，标 fix。
 */
export function scanStoryboardRules(script: ComicScript): StoryboardIssue[] {
  const storyboard = script.storyboard
  const pagePlan = script.pagePlan
  const beats = script.beats
  const issues: StoryboardIssue[] = []

  if (storyboard.length === 0) {
    return [
      {
        id: 'plan-empty',
        pageId: 'plan',
        slot: null,
        severity: 'error',
        code: 'empty-storyboard',
        field: null,
        message: '还没有分镜，先生成或手写分镜。',
        suggestion: null,
      },
    ]
  }

  if (pagePlan.length > 0 && pagePlan.length !== storyboard.length) {
    issues.push(
      issue(
        storyboard[0]?.pageId ?? 'plan',
        0,
        null,
        'warn',
        'plan-page-count',
        null,
        `分镜有 ${storyboard.length} 页，页面规划是 ${pagePlan.length} 页。`,
        '按页面规划调整页数，或在脚本页检查规划。',
      ),
    )
  }

  const seenPageIds = new Set<string>()
  storyboard.forEach((page, pageIndex) => {
    if (seenPageIds.has(page.pageId)) {
      issues.push(
        issue(
          page.pageId,
          pageIndex,
          null,
          'error',
          'duplicate-page-id',
          null,
          '页面 ID 重复，导出和图片会对错页。',
          null,
        ),
      )
    }
    seenPageIds.add(page.pageId)

    if (pagePlan[pageIndex] && pagePlan[pageIndex].id !== page.pageId) {
      issues.push(
        issue(
          page.pageId,
          pageIndex,
          null,
          'warn',
          'plan-page-order',
          null,
          `这一页和页面规划第 ${pageIndex + 1} 页的顺序不一致。`,
          '用“按当前规划调整”重新对齐。',
        ),
      )
    }

    page.panels.forEach((panel, index) => {
      const slot = index as 0 | 1
      for (const field of REQUIRED_STORY_FIELDS) {
        if (!panel[field].trim()) {
          issues.push(
            issue(
              page.pageId,
              pageIndex,
              slot,
              'error',
              `missing-${field}`,
              field,
              `${field === 'headline' ? '标题' : '场景'}为空，故事层信息缺失。`,
              null,
            ),
          )
        }
      }
      for (const field of REQUIRED_PERFORMANCE_FIELDS) {
        if (!panel[field].trim()) {
          issues.push(
            issue(
              page.pageId,
              pageIndex,
              slot,
              'fix',
              `missing-${field}`,
              field,
              `${field === 'action' ? '动作' : '表情'}为空，图模型只能猜。`,
              '补一个具体、可画的动作/表情。',
            ),
          )
        }
      }
      for (const field of OPTIONAL_PERFORMANCE_FIELDS) {
        if (!panel[field].trim()) {
          issues.push(
            issue(
              page.pageId,
              pageIndex,
              slot,
              'fix',
              `missing-${field}`,
              field,
              `${field === 'shot' ? '景别' : field === 'composition' ? '构图' : '道具'}没填。`,
              '补一句具体描述，避免生图随机。',
            ),
          )
        }
      }

      if (panel.headline.trim().length > MAX_HEADLINE_CHARS) {
        issues.push(
          issue(
            page.pageId,
            pageIndex,
            slot,
            'warn',
            'headline-too-long',
            'headline',
            `标题 ${panel.headline.trim().length} 字，画面安全区可能放不下。`,
            '压到 24 字以内，或把信息拆到下一格。',
          ),
        )
      }
      if (panel.action.trim().length > MAX_ACTION_CHARS) {
        issues.push(
          issue(
            page.pageId,
            pageIndex,
            slot,
            'warn',
            'action-too-long',
            'action',
            `动作描述 ${panel.action.trim().length} 字，图模型容易画糊。`,
            '只保留一个主动作，其余删掉。',
          ),
        )
      }
      if (panel.props.trim().length > MAX_PROPS_CHARS && panel.props.split(/[、,，；;]/).filter(Boolean).length > 3) {
        issues.push(
          issue(
            page.pageId,
            pageIndex,
            slot,
            'warn',
            'props-overload',
            'props',
            '本格道具太多，画面会失去重点。',
            '保留 1–2 个关键道具。',
          ),
        )
      }
    })
  })

  // 连续动作/表情重复：只在两个都不为空时提示，是典型的“表演没有推进”。
  const actions = repeatedPanelValues(storyboard, 'action')
  const expressions = repeatedPanelValues(storyboard, 'expression')
  const shots = repeatedPanelValues(storyboard, 'shot')
  for (let i = 1; i < actions.length; i += 1) {
    const current = actions[i]
    const previous = actions[i - 1]
    if (!current || !previous) continue
    if (current.value && current.value === previous.value) {
      issues.push(
        issue(
          current.pageId,
          current.pageIndex,
          current.slot,
          'fix',
          'repeat-action',
          'action',
          '和上一格动作相同，表演没有推进。',
          '换一个身体动作或重心。',
        ),
      )
    }
    const currentExpression = expressions[i]
    const previousExpression = expressions[i - 1]
    if (!currentExpression || !previousExpression) continue
    if (currentExpression.value && currentExpression.value === previousExpression.value) {
      issues.push(
        issue(
          currentExpression.pageId,
          currentExpression.pageIndex,
          currentExpression.slot,
          'fix',
          'repeat-expression',
          'expression',
          '和上一格表情相同，情绪可能读不出来。',
          '换一个更具体的眼神/嘴角/眉毛。',
        ),
      )
    }
  }
  for (let i = REPEAT_SHOT_LIMIT - 1; i < shots.length; i += 1) {
    const currentShot = shots[i]
    const window = shots.slice(i - REPEAT_SHOT_LIMIT + 1, i + 1)
    const first = window[0]
    if (!currentShot || !first) continue
    const value = first.value
    if (value && window.every((item) => item.value === value)) {
      issues.push(
        issue(
          currentShot.pageId,
          currentShot.pageIndex,
          currentShot.slot,
          'fix',
          'repeat-shot',
          'shot',
          `连续 ${REPEAT_SHOT_LIMIT} 格都是“${value}”，镜头没有节奏。`,
          '换一个景别或机位。',
        ),
      )
    }
  }

  // 节拍覆盖：只做提示，不自动改页面结构。
  if (beats.length > 0 && pagePlan.length > 0) {
    const covered = new Set(pagePlan.flatMap((page) => page.beatIds))
    const firstPageId = storyboard[0]?.pageId ?? 'plan'
    for (const beat of beats) {
      if (!covered.has(beat.id)) {
        issues.push(
          issue(
            firstPageId,
            0,
            null,
            'warn',
            `beat-uncovered-${beat.id}`,
            null,
            `节拍「${beat.summary.slice(0, 20)}」没有对应页面。`,
            '检查页面规划是否漏了这一拍。',
          ),
        )
      }
    }
    const beatIds = new Set(beats.map((beat) => beat.id))
    pagePlan.forEach((page, pageIndex) => {
      if (page.beatIds.some((id) => !beatIds.has(id))) {
        issues.push(
          issue(
            storyboard[pageIndex]?.pageId ?? page.id,
            pageIndex,
            null,
            'warn',
            'beat-unknown',
            null,
            '页面引用了不存在的节拍。',
            '重新对齐页面规划。',
          ),
        )
      }
    })
  }

  return issues
    .sort((left, right) => {
      const severity = SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity]
      if (severity !== 0) return severity
      return left.message.localeCompare(right.message)
    })
    .slice(0, MAX_ISSUES)
}

function issueKey(item: StoryboardIssue): string {
  return `${item.pageId}:${item.slot ?? 'page'}:${item.field ?? 'page'}:${item.code}`
}

function normalizeIssue(item: StoryboardIssue): StoryboardIssue | null {
  if (!item.pageId || !item.code || !item.message) return null
  if (!ALL_FIELDS.includes(item.field as StoryboardIssueField) && item.field !== null) return null
  const severity: StoryboardIssueSeverity =
    item.severity === 'fix' && (!item.field || !PERFORMANCE_FIELDS.has(item.field)) ? 'warn' : item.severity
  return {
    ...item,
    severity,
    slot: item.slot === 0 || item.slot === 1 ? item.slot : null,
    suggestion: item.suggestion?.trim() || null,
  }
}

/** 合并规则问题和模型问题：同页同格同 code 去重；模型能给出建议时补上。 */
export function mergeScanIssues(ruleIssues: StoryboardIssue[], modelIssues: StoryboardIssue[] = []): StoryboardIssue[] {
  const merged = new Map<string, StoryboardIssue>()
  for (const raw of [...ruleIssues, ...modelIssues]) {
    const item = normalizeIssue(raw)
    if (!item) continue
    const key = issueKey(item)
    const existing = merged.get(key)
    if (!existing) {
      merged.set(key, item)
      continue
    }
    if (SEVERITY_RANK[item.severity] < SEVERITY_RANK[existing.severity]) {
      merged.set(key, { ...item, suggestion: item.suggestion ?? existing.suggestion })
    } else if (!existing.suggestion && item.suggestion) {
      merged.set(key, { ...existing, suggestion: item.suggestion })
    }
  }
  return [...merged.values()]
    .sort((left, right) => {
      const severity = SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity]
      if (severity !== 0) return severity
      return left.message.localeCompare(right.message)
    })
    .slice(0, MAX_ISSUES)
}

/**
 * 只接受表演字段的修正：headline/scene 永远保留原值，空值不覆盖原值。
 * 模型即使改了标题/场景，也会被这里忽略。
 */
export function applyPerformanceFix(before: StoryboardPage[], fixed: StoryboardPage[]): StoryboardPage[] {
  const byId = new Map(fixed.map((page) => [page.pageId, page]))
  return before.map((page) => {
    const candidate = byId.get(page.pageId)
    if (!candidate) return page
    let changed = false
    const panels = page.panels.map((panel, index) => {
      const fixedPanel = candidate.panels[index]
      if (!fixedPanel) return panel
      const next = { ...panel }
      for (const field of PERFORMANCE_FIELDS) {
        const value = fixedPanel[field]?.trim()
        if (value && value !== panel[field]) {
          next[field] = value
          changed = true
        }
      }
      return next
    }) as StoryboardPage['panels']
    return changed ? { ...page, panels } : page
  })
}

/** 逐页/逐格/逐字段对比，供“查看差异”弹窗。 */
export function diffStoryboard(before: StoryboardPage[], after: StoryboardPage[]): StoryboardFieldDiff[] {
  const afterById = new Map(after.map((page) => [page.pageId, page]))
  const result: StoryboardFieldDiff[] = []
  for (const page of before) {
    const next = afterById.get(page.pageId)
    if (!next) continue
    page.panels.forEach((panel, index) => {
      const candidate = next.panels[index]
      if (!candidate) return
      for (const field of ALL_FIELDS) {
        if (panel[field] !== candidate[field]) {
          result.push({
            pageId: page.pageId,
            slot: index as 0 | 1,
            field,
            before: panel[field],
            after: candidate[field],
          })
        }
      }
    })
  }
  return result
}

export function summarizeScan(issues: StoryboardIssue[]): StoryboardScanSummary {
  const errors = issues.filter((item) => item.severity === 'error').length
  const fixes = issues.filter((item) => item.severity === 'fix').length
  const warnings = issues.filter((item) => item.severity === 'warn').length
  const parts: string[] = []
  if (errors > 0) parts.push(`${errors} 个阻断项`)
  if (fixes > 0) parts.push(`${fixes} 项可自动修正`)
  if (warnings > 0) parts.push(`${warnings} 项提醒`)
  return {
    errors,
    fixes,
    warnings,
    text: parts.length > 0 ? parts.join(' · ') : '未发现问题',
  }
}

/** 报告过期判断用；分镜是纯 JSON，直接序列化即可。 */
export function storyboardHash(storyboard: StoryboardPage[]): string {
  return JSON.stringify(storyboard)
}

export function fixedIssueCount(issues: StoryboardIssue[]): number {
  return issues.filter((item) => item.severity === 'fix').length
}
