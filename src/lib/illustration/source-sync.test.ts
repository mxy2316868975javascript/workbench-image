import { describe, expect, it } from 'vitest'
import { applyUpstreamSync, detectSourceDrift } from './source-sync'
import { createEmptyProject, isPlanStale } from './project'
import { groupArticleSignature } from '../reverse-project'
import type { IllustrationProject, ReverseProject } from '../types'

function upstream(patch: { article?: string; title?: string } = {}): ReverseProject {
  return {
    version: 1,
    id: 'rp-1',
    name: '反推项目',
    items: [],
    params: { size: '1024x1024', quality: 'high', background: 'auto', output_format: 'png' },
    articleStyle: '克制、分点',
    sourceNote: {
      title: '原笔记',
      author: '作者',
      url: 'https://www.xiaohongshu.com/explore/abc',
      desc: '原笔记正文',
    },
    groupPlan: {
      keywords: '关键词',
      title: patch.title ?? '文章标题',
      article: patch.article ?? '第一段',
      sections: [],
      groupPrompt: 'style',
      createdAt: 1,
      updatedAt: 2,
      articleUpdatedAt: 2,
    },
    createdAt: 1,
    updatedAt: 2,
  }
}

function handoffProject(article = '第一段'): IllustrationProject {
  const project = createEmptyProject(1)
  const plan = upstream({ article }).groupPlan
  if (!plan) throw new Error('fixture 缺少 groupPlan')
  return {
    ...project,
    article,
    articleUpdatedAt: 1,
    planGeneratedAt: 3,
    shots: [
      {
        id: 'shot-1',
        afterParagraph: 1,
        theme: '主题',
        coreIdea: '核心',
        structure: 'Workflow',
        characterAction: '小黑搬运',
        elements: ['传送带'],
        labels: ['规则'],
        updatedAt: 1,
      },
    ],
    source: {
      kind: 'reverse',
      planId: 'rp-1',
      planSignature: groupArticleSignature(plan),
    },
  }
}

describe('detectSourceDrift', () => {
  it('没有上游引用时不提示', () => {
    const project = createEmptyProject(1)
    expect(detectSourceDrift(project, upstream()).state).toBe('none')
  })

  it('签名一致时视为未变化', () => {
    expect(detectSourceDrift(handoffProject(), upstream()).state).toBe('none')
  })

  it('上游文章变化时返回 updated', () => {
    const drift = detectSourceDrift(handoffProject('第一段'), upstream({ article: '改写后的正文' }))
    expect(drift.state).toBe('updated')
    expect(drift.upstreamTitle).toBe('文章标题')
  })

  it('上游项目不在或 id 不匹配时返回 missing', () => {
    const project = handoffProject()
    expect(detectSourceDrift(project, undefined).state).toBe('missing')
    expect(detectSourceDrift(project, { ...upstream(), id: 'rp-2' }).state).toBe('missing')
  })
})

describe('applyUpstreamSync', () => {
  it('覆盖文章并保留 shot，同时把配图策略标记为过期', () => {
    const project = handoffProject('第一段')
    const synced = applyUpstreamSync(project, upstream({ article: '上游新文章' }))
    expect(synced.article).toBe('上游新文章')
    expect(synced.shots).toHaveLength(1)
    expect(synced.source?.planSignature).toBe(
      groupArticleSignature(upstream({ article: '上游新文章' }).groupPlan!),
    )
    expect(isPlanStale(synced)).toBe(true)
  })
})
