import { describe, expect, it } from 'vitest'
import {
  buildGroupPlanMarkdown,
  buildGroupSectionPrompt,
  collectGroupImageEntries,
  groupPromptWarnings,
  MAX_GROUP_PROMPT_CHARS,
  ORIGINALITY_GUARD,
} from './group-generation'
import type { ReverseIpCharacter, ReverseProject, TaskRecord } from './types'

const IP: ReverseIpCharacter = {
  id: 'ip-1',
  name: '小满',
  brief: '一只总在收拾残局的橘猫',
  appearance: '圆脸、短腿、左耳缺一角',
  outfit: '旧卡其围裙',
  colors: '焦糖橙 + 墨绿 + 米白',
  personality: '嘴硬心软',
  status: 'ready',
  sheetBlob: new Blob(['sheet'], { type: 'image/png' }),
  createdAt: 1,
  updatedAt: 1,
}

const project: ReverseProject = {
  version: 1,
  id: 'rp-test',
  name: '测试项目',
  items: [],
  params: { size: '1024x1024', quality: 'auto', background: 'auto', output_format: 'png' },
  sharedPrompt: 'style-only editorial illustration, muted palette, soft grain',
  stylePromptVersion: 2,
  selectedIpId: IP.id,
  articleStyle: '克制叙事',
  sourceText: '原文',
  groupPlan: {
    keywords: '低谷期重建生活',
    title: '新文章',
    article: '完整文章正文',
    groupPrompt: 'style-only editorial illustration, muted palette, soft grain',
    imageSeriesTitle: '家庭渐好七迹象',
    promptVersion: 3,
    ipId: IP.id,
    articleUpdatedAt: 2,
    visualsGeneratedAt: 3,
    sections: [
      {
        id: 'rs-1',
        title: '先让一天有落点',
        text: '第一段正文',
        imageHint: '橘猫把床铺好，窗外微光',
        imageText: '家渐好，必有话暖',
        imagePrompt: 'The orange cat makes the bed in a dim room, dawn light through the window',
      },
      {
        id: 'rs-2',
        title: '把目标缩小',
        text: '第二段正文',
        imageHint: '桌上只有一杯水和一张便签',
        imageText: '家渐好，必有账明',
        imagePrompt: 'The orange cat sits at a desk with only a glass of water and a sticky note',
      },
      {
        id: 'rs-3',
        title: '保留连接',
        text: '第三段正文',
        imageHint: '咖啡馆里两个人安静坐着',
        imageText: '家渐好，必有来往',
        imagePrompt: 'The orange cat sits quietly in a cafe across from a friend',
      },
    ],
    createdAt: 1,
    updatedAt: 3,
  },
  createdAt: 1,
  updatedAt: 1,
}

