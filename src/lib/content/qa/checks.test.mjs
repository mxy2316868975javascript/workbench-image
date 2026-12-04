import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_TWO_PANEL_TEMPLATE, MAX_TAGS } from '../constants.ts'
import { buildTextBlocks } from '../render/template.ts'
import { blocksExport, exportBlockers, runAutoChecks, setCheckStatus } from './checks.ts'

const NOW = 1_700_000_000_000

function makePanel(index, patch = {}) {
  return {
    id: `page-1-panel-${index + 1}`,
    index,
    role: index === 0 ? 'hook' : 'turn',
    scene: '室内场景',
    characterIds: [],
    action: '人物回头',
    expression: '惊讶',
    props: [],
    background: '窗边',
    composition: '中景',
    textZone: '顶部留白',
    negativePrompt: '',
    size: '1024x1536',
    promptOverride: '',
    seed: null,
    status: 'ready',
    selectedImageId: `img-${index + 1}`,
    candidateImageIds: [],
    error: null,
    ...patch,
  }
}

function makePage(patch = {}) {
  const page = {
    id: 'page-1',
    role: 'cover',
    order: 0,
    templateId: DEFAULT_TWO_PANEL_TEMPLATE.id,
    panels: [makePanel(0), makePanel(1)],
    textBlocks: [],
    imageIds: ['img-1', 'img-2'],
    composedImageId: null,
    qaStatus: 'pending',
    ...patch,
  }
  if (page.textBlocks.length === 0) {
    page.textBlocks = buildTextBlocks(DEFAULT_TWO_PANEL_TEMPLATE, page, {
      panels: [
        { title: '短标题', body: '正文文案' },
        { title: '第二格', body: '继续展开' },
      ],
    })
  }
  return page
}

function makePost(page, patch = {}) {
  return {
    id: 'post-1',
    title: '示例标题',
    ipCharacterId: 'ip-1',
    status: 'rendered',
    script: { topic: '选题', hook: '钩子', body: '展开', turn: '反转', ending: '收尾', cta: '关注' },
    pagePlan: [],
    pages: [page],
    caption: '正文文案',
    tags: ['测试', '图文'],
    coverPageId: page.id,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    workspaceId: 'local',
    createdBy: 'local',
    updatedBy: 'local',
    visibility: 'private',
    ...patch,
  }
}

function makeInput(patch = {}) {
  const page = patch.page ?? makePage()
  return {
    post: patch.post ?? makePost(page),
    page,
    template: DEFAULT_TWO_PANEL_TEMPLATE,
    imageUrls: {
      'img-1': 'data:image/png;base64,1',
      'img-2': 'data:image/png;base64,2',
    },
    now: NOW,
    id: 'qa-test',
    ...patch,
  }
}

function autoChecks(qa) {
  return qa.checks.filter((check) => check.mode === 'auto')
}

test('passes all automatic checks for a complete page', () => {
  const qa = runAutoChecks(makeInput())
  for (const check of autoChecks(qa)) {
    assert.notEqual(check.status, 'failed', `${check.label}: ${check.detail}`)
    assert.notEqual(check.status, 'pending', check.label)
  }
  assert.equal(qa.postId, 'post-1')
  assert.equal(qa.pageId, 'page-1')
  assert.equal(qa.checkedAt, NOW)
  // 人工自检默认待检，所以整单还没有 passed。
  assert.equal(qa.status, 'pending')
  assert.equal(blocksExport(qa), false)
})

test('blocks export when the title is empty', () => {
  const page = makePage()
  const input = makeInput({ page, post: makePost(page, { title: '  ' }) })
  const qa = runAutoChecks(input)
  const title = qa.checks.find((check) => check.id === 'title-present')
  assert.equal(title?.status, 'failed')
  assert.equal(title?.severity, 'high')
  assert.equal(blocksExport(qa), true)
  assert.ok(exportBlockers(qa).some((check) => check.id === 'title-present'))
})

