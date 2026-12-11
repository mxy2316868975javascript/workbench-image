/** 链接拆解结果文本：给弹窗预览、整段复制和分区复制用，不负责下载。 */
import type { LinkAnalysis, LinkComment, LinkDraft, LinkJokePair } from './types'
import { platformLabel } from './types.ts'

function markdownCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

function sortComments(comments: LinkComment[]): LinkComment[] {
  const order = new Map(comments.map((comment, index) => [comment.id, index]))
  return [...comments].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
}

function jokeTable(pairs: LinkJokePair[]): string[] {
  if (pairs.length === 0) return []
  const lines = ['| 谜面/原文 | 谐音/答案 | 解释 | 来源 |', '|---|---|---|---|']
  for (const pair of pairs) {
    const source = pair.source === 'image' ? '配图' : pair.source === 'comment' ? '评论' : '正文'
    lines.push(
      `| ${markdownCell(pair.setup)} | ${markdownCell(pair.punchline)} | ${markdownCell(pair.mechanism || '—')} | ${source} |`,
    )
  }
  return lines
}

function categoryLines(analysis: LinkAnalysis): string[] {
  const active = analysis.categories.filter((category) => category.count > 0)
  if (active.length === 0) return []
  const lines = ['## 评论分类', '']
  for (const category of active) {
    const examples = category.examples.filter(Boolean).slice(0, 2)
    lines.push(`- **${category.label}** ${category.count} 条${examples.length > 0 ? `：${examples.join(' / ')}` : ''}`)
  }
  return lines
}

function topCommentLines(draft: LinkDraft): string[] {
  const top = draft.stats?.topComments ?? []
  if (top.length === 0) return []
  const lines = ['## 热评', '']
  for (const comment of top.slice(0, 10)) {
    lines.push(
      `- **${comment.author}**（赞 ${comment.likeCount}，${comment.ipLocation || '未知'}）：${comment.content}`,
    )
  }
  return lines
}

function threadLines(draft: LinkDraft): string[] {
  const comments = sortComments(draft.comments)
  const tops = comments.filter((comment) => !comment.isSub)
  const subs = new Map<string, LinkComment[]>()
  for (const comment of comments) {
    if (!comment.isSub || !comment.parentId) continue
    const bucket = subs.get(comment.parentId)
    if (bucket) bucket.push(comment)
    else subs.set(comment.parentId, [comment])
  }

  const lines = ['## 全部评论', '']
  tops.forEach((comment, index) => {
    const meta = [comment.ipLocation, comment.createdAt, `赞 ${comment.likeCount}`].filter(Boolean).join('，')
    lines.push(`### ${index + 1}. ${comment.author}${meta ? `（${meta}）` : ''}`)
    lines.push('')
    lines.push(comment.content)
    lines.push('')
    const replies = subs.get(comment.id) ?? []
    if (replies.length > 0) {
      lines.push(`回复（${replies.length}）：`)
      for (const reply of replies) {
        const replyMeta = [reply.ipLocation, reply.createdAt, `赞 ${reply.likeCount}`].filter(Boolean).join('，')
        lines.push(`- **${reply.author}**${replyMeta ? `（${replyMeta}）` : ''}：${reply.content}`)
      }
      lines.push('')
    }
    subs.delete(comment.id)
  })

  if (subs.size > 0) {
    lines.push('### 未挂到主评论的回复', '')
    for (const bucket of subs.values()) {
      for (const reply of bucket) {
        lines.push(`- **${reply.author}**（${reply.ipLocation || '未知'}）：${reply.content}`)
      }
    }
    lines.push('')
  }
  return lines
}

export function buildOverviewMarkdown(draft: LinkDraft): string {
  const source = draft.source
  const stats = draft.stats
  const lines: string[] = []

  lines.push(`# ${source?.title || '链接拆解结果'}`, '')
  if (source) {
    lines.push(`- 平台：${platformLabel(source.platform)}`)
    lines.push(`- 作者：${source.author || '未知'}`)
    lines.push(`- 链接：${source.url}`)
    if (source.publishedAt) lines.push(`- 发布：${source.publishedAt}`)
    lines.push(
      `- 互动：赞 ${source.stats.likes ?? '未知'} / 收藏 ${source.stats.collects ?? '未知'} / 评论 ${source.stats.comments ?? '未知'} / 分享 ${source.stats.shares ?? '未知'}`,
    )
    if (source.tags.length > 0) lines.push(`- 标签：${source.tags.join('、')}`)
  }
  if (stats) {
    lines.push(
      `- 可见评论：${stats.visibleTotal} 条（主评论 ${stats.topLevel}、回复 ${stats.replies}）${stats.platformTotal !== null ? `；平台显示 ${stats.platformTotal} 条，差 ${stats.missing ?? 0} 条` : ''}`,
    )
  }
  if (draft.warnings.length > 0) {
    lines.push('', `> ${draft.warnings.join('；')}`)
  }
  if (source?.caption) {
    lines.push('', '## 正文', '', source.caption)
  }
  return lines.join('\n').trim()
}

export function buildJokeMarkdown(analysis: LinkAnalysis | null): string {
  if (!analysis || analysis.jokePairs.length === 0) return '（没有拆出笑点）'
  return ['## 笑点对照', '', ...jokeTable(analysis.jokePairs)].join('\n')
}

export function buildCategoryMarkdown(analysis: LinkAnalysis | null): string {
  if (!analysis) return '（还没有分析）'
  const lines = categoryLines(analysis)
  return lines.length > 0 ? lines.join('\n') : '（没有分类）'
}

export function buildTopCommentsMarkdown(draft: LinkDraft): string {
  const lines = topCommentLines(draft)
  return lines.length > 0 ? lines.join('\n') : '（没有热评）'
}

export function buildMarkdown(draft: LinkDraft): string {
  const analysis = draft.analysis
  const lines: string[] = [buildOverviewMarkdown(draft), '']

  if (analysis) {
    lines.push('## 摘要', '', analysis.summary, '')
    if (analysis.jokePairs.length > 0) {
      lines.push(buildJokeMarkdown(analysis), '')
    }
    if (analysis.insights.length > 0) {
      lines.push('## 观察', '')
      for (const insight of analysis.insights) lines.push(`- ${insight}`)
      lines.push('')
    }
    const categories = categoryLines(analysis)
    if (categories.length > 0) lines.push(...categories, '')
  }

  lines.push(...topCommentLines(draft))
  if ((draft.stats?.topComments.length ?? 0) > 0) lines.push('')
  lines.push(...threadLines(draft))

  return lines.join('\n')
}

export function buildJson(draft: LinkDraft): string {
  return JSON.stringify(
    {
      note: draft.source,
      stats: draft.stats,
      analysis: draft.analysis,
      comments: draft.comments,
      previewedAt: draft.previewedAt,
    },
    null,
    2,
  )
}
