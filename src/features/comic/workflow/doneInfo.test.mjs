import assert from 'node:assert/strict'
import test from 'node:test'
import { createDefaultComicDraft, createPageDraft } from '../../../lib/comic.ts'
import { buildComicDoneInfo, buildPublishClipboard, renderDoneInfoSection } from './doneInfo.ts'

function panel(overrides = {}) {
  return {
    headline: '标题',
    scene: '书桌',
    action: '趴着',
    expression: '半睁眼',
    shot: '近景',
    composition: '居中',
    props: '桌脚',
    ...overrides,
  }
}

function sampleDraft() {
  const draft = createDefaultComicDraft()
  draft.style = '手绘水彩，奶油色纸张'
  draft.quality = 'medium'
  draft.candidateCount = 2
  draft.imageOptions.seedMode = 'fixed'
  draft.imageOptions.seed = 42
  draft.cast = [{ id: 'cast-1', cardId: 'card-1', name: '鹅', description: '白色鹅，橘色喙', referenceIds: ['ref-1'] }]
  draft.note = { title: '原笔记标题', desc: '原笔记描述', tags: ['日常', '漫画'] }
  draft.script.source = '第一行正文\n第二行正文'
  draft.script.brief = {
    claim: '大运未到',
    audience: '打工人',
    emotion: '丧萌',
    action: '转发',
    keywords: ['摆烂', '治愈'],
  }
  draft.script.beats = [{ id: 'beat-1', purpose: 'hook', summary: '先垫桌脚', emotion: '无奈' }]
  draft.script.pagePlan = [{ id: 'page-1', beatIds: ['beat-1'], title: '垫桌脚', goal: '引出主题' }]
  draft.script.storyboard = [
    { pageId: 'page-1', panels: [panel(), panel({ headline: '下格标题' })] },
    { pageId: 'page-2', panels: [panel(), panel()] },
    { pageId: 'page-3', panels: [panel(), panel()] },
  ]
  draft.pages = [createPageDraft('page-1'), createPageDraft('page-2'), createPageDraft('page-3')]
  for (const [index, page] of draft.pages.entries()) {
    for (const [slot, item] of page.panels.entries()) {
      item.title = `第 ${index + 1} 页第 ${slot + 1} 格标题`
      item.scene = '书桌'
      item.action = '趴着'
      item.expression = '半睁眼'
      item.shot = '近景'
      item.composition = '居中'
      item.props = '桌脚'
      item.selectedImageId = 'img-1'
      item.castIds = ['cast-1']
      item.referenceIds = ['ref-1']
    }
  }
  draft.pages[0].panels[0].promptOverride = '自定义提示词\n第二行'
  draft.publish = {
    title: '大运未到',
    caption: '今天也没有等到大运。',
    tags: ['#古风', '摆烂', '治愈', '日常', '漫画'],
    coverImageId: 'cover-1',
    generatedAt: 1,
    qaConfirmedHash: 'hash',
    qaConfirmedAt: 1_700_000_000_000,
    exportedHash: 'hash',
    exportedAt: 1_700_000_100_000,
  }
  return draft
}

test('完成节点按顺序汇总全部非图片信息', () => {
  const info = buildComicDoneInfo(sampleDraft(), '测试项目')
  assert.deepEqual(
    info.sections.map((section) => section.id),
    ['basic', 'cast', 'source', 'brief', 'beats', 'pagePlan', 'storyboard', 'pages', 'publish', 'qa'],
  )

  assert.match(info.text, /^# 漫画项目：测试项目/)
  assert.match(info.text, /- 画风：手绘水彩，奶油色纸张/)
  assert.match(info.text, /- 质量：中/)
  assert.match(info.text, /- 种子：固定 42/)
  assert.match(info.text, /### 1\. 鹅/)
  assert.match(info.text, /- 描述：白色鹅，橘色喙/)
  assert.match(info.text, /### 原笔记/)
  assert.match(info.text, /- 标签：#日常 #漫画/)
  assert.match(info.text, /### 正文 \/ 文案\n第一行正文\n第二行正文/)
  assert.match(info.text, /- 核心观点：大运未到/)
  assert.match(info.text, /- 关键词：摆烂、治愈/)
  assert.match(info.text, /### 1\. 钩子\n- 摘要：先垫桌脚/)
  assert.match(info.text, /### 1\. 垫桌脚\n- 目标：引出主题\n- 关联转折：1\. 先垫桌脚/)
  assert.match(info.text, /### 第 1 页 · 上格\n- 标题：标题/)
  assert.match(info.text, /- 画面标题：第 1 页第 1 格标题/)
  assert.match(info.text, /- 出场角色：鹅/)
  assert.match(info.text, /- 提示词覆盖：自定义提示词\n {2}第二行/)
  assert.match(info.text, /- 标题：大运未到/)
  assert.match(info.text, /- 标签：#古风 #摆烂 #治愈 #日常 #漫画/)
  assert.match(info.text, /- 人工确认：/)
  assert.match(info.text, /- 最近导出：/)
})

test('单个分区文本自带标题与缩进，便于直接粘贴', () => {
  const info = buildComicDoneInfo(sampleDraft(), '测试项目')
  const brief = info.sections.find((section) => section.id === 'brief')
  assert.ok(brief)
  const text = renderDoneInfoSection(brief)
  assert.match(text, /^## 内容简报/)
  assert.match(text, /- 目标读者：打工人/)
})

test('空草稿跳过没有内容的分区', () => {
  const info = buildComicDoneInfo(createDefaultComicDraft(), '')
  assert.deepEqual(
    info.sections.map((section) => section.id),
    ['basic', 'cast', 'pages', 'qa'],
  )
  assert.match(info.text, /^# 漫画项目：未命名项目/)
  assert.equal(info.text.includes('原笔记'), false)
  assert.equal(info.text.includes('内容简报'), false)
})

test('没有标签时不输出空的标签行', () => {
  const draft = sampleDraft()
  draft.note = null
  draft.publish.tags = []
  const info = buildComicDoneInfo(draft, '无标签项目')
  assert.equal(info.text.includes('- 标签：\n'), false)
})

test('发布标题、正文和标签可以按纯文本复制', () => {
  const publish = buildPublishClipboard(sampleDraft())
  assert.equal(publish.title, '大运未到')
  assert.equal(publish.caption, '今天也没有等到大运。')
  assert.equal(publish.tags, '#古风 #摆烂 #治愈 #日常 #漫画')
  assert.equal(publish.captionWithTags, '今天也没有等到大运。\n\n#古风 #摆烂 #治愈 #日常 #漫画')
  assert.equal(publish.combined, '大运未到\n\n今天也没有等到大运。\n\n#古风 #摆烂 #治愈 #日常 #漫画')
})

test('标签去重并补齐 #，空文案的组合为空', () => {
  const draft = createDefaultComicDraft()
  assert.equal(buildPublishClipboard(draft).combined, '')
  assert.equal(buildPublishClipboard(draft).captionWithTags, '')
  draft.publish.tags = ['#摆烂', '摆烂', ' 治愈 ']
  assert.equal(buildPublishClipboard(draft).tags, '#摆烂 #治愈')
})
