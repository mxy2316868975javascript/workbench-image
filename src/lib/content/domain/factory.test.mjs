import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_PANEL_SIZE,
  DEFAULT_TEMPLATE_ID,
  DEFAULT_TWO_PANEL_TEMPLATE,
  DEFAULT_USER_ID,
  DEFAULT_WORKSPACE_ID,
} from '../constants.ts'
import {
  createContentPage,
  createContentPost,
  createEmptyScript,
  createPagePlan,
  createPanelSpec,
  createTextBlocks,
} from './factory.ts'

test('createEmptyScript returns all empty fields', () => {
  assert.deepEqual(createEmptyScript(), {
    topic: '',
    hook: '',
    body: '',
    turn: '',
    ending: '',
    cta: '',
  })
  assert.notEqual(createEmptyScript(), createEmptyScript())
})

test('createPanelSpec fills panel defaults without faking images', () => {
  const panel = createPanelSpec({ id: 'panel-a', index: 1 })
  assert.equal(panel.id, 'panel-a')
  assert.equal(panel.index, 1)
  assert.equal(panel.role, 'turn')
  assert.equal(panel.size, DEFAULT_PANEL_SIZE)
  assert.equal(panel.status, 'empty')
  assert.equal(panel.selectedImageId, null)
  assert.deepEqual(panel.candidateImageIds, [])
  assert.equal(panel.seed, null)
  assert.equal(panel.error, null)
  assert.equal(panel.promptOverride, '')
})

test('createPanelSpec respects explicit fields and copies arrays', () => {
  const characterIds = ['char-1']
  const props = ['伞']
  const panel = createPanelSpec({
    index: 0,
    scene: '雨夜',
    action: '回头',
    expression: '惊讶',
    background: '霓虹',
    composition: '中景',
    textZone: '右上',
    characterIds,
    props,
  })
  characterIds.push('char-2')
  props.push('包')
  assert.equal(panel.role, 'hook')
  assert.equal(panel.scene, '雨夜')
  assert.deepEqual(panel.characterIds, ['char-1'])
  assert.deepEqual(panel.props, ['伞'])
})

test('createPagePlan keeps a two-item task tuple', () => {
  const plan = createPagePlan({ pageId: 'page-a', title: '页标题', goal: '目标', panelTasks: ['钩子', '反转'] })
  assert.deepEqual(plan, {
    pageId: 'page-a',
    title: '页标题',
    goal: '目标',
    panelTasks: ['钩子', '反转'],
  })
  assert.deepEqual(createPagePlan().panelTasks, ['', ''])
  assert.equal(createPagePlan().pageId, 'page-1')
})

test('createTextBlocks maps template zones to the two panels', () => {
  const page = createContentPage({ id: 'page-a' })
  const blocks = createTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, page.panels, 'page-a')
  assert.equal(blocks.length, 4)
  assert.deepEqual(
    blocks.map((block) => block.role),
    ['title', 'body', 'title', 'body'],
  )
  assert.deepEqual(
    blocks.map((block) => block.panelId),
    ['page-a-panel-1', 'page-a-panel-1', 'page-a-panel-2', 'page-a-panel-2'],
  )
  assert.equal(blocks[0].id, 'page-a-text-panel-1-title')
  assert.equal(blocks[0].fontToken, 'titleFont')
  assert.equal(blocks[1].fontToken, 'bodyFont')
  assert.equal(blocks[0].content, '')
  assert.equal(blocks[0].width, DEFAULT_TWO_PANEL_TEMPLATE.textZones[0].width)
})

test('createContentPage builds one cover page with two panels', () => {
  const page = createContentPage({ id: 'page-a', order: 2 })
  assert.equal(page.id, 'page-a')
  assert.equal(page.role, 'cover')
  assert.equal(page.order, 2)
  assert.equal(page.templateId, DEFAULT_TEMPLATE_ID)
  assert.equal(page.panels.length, 2)
  assert.deepEqual(
    page.panels.map((panel) => panel.index),
    [0, 1],
  )
  assert.deepEqual(
    page.panels.map((panel) => panel.role),
    ['hook', 'turn'],
  )
  assert.deepEqual(
    page.panels.map((panel) => panel.id),
    ['page-a-panel-1', 'page-a-panel-2'],
  )
  assert.equal(page.textBlocks.length, 4)
  assert.deepEqual(page.imageIds, [])
  assert.equal(page.composedImageId, null)
  assert.equal(page.qaStatus, 'pending')
})

test('createContentPost creates a draft with one page, two panels and local defaults', () => {
  const post = createContentPost({ id: 'post-a', pageId: 'page-a', title: ' 新的图文 ', now: 1234 })
  assert.equal(post.id, 'post-a')
  assert.equal(post.title, '新的图文')
  assert.equal(post.status, 'draft')
  assert.equal(post.workspaceId, DEFAULT_WORKSPACE_ID)
  assert.equal(post.createdBy, DEFAULT_USER_ID)
  assert.equal(post.updatedBy, DEFAULT_USER_ID)
  assert.equal(post.visibility, 'private')
  assert.equal(post.ipCharacterId, null)
  assert.equal(post.version, 1)
  assert.equal(post.createdAt, 1234)
  assert.equal(post.updatedAt, 1234)
  assert.deepEqual(post.script, createEmptyScript())
  assert.deepEqual(post.caption, '')
  assert.deepEqual(post.tags, [])
  assert.equal(post.pages.length, 1)
  assert.equal(post.pages[0].id, 'page-a')
  assert.equal(post.pages[0].panels.length, 2)
  assert.equal(post.coverPageId, 'page-a')
  assert.equal(post.pagePlan.length, 1)
  assert.equal(post.pagePlan[0].pageId, 'page-a')
  assert.equal(post.pagePlan[0].title, '新的图文')
})

test('createContentPost applies commercial overrides and fallback title', () => {
  const post = createContentPost({
    title: '   ',
    ipCharacterId: 'char-1',
    workspaceId: 'team',
    createdBy: 'alice',
    visibility: 'workspace',
    now: 9,
  })
  assert.equal(post.title, '未命名图文')
  assert.equal(post.ipCharacterId, 'char-1')
  assert.equal(post.workspaceId, 'team')
  assert.equal(post.createdBy, 'alice')
  assert.equal(post.updatedBy, 'alice')
  assert.equal(post.visibility, 'workspace')
})

test('generated ids are unique across posts', () => {
  const first = createContentPost({ now: 1 })
  const second = createContentPost({ now: 1 })
  assert.notEqual(first.id, second.id)
  assert.notEqual(first.pages[0].id, second.pages[0].id)
  assert.notEqual(first.pages[0].panels[0].id, second.pages[0].panels[0].id)
})
