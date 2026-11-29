import { describe, expect, it } from 'vitest'
import { sanitizeGroupPlan, sanitizeProject } from './reverse-project'

function blob(type = 'image/webp') {
  return new Blob(['image'], { type })
}

function rawProject(extra: Record<string, unknown> = {}) {
  return {
    version: 1 as const,
    id: 'rp_test',
    name: 'test',
    items: [
      {
        id: 'ri_1',
        position: 0,
        sourceBlob: blob(),
        sourceThumb: blob(),
        prompt: '',
        status: 'uploaded' as const,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    params: {
      size: '1024x1024',
      quality: 'auto',
      background: 'auto',
      output_format: 'png',
    },
    createdAt: 1,
    updatedAt: 1,
    ...extra,
  }
}

describe('sanitizeProject', () => {
  it('保留新字段，旧项目没有新字段也能加载', () => {
    const old = sanitizeProject(rawProject())
    expect(old?.sharedPrompt).toBeUndefined()

    const project = sanitizeProject(
      rawProject({
        sharedPrompt: 'shared',
        stylePromptVersion: 2,
        selectedIpId: 'ip_1',
        articleStyle: 'style',
        sourceText: 'source',
        suggestedSections: 7,
        sourceNote: {
          title: '小红书标题',
          author: '作者',
          url: 'https://www.xiaohongshu.com/explore/abc',
          desc: '小红书正文',
        },
        groupPlan: {
          keywords: 'topic',
          title: 'title',
          article: 'article',
          sections: [{
            title: '1',
            text: 'text',
            imageHint: 'hint',
            imageText: '家渐好，必有话暖',
            imagePrompt: 'English scene',
          }],
          groupPrompt: 'prompt',
          imageSeriesTitle: '家庭渐好七迹象',
          promptVersion: 3,
          outputMode: 'xiaohei',
          illustrationProjectId: 'ilp_1',
          ipId: 'ip_1',
          articleUpdatedAt: 3,
          visualsGeneratedAt: 4,
          createdAt: 2,
          updatedAt: 4,
        },
      }),
    )
    expect(project?.sharedPrompt).toBe('shared')
    expect(project?.stylePromptVersion).toBe(2)
    expect(project?.selectedIpId).toBe('ip_1')
    expect(project?.sourceNote?.desc).toBe('小红书正文')
    expect(project?.groupPlan?.promptVersion).toBe(3)
    expect(project?.groupPlan?.outputMode).toBe('xiaohei')
    expect(project?.groupPlan?.illustrationProjectId).toBe('ilp_1')
    expect(project?.groupPlan?.imageSeriesTitle).toBe('家庭渐好七迹象')
    expect(project?.groupPlan?.ipId).toBe('ip_1')
    expect(project?.groupPlan?.sections[0].imageText).toBe('家渐好，必有话暖')
    expect(project?.groupPlan?.sections[0].imagePrompt).toBe('English scene')
    expect(project?.groupPlan?.visualsGeneratedAt).toBe(4)
  })

  it('超过十张的项目也能完整恢复', () => {
    const raw = rawProject({
      items: Array.from({ length: 15 }, (_, index) => ({
        id: `ri_${index}`,
        position: index,
        sourceBlob: blob(),
        sourceThumb: blob(),
        prompt: '',
        status: 'uploaded' as const,
        createdAt: index,
        updatedAt: index,
      })),
    })
    expect(sanitizeProject(raw)?.items).toHaveLength(15)
  })

  it('非法组图策划会被丢弃', () => {
    const project = sanitizeProject(rawProject({ groupPlan: { groupPrompt: 'prompt', sections: [] } }))
    expect(project?.groupPlan).toBeUndefined()
  })
})

describe('sanitizeGroupPlan', () => {
  it('限制最多十段并丢弃空段', () => {
    const plan = sanitizeGroupPlan({
      keywords: 'k',
      title: 't',
      article: 'a',
      groupPrompt: 'p',
      sections: [{ title: '', text: '' }, ...Array.from({ length: 12 }, (_, i) => ({ title: `${i}`, text: `${i}` }))],
    })
    expect(plan?.sections).toHaveLength(10)
  })

  it('旧方案补空 imagePrompt，并保留正文兜底', () => {
    const plan = sanitizeGroupPlan({
      groupPrompt: 'p',
      sections: [{ title: '1', text: '正文' }],
    })
    expect(plan?.promptVersion).toBeUndefined()
    expect(plan?.sections[0].imagePrompt).toBe('')
    expect(plan?.sections[0].imageText).toBe('')
    expect(plan?.sections[0].imageHint).toBe('正文')
  })

  it('新方案缺少 imageHint 时不回退正文，等待重新生成画面', () => {
    const plan = sanitizeGroupPlan({
      promptVersion: 3,
      imageSeriesTitle: '七迹象',
      groupPrompt: 'p',
      sections: [{ title: '1', text: '正文' }],
    })
    expect(plan?.imageSeriesTitle).toBe('七迹象')
    expect(plan?.sections[0].imageHint).toBe('')
    expect(plan?.sections[0].imageText).toBe('')
    expect(plan?.sections[0].imagePrompt).toBe('')
  })
})
