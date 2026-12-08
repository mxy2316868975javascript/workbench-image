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
