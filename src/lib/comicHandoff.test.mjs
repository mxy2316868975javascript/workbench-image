import assert from 'node:assert/strict'
import test from 'node:test'
import { pagesFromStoryboard } from './comic.ts'
import { isScriptStepComplete } from './comicScriptState.ts'
import { buildNoteContent, groupContentPages } from './noteContent.ts'

function contentWithSentences(count) {
  const desc = Array.from({ length: count }, (_, index) => `第${index + 1}句。`).join('')
  return buildNoteContent({ url: '', title: `${count} 段测试`, desc, author: '', tags: [], images: [] }, [])
}

test('23 segments become 11 complete two-panel pages with a complete storyboard', () => {
  const content = contentWithSentences(23)
  const pages = groupContentPages(content, 'verbatim')
  const storyboard = pages.map((page, pageIndex) => ({
    pageId: page.id,
    panels: [0, 1].map((slot) => ({
      headline: page.units[slot]?.text ?? '',
      action: page.units[slot] ? `动作 ${pageIndex + 1}-${slot + 1}` : '',
      expression: page.units[slot] ? '表情' : '',
      scene: page.units[slot] ? `场景 ${pageIndex + 1}-${slot + 1}` : '',
      shot: '中景',
      composition: '偏左',
      props: '道具',
    })),
  }))
  const pagePlan = pages.map((page, index) => ({
    id: page.id,
    beatIds: [`beat-${index + 1}`],
    title: page.title,
    goal: page.title,
  }))
  const script = {
    source: content.segments.map((segment) => segment.text).join('\n'),
    brief: { claim: '标题', audience: '读者', emotion: '共鸣', action: '收藏', keywords: [] },
    beats: pages.map((_, index) => ({
      id: `beat-${index + 1}`,
      purpose: index === 0 ? 'hook' : index === pages.length - 1 ? 'cta' : 'example',
      summary: `第 ${index + 1} 页`,
      emotion: '共鸣',
    })),
    pagePlan,
    storyboard,
  }
  const draftPages = pagesFromStoryboard(storyboard, [])

  assert.equal(pages.length, 11)
  assert.equal(storyboard.length, 11)
  assert.ok(
    pages.every((page) => page.units.length === 2),
    '每一页都必须有两个内容单元',
  )
  assert.ok(
    storyboard.every((page) => page.panels.every((panel) => panel.headline.trim() && panel.scene.trim())),
    'storyboard 不能有空格',
  )
  assert.equal(isScriptStepComplete(script, 'pagePlan'), true)
  assert.equal(isScriptStepComplete(script, 'storyboard'), true)

  assert.equal(draftPages.length, 11)
  assert.ok(
    draftPages.every((page) => page.panels.every((panel) => panel.title.trim() && panel.scene.trim())),
    '画布页面不能有空格',
  )

  const pageIds = draftPages.map((page) => page.id)
  assert.deepEqual(
    pagePlan.map((page) => page.id),
    pageIds,
  )
  assert.deepEqual(
    storyboard.map((page) => page.pageId),
    pageIds,
  )

  const allTitleText = draftPages.flatMap((page) => page.panels.map((panel) => panel.title)).join('\n')
  for (let index = 1; index <= 23; index += 1) {
    assert.ok(allTitleText.includes(`第${index}句。`), `第 ${index} 句不能丢`)
  }
  assert.match(draftPages.at(-1).panels[1].title, /第22句。[\s\S]*第23句。/)
})
