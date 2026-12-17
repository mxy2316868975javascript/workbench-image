import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGrowthJson,
  buildGrowthMarkdown,
  buildScheduleCsv,
  growthPostBasename,
  growthProjectTitle,
} from './export.ts'
import { createGrowthDraft } from './types.ts'

function sampleDraft() {
  const draft = createGrowthDraft()
  draft.title = ''
  draft.nicheInput = 'AI 生产力'
  draft.nicheBrief = {
    niche: 'AI 生产力工具',
    audience: '独立开发者',
    pillars: ['工具测评', '工作流'],
    keywords: ['ai tools', 'productivity'],
    positioning: '帮独立开发者用 AI 少加班',
  }
  draft.account = {
    displayName: 'AI 省时站',
    username: 'ai_saver',
    bio: '用 AI 少加班',
    logoPrompt: 'minimal bolt logo',
  }
  draft.researchSummary = ['开头先给结果']
  draft.posts = [
    {
      id: 'p1',
      referenceId: null,
      hook: '三条命令省两小时',
      caption: '第一段\n第二段',
      tags: ['ai', 'productivity'],
      cta: '收藏备用',
      imagePrompt: 'clean desk setup',
      imageTitle: '三条命令省两小时',
      imageSubtitle: '开发者效率清单',
      imagePoints: ['用别名减少重复输入', '批处理串联任务', '每周复盘耗时'],
      imageId: 'img-1',
      imageStatus: 'done',
      imageError: null,
      imageCheck: { matched: true, missing: [], extra: [], mismatched: [] },
      contentVersion: 'v1',
    },
  ]
  draft.schedule = [{ postId: 'p1', day: 1, time: '19:00' }]
  draft.startDate = '2026-12-17'
  draft.maintenance = {
    replies: [{ scenario: '求链接', reply: '看简介链接' }],
    checklist: ['每天回复评论'],
  }
  draft.monetization = {
    options: [
      { kind: 'digital', title: '模板包', firstStep: '先做一页模板', notes: '定价 $9' },
      { kind: 'affiliate', title: '工具联盟', firstStep: '申请联盟', notes: '标注推广' },
      { kind: 'brand', title: '品牌喊话', firstStep: '整理案例', notes: '先接小单' },
    ],
    selectedKind: 'digital',
  }
  return draft
}

test('项目标题优先自定义名，其次领域，最后默认值', () => {
  const draft = sampleDraft()
  assert.equal(growthProjectTitle(draft), 'AI 生产力工具')
  draft.title = '  我的项目  '
  assert.equal(growthProjectTitle(draft), '我的项目')
  assert.equal(growthProjectTitle(createGrowthDraft()), '内容增长项目')
})

test('帖子导出文件名为两位数序号', () => {
  assert.equal(growthPostBasename(0), 'post-01')
  assert.equal(growthPostBasename(11), 'post-12')
})

test('Markdown 包含定位、账号、对标、排期、维护和变现区块', () => {
  const markdown = buildGrowthMarkdown(sampleDraft())
  for (const header of ['## 账号包装', '## 对标共性', '## 发布排期', '## 运营维护', '## 变现方案']) {
    assert.equal(markdown.includes(header), true, `缺少 ${header}`)
  }
  assert.equal(markdown.includes('三条命令省两小时'), true)
  assert.equal(markdown.includes('图上主标题：三条命令省两小时'), true)
  assert.equal(markdown.includes('图上要点：'), true)
  assert.equal(markdown.includes('用别名减少重复输入'), true)
  assert.equal(markdown.includes('图上文字校对：文字校对通过'), true)
  assert.equal(markdown.includes('#ai #productivity'), true)
  assert.equal(markdown.includes('（已选）'), true)
})

test('JSON 带排期日期和帖子序号', () => {
  const payload = JSON.parse(buildGrowthJson(sampleDraft()))
  assert.equal(payload.schedule[0].date, '2026-12-17')
  assert.equal(payload.schedule[0].time, '19:00')
  assert.equal(payload.schedule[0].image, 'images/post-01')
  assert.equal(payload.posts[0].index, 0)
  assert.equal(payload.posts[0].imageTitle, '三条命令省两小时')
  assert.equal(payload.posts[0].imagePoints.length, 3)
  assert.equal(payload.posts[0].imageCheck.matched, true)
  assert.equal(payload.niche.niche, 'AI 生产力工具')
})

test('CSV 正确转义逗号、引号和换行', () => {
  const draft = sampleDraft()
  draft.posts[0].caption = '第一行, "带引号"\n第二行'
  const csv = buildScheduleCsv(draft, { p1: 'images/post-01.png' })
  assert.equal(csv.startsWith('day,date,time,post_id,hook,caption,tags,cta,image\n'), true)
  assert.equal(csv.includes('"第一行, ""带引号""\n第二行"'), true)
  assert.equal(csv.trimEnd().endsWith('images/post-01.png'), true)
})
