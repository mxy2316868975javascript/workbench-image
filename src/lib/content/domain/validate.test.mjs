import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_CAPTION_LENGTH, MAX_PANELS_PER_PAGE, MAX_TAGS, MAX_TITLE_LENGTH } from '../constants.ts'
import { createContentPage, createContentPost, createPanelSpec } from './factory.ts'
import { canExportPost, validateContentPost, validatePanelSpec, validateTextBlocks } from './validate.ts'

function fillPanel(panel) {
  Object.assign(panel, {
    scene: '雨夜街道',
    action: '回头看向镜头',
    expression: '惊讶',
    background: '霓虹灯和湿地面',
    composition: '中景，右侧留白',
    textZone: '右上角',
    size: '1024x1536',
    status: 'ready',
    selectedImageId: `image-${panel.id}`,
    candidateImageIds: [`image-${panel.id}`],
  })
  return panel
}

function fillTextBlocks(blocks) {
  return blocks.map((block) => ({
    ...block,
    content: block.role === 'title' ? '标题文字' : '正文文字',
  }))
}

function createValidPost(overrides = {}) {
  const post = {
    ...createContentPost({ id: 'post-a', pageId: 'page-a', title: '测试标题', now: 100 }),
    ...overrides,
  }
  post.caption = overrides.caption ?? '一段完整正文'
  post.tags = overrides.tags ?? ['测试']
  post.status = overrides.status ?? 'approved'
  post.pages = post.pages.map((page) => ({
    ...page,
    qaStatus: 'passed',
    composedImageId: `composed-${page.id}`,
    panels: page.panels.map(fillPanel),
    textBlocks: fillTextBlocks(page.textBlocks),
  }))
  return post
}

function errorCodes(result) {
  return result.errors.map((issue) => issue.code)
}

test('validatePanelSpec reports every required panel field', () => {
  const panel = createPanelSpec({ id: 'panel-a' })
  const result = validatePanelSpec(panel)
  assert.equal(result.ok, false)
  assert.ok(errorCodes(result).includes('panel.scene_required'))
  assert.ok(errorCodes(result).includes('panel.action_required'))
  assert.ok(errorCodes(result).includes('panel.expression_required'))
  assert.ok(errorCodes(result).includes('panel.background_required'))
  assert.ok(errorCodes(result).includes('panel.composition_required'))
  assert.ok(errorCodes(result).includes('panel.seed_invalid') === false)
  assert.ok(result.warnings.some((issue) => issue.code === 'panel.characters_missing'))
})

test('validatePanelSpec accepts a complete panel and warns on size format', () => {
  const page = createContentPage({ id: 'page-a' })
  const panel = fillPanel(page.panels[0])
  assert.equal(validatePanelSpec(panel).ok, true)
  panel.size = '1024×1536'
  const result = validatePanelSpec(panel)
  assert.equal(result.ok, true)
  assert.ok(result.warnings.some((issue) => issue.code === 'panel.size_format'))
})

test('validatePanelSpec rejects invalid seed and index', () => {
  const page = createContentPage({ id: 'page-a' })
  const panel = fillPanel(page.panels[0])
  panel.seed = 1.5
  panel.index = 2
  const codes = errorCodes(validatePanelSpec(panel))
  assert.ok(codes.includes('panel.seed_invalid'))
  assert.ok(codes.includes('panel.index_invalid'))
})

test('validateTextBlocks requires title and body content', () => {
  const page = createContentPage({ id: 'page-a' })
  const result = validateTextBlocks(page.textBlocks, { overflows: [] })
  assert.equal(result.ok, false)
  assert.equal(result.errors.filter((issue) => issue.code === 'text.title_required').length, 2)
  assert.equal(result.errors.filter((issue) => issue.code === 'text.content_required').length, 2)
})

test('validateTextBlocks accepts filled blocks and reports caller-provided overflow', () => {
  const page = createContentPage({ id: 'page-a' })
  const blocks = fillTextBlocks(page.textBlocks)
  assert.equal(validateTextBlocks(blocks, { overflows: [] }).ok, true)

  const overflowBlock = blocks[0]
  const result = validateTextBlocks(blocks, {
    overflows: [{ blockId: overflowBlock.id, overflow: true, message: '标题超过两行' }],
  })
  assert.equal(result.ok, false)
  assert.deepEqual(errorCodes(result), ['text.overflow'])
  assert.equal(result.errors[0].message, '标题超过两行')
})

