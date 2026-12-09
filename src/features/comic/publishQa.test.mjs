import assert from 'node:assert/strict'
import test from 'node:test'
import { createDefaultComicDraft, createPageDraft } from '../../lib/comic.ts'
import { checkPublish } from './publishQa.ts'

function completeDraft() {
  const draft = createDefaultComicDraft()
  draft.pages = [createPageDraft('p1'), createPageDraft('p2'), createPageDraft('p3')]
  for (const page of draft.pages) {
    for (const panel of page.panels) {
      panel.title = '标题'
      panel.action = '趴在桌上'
      panel.expression = '半睁眼'
      panel.selectedImageId = 'img-1'
    }
  }
  draft.publish = {
    title: '大运未到，先垫桌脚',
    caption: '今天也没有等到大运，但桌脚先平了。',
    tags: ['古风', '摆烂', '治愈', '日常', '漫画'],
    coverImageId: 'cover-1',
    generatedAt: 1,
    qaConfirmedHash: null,
    qaConfirmedAt: null,
    exportedHash: null,
    exportedAt: null,
  }
  return draft
}

test('完整发布包通过 QA', () => {
  const result = checkPublish(completeDraft())
  assert.equal(result.passed, true)
  assert.equal(result.blockers.length, 0)
})

test('缺标题、封面、标签或内页图会阻断导出', () => {
  const draft = completeDraft()
  draft.publish.title = ''
  draft.publish.coverImageId = null
  draft.publish.tags = ['古风']
  draft.pages[0].panels[0].selectedImageId = null
  draft.pages[0].panels[1].action = ''

  const result = checkPublish(draft)
  assert.equal(result.passed, false)
  const ids = result.blockers.map((item) => item.id)
  assert.ok(ids.includes('note-title'))
  assert.ok(ids.includes('note-cover'))
  assert.ok(ids.includes('note-tags'))
  assert.ok(ids.includes('page-images'))
  assert.ok(ids.includes('page-performance'))
})

test('页数越界会阻断导出', () => {
  const draft = completeDraft()
  draft.pages = [createPageDraft('p1')]
  const result = checkPublish(draft)
  assert.equal(result.passed, false)
  assert.ok(result.blockers.some((item) => item.id === 'note-pages'))
})

test('人工确认后 manual 检查变为通过', () => {
  const result = checkPublish(completeDraft(), { manualConfirmed: true })
  const manual = result.checks.filter((item) => item.id.startsWith('manual-'))
  assert.equal(manual.length, 3)
  assert.ok(manual.every((item) => item.status === 'passed'))
  assert.equal(result.passed, true)
})

test('英文项目使用 60 字符标题和 2200 字符正文上限', () => {
  const draft = completeDraft()
  draft.contentLanguage = 'en'
  draft.publish.title = 'A'.repeat(50)
  draft.publish.caption = 'B'.repeat(1500)

  const en = checkPublish(draft)
  assert.equal(en.checks.find((item) => item.id === 'note-title')?.status, 'passed')
  assert.equal(en.checks.find((item) => item.id === 'note-caption')?.status, 'passed')

  draft.contentLanguage = 'zh'
  const zh = checkPublish(draft)
  assert.equal(zh.checks.find((item) => item.id === 'note-title')?.status, 'failed')
  assert.equal(zh.checks.find((item) => item.id === 'note-caption')?.status, 'failed')
})

test('分发提醒只警告，不阻断导出', () => {
  const draft = completeDraft()
  draft.distribution = {
    persona: 'AI 开发者的打工人情感漫画',
    audience: '互联网打工人',
    searchTerms: ['打工人', '发薪日'],
    interactionPrompt: '',
  }
  draft.script.brief = {
    claim: '发薪日前一周最难熬',
    audience: '互联网打工人',
    emotion: '无奈',
    action: '共鸣',
    keywords: [],
    distribution: {
      audienceKeywords: ['打工人'],
      sceneKeywords: ['发薪日前'],
      categoryKeywords: ['情感漫画'],
      tension: '越省钱越焦虑',
      interactionQuestion: '你最近一次想摆烂是什么时候？',
    },
  }
  draft.publish.title = '打工人的发薪日前一周'
  draft.publish.caption = '打工人发薪日前一周，钱包已经空了。\n你最近一次想摆烂是什么时候？'
  draft.publish.tags = ['打工人', '发薪日', '周一上班', '情感漫画', '摆烂']

  const ok = checkPublish(draft)
  assert.equal(ok.passed, true)
  assert.equal(ok.checks.find((item) => item.id === 'distribution-title')?.status, 'passed')
  assert.equal(ok.checks.find((item) => item.id === 'distribution-tags')?.status, 'passed')
  assert.equal(ok.checks.find((item) => item.id === 'distribution-interaction')?.status, 'passed')

  draft.publish.title = '大运未到'
  draft.publish.caption = '今天也没有等到大运。'
  draft.publish.tags = ['情感', '漫画', '治愈', '日常', '生活']
  const warned = checkPublish(draft)
  assert.equal(warned.passed, true)
  assert.equal(warned.checks.find((item) => item.id === 'distribution-title')?.status, 'warn')
  assert.equal(warned.checks.find((item) => item.id === 'distribution-tags')?.status, 'warn')
  assert.equal(warned.checks.find((item) => item.id === 'distribution-interaction')?.status, 'warn')
})