describe('buildGroupSectionPrompt', () => {
  it('内容优先：画面在最前，IP、风格和图上文案在后，不含整段中文正文', () => {
    const prompt = buildGroupSectionPrompt({
      stylePrompt: project.groupPlan!.groupPrompt,
      seriesTitle: project.groupPlan!.imageSeriesTitle ?? '',
      ip: IP,
      section: project.groupPlan!.sections[1],
      index: 1,
      total: 3,
      useIpReference: true,
    })
    expect(prompt).toContain('A single illustration for section 2 of 3')
    expect(prompt).toContain('Scene: The orange cat sits at a desk')
    expect(prompt).toContain('Main character: 小满')
    expect(prompt).toContain('Appearance: 圆脸')
    expect(prompt).toContain('Visual style: style-only editorial')
    expect(prompt).toContain('Ignore any panel, split-layout, grid or comic-page instructions')
    expect(prompt).toContain('typography treatment')
    expect(prompt).toContain('Text on image (Chinese, render exactly as written)')
    expect(prompt).toContain('Series title: 《家庭渐好七迹象》')
    expect(prompt).toContain('Main line: 家渐好，必有账明')
    expect(prompt).toContain('Only the specified Chinese text may appear')
    expect(prompt).toContain('single panel')
    expect(prompt).toContain(ORIGINALITY_GUARD)
    expect(prompt).not.toContain('第二段正文')
    expect(prompt).not.toContain('no text overlays')
    expect(prompt.indexOf('Scene:')).toBeLessThan(prompt.indexOf('Visual style:'))
    expect(prompt.indexOf('Visual style:')).toBeLessThan(prompt.indexOf('Text on image'))
  })

  it('使用参考图时提示只锁定身份，不复制设定表版式', () => {
    const withRef = buildGroupSectionPrompt({
      stylePrompt: 'style',
      seriesTitle: project.groupPlan!.imageSeriesTitle ?? '',
      ip: IP,
      section: project.groupPlan!.sections[0],
      index: 0,
      total: 3,
      useIpReference: true,
    })
    expect(withRef).toContain('character reference images only for identity')
    expect(withRef).toContain('do not reproduce the character sheet layout')

    const withoutRef = buildGroupSectionPrompt({
      stylePrompt: 'style',
      seriesTitle: project.groupPlan!.imageSeriesTitle ?? '',
      ip: IP,
      section: project.groupPlan!.sections[0],
      index: 0,
      total: 3,
      useIpReference: false,
    })
    expect(withoutRef).not.toContain('character reference images')
  })

  it('缺少 imagePrompt 时给出明确占位，不回退中文正文', () => {
    const prompt = buildGroupSectionPrompt({
      stylePrompt: 'style',
      seriesTitle: project.groupPlan!.imageSeriesTitle ?? '',
      ip: IP,
      section: { ...project.groupPlan!.sections[0], imagePrompt: '' },
      index: 0,
      total: 1,
    })
    expect(prompt).toContain('缺少画面描述')
    expect(prompt).not.toContain('第一段正文')
  })
})

describe('groupPromptWarnings', () => {
  it('超长时只提示，不截断', () => {
    const warnings = groupPromptWarnings('s'.repeat(801), 'i'.repeat(801), 'c'.repeat(MAX_GROUP_PROMPT_CHARS + 1))
    expect(warnings).toHaveLength(3)
    expect(warnings[0]).toContain('801')
  })

  it('正常长度没有警告', () => {
    expect(groupPromptWarnings('style', 'scene', 'compiled')).toEqual([])
  })

  it('系列标题和图上短句超长时提示', () => {
    const warnings = groupPromptWarnings('style', 'scene', 'compiled', '一'.repeat(17), '二'.repeat(21))
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain('系列标题')
    expect(warnings[1]).toContain('图上短句')
  })
})

describe('collectGroupImageEntries', () => {
  it('按分段顺序收集当前任务的第一张图，跳过没有任务的段', () => {
    const tasks = {
      t1: { imageIds: ['i1'] },
      t3: { imageIds: ['i3', 'i3-extra'] },
    } as unknown as Record<string, TaskRecord>
    const entries = collectGroupImageEntries(
      [
        { id: 's1', taskId: 't1' },
        { id: 's2' },
        { id: 's3', taskId: 't3' },
      ],
      tasks,
    )
    expect(entries).toEqual([
      { sectionId: 's1', sectionIndex: 0, imageId: 'i1' },
      { sectionId: 's3', sectionIndex: 2, imageId: 'i3' },
    ])
  })
})

describe('buildGroupPlanMarkdown', () => {
  it('导出 IP、纯风格、文章、分段、画面 Prompt 和最终生图 Prompt', () => {
    const markdown = buildGroupPlanMarkdown(project, IP)
    expect(markdown).toContain('# 新文章')
    expect(markdown).toContain('## 原创 IP')
    expect(markdown).toContain('小满')
    expect(markdown).toContain('完整文章正文')
    expect(markdown).toContain('图上系列标题：《家庭渐好七迹象》')
    expect(markdown).toContain('图上短句：家渐好，必有话暖')
    expect(markdown).toContain('英文画面 Prompt：The orange cat makes the bed')
    expect(markdown).toContain('style-only editorial illustration')
    expect(markdown).toContain('A single illustration for section 1 of 3')
  })

  it('没有方案时返回空字符串；没有 IP 时不编译生图 Prompt', () => {
    expect(buildGroupPlanMarkdown({ ...project, groupPlan: undefined }, IP)).toBe('')
    const noIp = buildGroupPlanMarkdown(project)
    expect(noIp).toContain('（未选择 IP）')
    expect(noIp).toContain('（未选择原创 IP，无法编译生图 Prompt）')
  })
})