test('blocks export on unknown template license', () => {
  const page = makePage()
  const input = makeInput({
    page,
    post: makePost(page),
    template: { ...DEFAULT_TWO_PANEL_TEMPLATE, license: 'unknown' },
  })
  const qa = runAutoChecks(input)
  assert.equal(qa.checks.find((check) => check.id === 'license')?.status, 'failed')
  assert.equal(blocksExport(qa), true)
})

test('blocks export when a panel image is missing', () => {
  const page = makePage()
  const input = makeInput({ page, post: makePost(page), imageUrls: { 'img-1': 'data:image/png;base64,1' } })
  const qa = runAutoChecks(input)
  const image = qa.checks.find((check) => check.id === 'panel-image')
  assert.equal(image?.status, 'failed')
  assert.match(image?.detail ?? '', /第 2 格/)
  assert.equal(blocksExport(qa), true)
})

test('detects text overflow with the high severity blocker', () => {
  const page = makePage({
    textBlocks: [
      {
        id: 'tiny',
        role: 'title',
        panelId: 'page-1-panel-1',
        content: '很长的标题'.repeat(6),
        x: 100,
        y: 100,
        width: 60,
        height: 32,
        align: 'left',
        fontToken: '',
        colorToken: '',
        fontSize: 40,
        lineHeight: 1.2,
        maxLines: 1,
      },
    ],
  })
  const qa = runAutoChecks(makeInput({ page, post: makePost(page) }))
  const overflow = qa.checks.find((check) => check.id === 'text-overflow')
  assert.equal(overflow?.status, 'failed')
  assert.equal(overflow?.severity, 'high')
  assert.equal(blocksExport(qa), true)
})

test('medium failures do not block export', () => {
  const page = makePage()
  const input = makeInput({ page, post: makePost(page, { tags: ['测试', '#测试'] }) })
  const qa = runAutoChecks(input)
  const tags = qa.checks.find((check) => check.id === 'tags')
  assert.equal(tags?.status, 'failed')
  assert.equal(tags?.severity, 'medium')
  assert.equal(qa.status, 'failed')
  assert.equal(blocksExport(qa), false)
})

test('flags too many tags without blocking export', () => {
  const page = makePage()
  const tags = Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag${index}`)
  const qa = runAutoChecks(makeInput({ page, post: makePost(page, { tags }) }))
  assert.equal(qa.checks.find((check) => check.id === 'tags')?.status, 'failed')
  assert.equal(blocksExport(qa), false)
})

test('blocks export when a script segment is empty', () => {
  const page = makePage()
  const script = { topic: '选题', hook: '', body: '展开', turn: '反转', ending: '收尾', cta: '关注' }
  const qa = runAutoChecks(makeInput({ page, post: makePost(page, { script }) }))
  const check = qa.checks.find((item) => item.id === 'script-complete')
  assert.equal(check?.status, 'failed')
  assert.match(check?.detail ?? '', /钩子/)
  assert.equal(blocksExport(qa), true)
})

test('marks page-scoped checks as na without a page', () => {
  const post = makePost(makePage())
  const qa = runAutoChecks({ post, template: DEFAULT_TWO_PANEL_TEMPLATE, now: NOW, id: 'qa-post' })
  assert.equal(qa.pageId, null)
  assert.equal(qa.checks.find((check) => check.id === 'panel-image')?.status, 'na')
  assert.equal(qa.checks.find((check) => check.id === 'text-overflow')?.status, 'na')
})

test('keeps manual self-check status across reruns', () => {
  const first = runAutoChecks(makeInput())
  const updated = setCheckStatus(first, 'manual-ip-consistency', 'passed')
  const second = runAutoChecks({ ...makeInput(), existing: updated })
  assert.equal(second.checks.find((check) => check.id === 'manual-ip-consistency')?.status, 'passed')
  assert.equal(second.checks.find((check) => check.id === 'manual-platform-compliance')?.status, 'pending')
})

test('a failed high-severity manual check blocks export', () => {
  const qa = runAutoChecks(makeInput())
  const updated = setCheckStatus(qa, 'manual-platform-copyright', 'failed')
  assert.equal(blocksExport(updated), true)
  assert.equal(setCheckStatus(qa, 'missing-check', 'passed'), qa)
})