test('validateTextBlocks warns when overflow results are not supplied', () => {
  const page = createContentPage({ id: 'page-a' })
  const result = validateTextBlocks(fillTextBlocks(page.textBlocks))
  assert.equal(result.ok, true)
  assert.ok(result.warnings.some((issue) => issue.code === 'text.overflow_not_checked'))
})

test('validateTextBlocks warns on unknown overflow blocks and duplicate ids', () => {
  const page = createContentPage({ id: 'page-a' })
  const blocks = fillTextBlocks(page.textBlocks)
  blocks[1].id = blocks[0].id
  const result = validateTextBlocks(blocks, {
    overflows: [{ blockId: 'missing-block', overflow: true }],
  })
  assert.ok(errorCodes(result).includes('text.id_duplicate'))
  assert.ok(result.warnings.some((issue) => issue.code === 'text.overflow_unknown_block'))
})

test('validateTextBlocks validates geometry and panel references', () => {
  const page = createContentPage({ id: 'page-a' })
  const blocks = fillTextBlocks(page.textBlocks)
  blocks[0].width = 0
  blocks[1].maxLines = 0
  blocks[2].panelId = 'missing-panel'
  const result = validateTextBlocks(blocks, { panels: page.panels, overflows: [] })
  const codes = errorCodes(result)
  assert.ok(codes.includes('text.width_invalid'))
  assert.ok(codes.includes('text.max_lines_invalid'))
  assert.ok(codes.includes('text.panel_missing'))
})

test('validateTextBlocks reports missing blocks and missing title role', () => {
  assert.ok(errorCodes(validateTextBlocks([], { overflows: [] })).includes('text.blocks_required'))
  const page = createContentPage({ id: 'page-a' })
  const bodyOnly = fillTextBlocks(page.textBlocks).filter((block) => block.role !== 'title')
  assert.ok(errorCodes(validateTextBlocks(bodyOnly, { overflows: [] })).includes('text.title_missing'))
})

test('validateContentPost accepts a complete M1 post', () => {
  const post = createValidPost()
  const result = validateContentPost(post, { overflows: [] })
  assert.equal(result.ok, true)
  assert.deepEqual(result.errors, [])
})

test('validateContentPost reports title and caption limits', () => {
  const post = createValidPost({
    title: '长'.repeat(MAX_TITLE_LENGTH + 1),
    caption: '字'.repeat(MAX_CAPTION_LENGTH + 1),
  })
  const codes = errorCodes(validateContentPost(post, { overflows: [] }))
  assert.ok(codes.includes('post.title_too_long'))
  assert.ok(codes.includes('post.caption_too_long'))

  const empty = createValidPost({ title: '', caption: '' })
  const emptyCodes = errorCodes(validateContentPost(empty, { overflows: [] }))
  assert.ok(emptyCodes.includes('post.title_required'))
  assert.ok(emptyCodes.includes('post.caption_required'))
})

