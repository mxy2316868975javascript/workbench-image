import { describe, expect, it } from 'vitest'
import { buildHandoffStyleBrief, buildIllustrationProjectFromReverse } from './reverse-handoff'
import type { GroupIpProfile } from './ip-studio/types'
import type { ReverseGroupPlan, ReverseProject } from './types'

const IP: GroupIpProfile = {
  id: 'ip-demo',
  name: '小蓝',
  brief: '一个蓝色的小操作员',
  appearance: '圆脸、短发、蓝色工装',
  outfit: '蓝色背带裤',
  colors: '蓝色 + 白色',
  personality: '冷静、认真',
  styleNote: '这一项不应进入最终 Prompt',
  sheetBlob: new Blob(['anchor'], { type: 'image/png' }),
  anchorAssetId: 'anchor-1',
  specVersion: 'v3',
  styleId: 'IP-04',
  updatedAt: 3,
  legacy: false,
  verified: true,
}

const PROJECT: ReverseProject = {
  version: 1,
  id: 'rp-1',
  name: '家道衰微的7个征兆',
  items: [],
  params: { size: '1024x1024', quality: 'high', background: 'auto', output_format: 'png' },
  sharedPrompt: '3D glossy commercial poster style, gradient background',
  articleStyle: '克制、分点、结尾提问',
  sourceText: '小红书正文',
  sourceNote: {
    title: '家道衰微的7个征兆',
    author: '鹅叔',
    url: 'https://www.xiaohongshu.com/explore/abc',
    desc: '一家人过日子，最怕几个征兆同时出现。',
  },
  sharedAnalysis: {
    anchors: ['主体'],
    subject: '原笔记的一家人',
    style: '3D 商业海报',
    composition: '左右对比 + 三个分点',
    lens: '',
    depth: '',
    lighting: '',
    color: '',
    texture: '',
    mood: '',
    postprocess: '',
    text: '',
    negative: '',
  },
  createdAt: 1,
  updatedAt: 2,
}

const PLAN: ReverseGroupPlan = {
  keywords: '家庭',
  title: '家庭渐好的七个迹象',
  article: '第一段。\n\n第二段。',
  sections: [],
  groupPrompt: PROJECT.sharedPrompt ?? '',
  promptVersion: 3,
  outputMode: 'xiaohei',
  articleUpdatedAt: 10,
  createdAt: 1,
  updatedAt: 10,
}

describe('buildHandoffStyleBrief', () => {
  it('只带文案风格和原笔记构图，不带 sharedPrompt 的视觉风格', () => {
    const brief = buildHandoffStyleBrief(PROJECT) ?? ''
    expect(brief).toContain('克制、分点、结尾提问')
    expect(brief).toContain('左右对比 + 三个分点')
    expect(brief).not.toContain('3D glossy')
    expect(brief).not.toContain('gradient')
  })
})

describe('buildIllustrationProjectFromReverse', () => {
  it('把文章、来源和 IP approved_anchor 映射成正文配图项目', () => {
    const project = buildIllustrationProjectFromReverse({ reverseProject: PROJECT, plan: PLAN, ip: IP })
    expect(project.title).toBe('家庭渐好的七个迹象')
    expect(project.article).toBe(PLAN.article)
    expect(project.shots).toEqual([])
    expect(project.autoQa).toBe(true)
    expect(project.useIpReference).toBe(true)
    expect(project.ip).toMatchObject({
      mode: 'custom',
      id: 'ip-demo',
      name: '小蓝',
      appearance: '圆脸、短发、蓝色工装',
      sheetMime: 'image/png',
    })
    expect(project.ip.sheetBlob).toBe(IP.sheetBlob)
    expect(project.source).toMatchObject({
      kind: 'xhs',
      title: '家道衰微的7个征兆',
      author: '鹅叔',
      url: 'https://www.xiaohongshu.com/explore/abc',
      caption: '一家人过日子，最怕几个征兆同时出现。',
      articleStyle: '克制、分点、结尾提问',
    })
    expect(project.source?.styleBrief).toContain('左右对比 + 三个分点')
    expect(project.source?.styleBrief).not.toContain('3D glossy')
  })

  it('没有小红书 URL 时来源标记为反推', () => {
    const project = buildIllustrationProjectFromReverse({
      reverseProject: { ...PROJECT, sourceNote: undefined },
      plan: PLAN,
      ip: IP,
    })
    expect(project.source?.kind).toBe('reverse')
  })

  it('没有原创 IP 时回落小黑，不阻塞配图', () => {
    const project = buildIllustrationProjectFromReverse({ reverseProject: PROJECT, plan: PLAN })
    expect(project.ip.mode).toBe('xiaohei')
    expect(project.ip.name).toBe('小黑')
    expect(project.useIpReference).toBe(false)
  })

  it('记录上游项目 id 与文章签名，供配图侧检测更新', () => {
    const project = buildIllustrationProjectFromReverse({ reverseProject: PROJECT, plan: PLAN })
    expect(project.source?.planId).toBe(PROJECT.id)
    expect(project.source?.planSignature).toContain(PLAN.title)
    expect(project.source?.planSignature).toContain(PLAN.article)
  })
})
