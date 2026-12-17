/** 内容增长交付物：Markdown / JSON / CSV 都是纯函数，ZIP 组装在 feature 层。 */
import { evaluateGrowthImageCheck } from './image-lines.ts'
import { scheduleRows } from './schedule.ts'
import { type GrowthDraft, type GrowthMonetizationPlan, growthKindLabel, growthLanguageLabel } from './types.ts'

export function growthPostBasename(index: number): string {
  return `post-${String(index + 1).padStart(2, '0')}`
}

export function growthProjectTitle(draft: GrowthDraft): string {
  return draft.title.trim() || draft.nicheBrief?.niche.trim() || draft.nicheInput.trim() || '内容增长项目'
}

function pushImageText(lines: string[], post: GrowthDraft['posts'][number]): void {
  lines.push(`- 图上主标题：${post.imageTitle || '无'}`)
  lines.push(`- 图上副标题：${post.imageSubtitle || '无'}`)
  if (post.imagePoints.length > 0) {
    lines.push('- 图上要点：')
    for (const point of post.imagePoints) lines.push(`  - ${point}`)
  } else {
    lines.push('- 图上要点：无')
  }
  lines.push(`- 图上文字校对：${evaluateGrowthImageCheck(post.imageCheck).summary}`)
}

function tagsLine(tags: string[]): string {
  return tags
    .map((tag) => tag.trim())
    .filter(Boolean)
    .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`))
    .join(' ')
}

export function buildGrowthMarkdown(draft: GrowthDraft): string {
  const lines: string[] = []
  const brief = draft.nicheBrief
  lines.push(`# ${growthProjectTitle(draft)}`, '')
  lines.push(`- 语言：${growthLanguageLabel(draft.language)}`)
  if (brief) {
    lines.push(`- 细分领域：${brief.niche}`)
    lines.push(`- 目标受众：${brief.audience}`)
    lines.push(`- 一句话定位：${brief.positioning}`)
    lines.push(`- 内容支柱：${brief.pillars.join('、') || '无'}`)
    lines.push(`- 关键词：${brief.keywords.join('、') || '无'}`)
  }
  lines.push('')

  if (draft.account) {
    lines.push('## 账号包装', '')
    lines.push(`- 显示名：${draft.account.displayName}`)
    lines.push(`- 用户名：@${draft.account.username}`)
    lines.push(`- 简介：${draft.account.bio}`)
    lines.push(`- Logo 提示词：${draft.account.logoPrompt}`)
    lines.push('')
  }

  if (draft.references.length > 0) {
    lines.push('## 对标拆解', '')
    draft.references.forEach((reference, index) => {
      lines.push(`### 对标 ${index + 1}${reference.url ? ` · ${reference.url}` : ''}`, '')
      if (reference.note) lines.push(`备注：${reference.note}`, '')
      const analysis = reference.analysis
      if (analysis) {
        lines.push(`- 钩子：${analysis.hook}`)
        lines.push(`- 痛点：${analysis.painPoint}`)
        lines.push(`- 结构：${analysis.structure.join(' → ') || '无'}`)
        lines.push(`- CTA：${analysis.cta}`)
        lines.push(`- 爆款原因：${analysis.whyViral.join('；') || '无'}`)
      } else {
        lines.push('尚未拆解')
      }
      lines.push('')
      lines.push('原文：', '', reference.text, '')
    })
  }

  if (draft.researchSummary.length > 0) {
    lines.push('## 对标共性', '')
    for (const item of draft.researchSummary) lines.push(`- ${item}`)
    lines.push('')
  }

  const rows = scheduleRows(draft)
  if (rows.length > 0) {
    lines.push('## 发布排期', '')
    for (const row of rows) {
      const post = row.post
      if (!post) continue
      lines.push(`### 第 ${row.day} 天 · ${row.date} ${row.time}`, '')
      lines.push(`- 钩子：${post.hook}`)
      lines.push(`- 标签：${tagsLine(post.tags) || '无'}`)
      lines.push(`- CTA：${post.cta}`)
      pushImageText(lines, post)
      lines.push(`- 画面提示词：${post.imagePrompt}`)
      lines.push('')
      lines.push(post.caption, '')
    }
  }

  if (!rows.length && draft.posts.length > 0) {
    lines.push('## 帖子文案', '')
    draft.posts.forEach((post, index) => {
      lines.push(`### ${index + 1}. ${post.hook}`, '')
      lines.push(`- 标签：${tagsLine(post.tags) || '无'}`)
      lines.push(`- CTA：${post.cta}`)
      pushImageText(lines, post)
      lines.push(`- 画面提示词：${post.imagePrompt}`)
      lines.push('')
      lines.push(post.caption, '')
    })
  }

  if (draft.maintenance) {
    lines.push('## 运营维护', '')
    for (const item of draft.maintenance.checklist) lines.push(`- [ ] ${item}`)
    if (draft.maintenance.replies.length > 0) {
      lines.push('')
      for (const reply of draft.maintenance.replies) {
        lines.push(`- **${reply.scenario}**：${reply.reply}`)
      }
    }
    lines.push('')
  }

  const monetization: GrowthMonetizationPlan | null = draft.monetization
  if (monetization) {
    lines.push('## 变现方案', '')
    for (const option of monetization.options) {
      const selected = option.kind === monetization.selectedKind ? '（已选）' : ''
      lines.push(`### ${growthKindLabel(option.kind)}${selected}`, '')
      lines.push(`- 方案：${option.title}`)
      lines.push(`- 第一步：${option.firstStep}`)
      lines.push(`- 备注：${option.notes}`)
      lines.push('')
    }
  }

  return `${lines.join('\n').trimEnd()}\n`
}