test('validateContentPost reports tag limits and duplicates', () => {
  const post = createValidPost({ tags: Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag-${index}`) })
  assert.ok(errorCodes(validateContentPost(post, { overflows: [] })).includes('post.tags_too_many'))

  const duplicate = createValidPost({ tags: ['a', 'a'] })
  const result = validateContentPost(duplicate, { overflows: [] })
  assert.equal(result.ok, true)
  assert.ok(result.warnings.some((issue) => issue.code === 'post.tags_duplicate'))
})

test('validateContentPost reports missing pages, panels and cover page', () => {
  const noPages = createValidPost()
  noPages.pages = []
  const noPageCodes = errorCodes(validateContentPost(noPages, { overflows: [] }))
  assert.ok(noPageCodes.includes('post.pages_required'))

  const post = createValidPost()
  post.pages[0].panels = []
  post.pages[0].textBlocks = []
  post.coverPageId = 'missing-page'
  const codes = errorCodes(validateContentPost(post, { overflows: [] }))
  assert.ok(codes.includes('page.panels_required'))
  assert.ok(codes.includes('text.blocks_required'))
  assert.ok(codes.includes('post.cover_page_missing'))
})

test('validateContentPost rejects too many panels', () => {
  const post = createValidPost()
  const page = createContentPage({ id: 'page-extra' })
  post.pages[0].panels = Array.from({ length: MAX_PANELS_PER_PAGE + 1 }, (_, index) => ({
    ...fillPanel(page.panels[index] ?? page.panels[0]),
    id: `panel-${index}`,
    index: index === 0 ? 0 : 1,
  }))
  const codes = errorCodes(validateContentPost(post, { overflows: [] }))
  assert.ok(codes.includes('page.panels_too_many'))
})

test('validateContentPost checks panel image selection', () => {
  const post = createValidPost()
  post.pages[0].panels[0].selectedImageId = null
  post.pages[0].panels[1].status = 'generating'
  const codes = errorCodes(validateContentPost(post))
  assert.ok(codes.includes('panel.image_not_selected'))
  assert.ok(codes.includes('panel.image_not_ready'))

  post.pages[0].panels[0].status = 'error'
  post.pages[0].panels[0].error = '超时'
  const withError = validateContentPost(post)
  assert.ok(errorCodes(withError).includes('panel.image_error'))
  assert.ok(withError.errors.some((issue) => issue.message.includes('超时')))
})

test('validateContentPost can skip image checks for earlier stages', () => {
  const post = createValidPost()
  for (const page of post.pages) {
    for (const panel of page.panels) {
      panel.selectedImageId = null
      panel.status = 'empty'
    }
  }
  assert.equal(validateContentPost(post, { overflows: [], requireImages: false }).ok, true)
})

test('canExportPost requires an approved post and explicit overflow results', () => {
  const post = createValidPost()
  assert.equal(canExportPost(post, { overflows: [] }).ok, true)

  const missingOverflow = canExportPost(post)
  assert.equal(missingOverflow.ok, false)
  assert.ok(errorCodes(missingOverflow).includes('export.overflow_not_checked'))

  const draft = createValidPost({ status: 'draft' })
  assert.ok(errorCodes(canExportPost(draft, { overflows: [] })).includes('export.status_not_approved'))
})

test('canExportPost blocks pending QA, missing composed image and unselected panels', () => {
  const post = createValidPost()
  post.pages[0].qaStatus = 'pending'
  post.pages[0].composedImageId = null
  post.pages[0].panels[0].selectedImageId = null
  const codes = errorCodes(canExportPost(post, { overflows: [] }))
  assert.ok(codes.includes('export.page_qa_not_passed'))
  assert.ok(codes.includes('export.page_not_composed'))
  assert.ok(codes.includes('panel.image_not_selected'))
})

test('canExportPost blocks overflow and high-severity QA failures', () => {
  const post = createValidPost()
  const overflow = canExportPost(post, {
    overflows: [{ blockId: post.pages[0].textBlocks[0].id, overflow: true }],
  })
  assert.ok(errorCodes(overflow).includes('text.overflow'))

  const qa = {
    id: 'qa-1',
    postId: post.id,
    pageId: post.pages[0].id,
    checks: [
      {
        id: 'check-high',
        label: '标题与正文一致',
        category: 'content',
        mode: 'manual',
        severity: 'high',
        status: 'failed',
        detail: null,
      },
      {
        id: 'check-low',
        label: '重复度',
        category: 'duplicate',
        mode: 'auto',
        severity: 'low',
        status: 'failed',
        detail: null,
      },
    ],
    status: 'failed',
    notes: '',
    createdAt: 1,
    checkedAt: 2,
  }
  const result = canExportPost(post, { overflows: [], qa })
  assert.ok(errorCodes(result).includes('export.qa_not_passed'))
  assert.ok(errorCodes(result).includes('export.qa_high_check_unresolved'))
  assert.ok(result.warnings.some((issue) => issue.code === 'export.qa_check_unresolved'))
})
