import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_TWO_PANEL_TEMPLATE } from '../constants.ts'
import { blockColor, blockFontFamily, buildTextBlocks, resolvePageTextBlocks, seedFromPost } from './template.ts'

function makePanel(index, id) {
  return {
    id,
    index,
    role: index === 0 ? 'hook' : 'turn',
    scene: '',
    characterIds: [],
    action: '',
    expression: '',
    props: [],
    background: '',
    composition: '',
    textZone: '',
    negativePrompt: '',
    size: '1024x1536',
    promptOverride: '',
    seed: null,
    status: 'empty',
    selectedImageId: null,
    candidateImageIds: [],
    error: null,
  }
}

function makePage(patch = {}) {
  return {
    id: 'page-1',
    role: 'cover',
    order: 0,
    templateId: DEFAULT_TWO_PANEL_TEMPLATE.id,
    panels: [makePanel(0, 'page-1-panel-1'), makePanel(1, 'page-1-panel-2')],
    textBlocks: [],
    imageIds: [],
    composedImageId: null,
    qaStatus: 'pending',
    ...patch,
  }
}

function makePost(page, patch = {}) {
  return {
    id: 'post-1',
    title: '文章标题',
    ipCharacterId: null,
    status: 'draft',
    script: { topic: '选题', hook: '钩子句', body: '展开正文', turn: '反转句', ending: '收尾句', cta: '关注' },
    pagePlan: [{ pageId: 'page-1', title: '页面一', goal: '', panelTasks: ['任务一', '任务二'] }],
    pages: [page],
    caption: '',
    tags: [],
    coverPageId: page.id,
    version: 1,
    createdAt: 0,
    updatedAt: 0,
    workspaceId: 'local',
    createdBy: 'local',
    updatedBy: 'local',
    visibility: 'private',
    ...patch,
  }
}

test('builds text blocks from template zones and seeds panel ids', () => {
  const page = makePage()
  const blocks = buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, page, {
    panels: [
      { title: '标题一', body: '正文一' },
      { title: '标题二', body: '正文二' },
    ],
  })

  assert.equal(blocks.length, 4)
  assert.deepEqual(
    blocks.map((block) => block.panelId),
    ['page-1-panel-1', 'page-1-panel-1', 'page-1-panel-2', 'page-1-panel-2'],
  )
  assert.deepEqual(
    blocks.map((block) => block.role),
    ['title', 'body', 'title', 'body'],
  )
  assert.deepEqual(
    blocks.map((block) => block.content),
    ['标题一', '正文一', '标题二', '正文二'],
  )
  assert.equal(blocks[0].id, 'page-1-panel-1-title')
  assert.equal(blocks[0].fontToken, DEFAULT_TWO_PANEL_TEMPLATE.tokens.titleFont)
  assert.equal(blocks[0].colorToken, DEFAULT_TWO_PANEL_TEMPLATE.tokens.titleColor)
})

test('keeps edited copy while template geometry wins', () => {
  const zone = DEFAULT_TWO_PANEL_TEMPLATE.textZones[0]
  const page = makePage({
    textBlocks: [
      {
        id: 'page-1-panel-1-title',
        role: 'title',
        panelId: 'page-1-panel-1',
        content: '改过的标题',
        x: 1,
        y: 2,
        width: 3,
        height: 4,
        align: 'center',
        fontToken: '',
        colorToken: '',
        fontSize: 10,
        lineHeight: 1,
        maxLines: 1,
      },
      {
        id: 'custom',
        role: 'emphasis',
        panelId: null,
        content: '手写块',
        x: 500,
        y: 500,
        width: 200,
        height: 80,
        align: 'left',
        fontToken: 'accent',
        colorToken: 'accent',
        fontSize: 40,
        lineHeight: 1.2,
        maxLines: 2,
      },
    ],
  })
  const blocks = buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, page)
  const title = blocks.find((block) => block.id === 'page-1-panel-1-title')
  assert.equal(title?.content, '改过的标题')
  assert.equal(title?.x, zone.x)
  assert.equal(title?.width, zone.width)
  assert.equal(title?.align, zone.align)
  assert.equal(blocks.at(-1)?.id, 'custom')
})

test('merges factory text block ids instead of duplicating them', () => {
  const page = makePage({
    textBlocks: [
      {
        id: 'page-1-text-panel-1-title',
        role: 'title',
        panelId: 'page-1-panel-1',
        content: '工厂标题',
        x: 1,
        y: 2,
        width: 3,
        height: 4,
        align: 'left',
        fontToken: 'titleFont',
        colorToken: 'titleColor',
        fontSize: 64,
        lineHeight: 1.14,
        maxLines: 2,
      },
    ],
  })
  const blocks = buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, page, {
    panels: [{ title: '种子标题' }, { title: '第二格' }],
  })
  assert.equal(blocks.length, 4)
  assert.equal(blocks[0].id, 'page-1-text-panel-1-title')
  assert.equal(blocks[0].content, '工厂标题')
})

test('resolvePageTextBlocks seeds empty pages and preserves edited pages', () => {
  const emptyPage = makePage()
  const synthesized = resolvePageTextBlocks(emptyPage, DEFAULT_TWO_PANEL_TEMPLATE, {
    panels: [{ title: '种子标题' }],
  })
  assert.equal(synthesized.length, 4)
  assert.equal(synthesized[0].content, '种子标题')

  const pageWithContent = makePage({ textBlocks: [{ ...synthesized[0], content: '用户标题' }] })
  assert.equal(resolvePageTextBlocks(pageWithContent, DEFAULT_TWO_PANEL_TEMPLATE), pageWithContent.textBlocks)
})

test('seedFromPost maps script beats into the two panels', () => {
  const page = makePage()
  const seed = seedFromPost(makePost(page), page)
  assert.equal(seed.pageTitle, '页面一')
  assert.equal(seed.panels?.[0]?.title, '钩子句')
  assert.equal(seed.panels?.[0]?.body, '展开正文')
  assert.equal(seed.panels?.[1]?.title, '反转句')
  assert.equal(seed.panels?.[1]?.body, '收尾句')
})

test('resolves semantic font and color tokens', () => {
  const [title] = buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, makePage())
  assert.equal(blockFontFamily(title, DEFAULT_TWO_PANEL_TEMPLATE), DEFAULT_TWO_PANEL_TEMPLATE.tokens.titleFont)
  assert.equal(blockColor(title, DEFAULT_TWO_PANEL_TEMPLATE), DEFAULT_TWO_PANEL_TEMPLATE.tokens.titleColor)
  assert.equal(
    blockColor({ ...title, colorToken: 'accent' }, DEFAULT_TWO_PANEL_TEMPLATE),
    DEFAULT_TWO_PANEL_TEMPLATE.tokens.accentColor,
  )
  assert.equal(
    blockFontFamily({ ...title, fontToken: 'body' }, DEFAULT_TWO_PANEL_TEMPLATE),
    DEFAULT_TWO_PANEL_TEMPLATE.tokens.bodyFont,
  )
})