export function buildGrowthJson(draft: GrowthDraft): string {
  const rows = scheduleRows(draft)
  const postIndex = new Map(draft.posts.map((post, index) => [post.id, index]))
  const payload = {
    title: growthProjectTitle(draft),
    language: draft.language,
    niche: draft.nicheBrief,
    account: draft.account,
    references: draft.references,
    researchSummary: draft.researchSummary,
    schedule: rows.map((row) => {
      const index = postIndex.get(row.postId) ?? 0
      return {
        postId: row.postId,
        day: row.day,
        date: row.date,
        time: row.time,
        image: `images/${growthPostBasename(index)}`,
      }
    }),
    posts: draft.posts.map((post, index) => ({
      id: post.id,
      index,
      referenceId: post.referenceId,
      hook: post.hook,
      caption: post.caption,
      tags: post.tags,
      cta: post.cta,
      imageTitle: post.imageTitle,
      imageSubtitle: post.imageSubtitle,
      imagePoints: post.imagePoints,
      imagePrompt: post.imagePrompt,
      imageId: post.imageId,
      imageCheck: post.imageCheck,
    })),
    maintenance: draft.maintenance,
    monetization: draft.monetization,
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

/** 排期 CSV：每行一条帖子，image 列是可选的导出文件名映射。 */
export function buildScheduleCsv(draft: GrowthDraft, imageNames: Record<string, string> = {}): string {
  const header = ['day', 'date', 'time', 'post_id', 'hook', 'caption', 'tags', 'cta', 'image']
  const postIndex = new Map(draft.posts.map((post, index) => [post.id, index]))
  const lines = [header.join(',')]
  for (const row of scheduleRows(draft)) {
    const post = row.post
    if (!post) continue
    const index = postIndex.get(post.id) ?? 0
    const image = imageNames[post.id] ?? `images/${growthPostBasename(index)}`
    lines.push(
      [String(row.day), row.date, row.time, post.id, post.hook, post.caption, tagsLine(post.tags), post.cta, image]
        .map(csvCell)
        .join(','),
    )
  }
  return `${lines.join('\n')}\n`
}
