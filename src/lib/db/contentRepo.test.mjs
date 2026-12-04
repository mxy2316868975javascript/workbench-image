import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeContentImageRecord } from './contentImages.ts'
import { sanitizeContentPost } from './contentRepo.ts'
import { sanitizeQARecord } from './qaRepo.ts'
import { sanitizeWorkflowRun } from './workflowRepo.ts'

function validPost(overrides = {}) {
  return {
    id: 'post-1',
    workspaceId: 'workspace-1',
    createdBy: 'user-1',
    updatedBy: 'user-2',
    visibility: 'workspace',
    title: '  标题  ',
    ipCharacterId: 'ip-1',
    status: 'approved',
    script: { topic: '选题', hook: '钩子', body: '正文', turn: '反转', ending: '结尾', cta: '关注' },
    pagePlan: [{ pageId: 'page-1', title: '第一页', goal: '展开', panelTasks: ['上格', '下格'] }],
    pages: [
      {
        id: 'page-1',
        role: 'cover',
        order: 0,
        templateId: 'default-two-panel-v1',
        panels: [
          {
            id: 'panel-1',
            index: 0,
            role: 'hook',
            scene: '房间',
            characterIds: ['char-1'],
            action: '挥手',
            expression: '笑',
            props: ['杯子'],
            background: '白墙',
            composition: '中景',
            textZone: '上方',
            negativePrompt: '模糊',
            size: '1024x1536',
            promptOverride: '',
            seed: 42,
            status: 'ready',
            selectedImageId: 'img-1',
            candidateImageIds: ['img-1', 'img-2'],
            error: null,
          },
        ],
        textBlocks: [
          {
            id: 'text-1',
            role: 'title',
            panelId: 'panel-1',
            content: '标题',
            x: 60,
            y: 32,
            width: 900,
            height: 150,
            align: 'center',
            fontToken: 'titleFont',
            colorToken: 'titleColor',
            fontSize: 64,
            lineHeight: 1.14,
            maxLines: 2,
          },
        ],
        imageIds: ['img-1'],
        composedImageId: 'img-composed',
        qaStatus: 'passed',
      },
    ],
    caption: '正文',
    tags: ['标签', '另一个'],
    coverPageId: 'page-1',
    version: 3,
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  }
}

test('sanitizeContentPost rejects values without a usable id', () => {
  for (const value of [null, undefined, 42, 'post', [], {}]) {
    assert.equal(sanitizeContentPost(value), null)
  }
})

test('sanitizeContentPost keeps a valid post and its nested structures', () => {
  const post = sanitizeContentPost(validPost())
  assert.ok(post)
  assert.equal(post.title, '标题')
  assert.equal(post.status, 'approved')
  assert.equal(post.visibility, 'workspace')
  assert.equal(post.script.turn, '反转')
  assert.equal(post.pagePlan[0].panelTasks[1], '下格')
  assert.equal(post.pages[0].panels[0].index, 0)
  assert.equal(post.pages[0].panels[0].seed, 42)
  assert.equal(post.pages[0].textBlocks[0].fontSize, 64)
  assert.equal(post.pages[0].qaStatus, 'passed')
  assert.equal(post.coverPageId, 'page-1')
  assert.equal(post.createdAt, 1000)
  assert.equal(post.updatedAt, 2000)
})

test('sanitizeContentPost falls back on unknown enums and empty cover', () => {
  const post = sanitizeContentPost(
    validPost({
      status: 'nope',
      visibility: 'friends',
      coverPageId: 'missing-page',
      pages: [{ id: 'page-a', role: 'nope', qaStatus: 'nope', panels: [{ id: 'panel-a', status: 'nope' }] }],
    }),
  )
  assert.ok(post)
  assert.equal(post.status, 'draft')
  assert.equal(post.visibility, 'private')
  assert.equal(post.coverPageId, 'page-a')
  assert.equal(post.pages[0].role, 'inner')
  assert.equal(post.pages[0].qaStatus, 'pending')
  assert.equal(post.pages[0].panels[0].status, 'empty')

  const empty = sanitizeContentPost(validPost({ pages: [], coverPageId: 'page-1' }))
  assert.ok(empty)
  assert.equal(empty.coverPageId, '')
})

test('sanitizeContentPost enforces title, caption, tag, page and panel limits', () => {
  const tags = Array.from({ length: 30 }, (_, index) => `tag-${index}`)
  const pages = Array.from({ length: 12 }, (_, pageIndex) => ({
    id: `page-${pageIndex}`,
    panels: Array.from({ length: 6 }, (_, panelIndex) => ({
      id: `panel-${panelIndex}`,
      candidateImageIds: Array.from({ length: 8 }, (_, imageIndex) => `img-${pageIndex}-${panelIndex}-${imageIndex}`),
    })),
  }))
  const post = sanitizeContentPost(
    validPost({ title: 'x'.repeat(80), caption: 'y'.repeat(1200), tags: [...tags, 'tag-0', '  '], pages }),
  )
  assert.ok(post)
  assert.equal(post.title.length, 60)
  assert.equal(post.caption.length, 1000)
  assert.equal(post.tags.length, 20)
  assert.equal(post.pages.length, 9)
  assert.equal(post.pages[0].panels.length, 4)
  assert.equal(post.pages[0].panels[0].candidateImageIds.length, 4)
})

test('sanitizeContentPost normalizes numeric boundaries and generated ids', () => {
  const post = sanitizeContentPost({
    id: 'post-1',
    pages: [
      {
        order: -3,
        templateId: '',
        panels: [{ id: '', index: 9, seed: 1.9, selectedImageId: '', candidateImageIds: [' a ', 'a', 'b'] }, {}, null],
        textBlocks: [
          {
            id: '',
            role: 'nope',
            content: '保留原文',
            x: -5,
            y: 2,
            width: -1,
            height: 3,
            align: 'justify',
            fontSize: 0,
            lineHeight: 0,
            maxLines: 0,
          },
        ],
      },
    ],
  })
  assert.ok(post)
  const page = post.pages[0]
  assert.equal(page.id, 'page-1')
  assert.equal(page.order, 0)
  assert.equal(page.templateId, 'default-two-panel-v1')
  assert.equal(page.panels.length, 2)
  assert.equal(page.panels[0].id, 'panel-1')
  assert.equal(page.panels[0].index, 0)
  assert.equal(page.panels[0].seed, 1)
  assert.equal(page.panels[0].selectedImageId, null)
  assert.deepEqual(page.panels[0].candidateImageIds, ['a', 'b'])
  assert.equal(page.panels[1].id, 'panel-2')

  const block = page.textBlocks[0]
  assert.equal(block.id, 'text-1')
  assert.equal(block.role, 'body')
  assert.equal(block.content, '保留原文')
  assert.equal(block.x, 0)
  assert.equal(block.width, 0)
  assert.equal(block.align, 'left')
  assert.equal(block.fontSize, 32)
  assert.equal(block.lineHeight, 1.2)
  assert.equal(block.maxLines, 2)
})

test('sanitizeContentPost repairs invalid timestamps and page plan entries', () => {
  const post = sanitizeContentPost(
    validPost({
      createdAt: 'yesterday',
      updatedAt: 500,
      pagePlan: Array.from({ length: 12 }, (_, index) => ({
        pageId: '',
        title: `p${index}`,
        panelTasks: ['only-one'],
      })),
    }),
  )
  assert.ok(post)
  assert.equal(typeof post.createdAt, 'number')
  assert.equal(post.updatedAt, post.createdAt)
  assert.equal(post.pagePlan.length, 9)
  assert.equal(post.pagePlan[0].pageId, 'page-1')
  assert.deepEqual(post.pagePlan[0].panelTasks, ['only-one', ''])
})

test('sanitizeWorkflowRun turns interrupted running states into errors on read', () => {
  const raw = {
    id: 'run-1',
    postId: 'post-1',
    workflowId: 'workflow-1',
    workflowVersion: 1,
    status: 'running',
    nodeStates: {
      script: { status: 'running', startedAt: 1, finishedAt: null, error: null, summary: '', output: null },
      plan: { status: 'success', startedAt: 1, finishedAt: 2, error: null, summary: '完成', output: { ok: true } },
    },
    currentNodeId: 'script',
    startedAt: 1,
    finishedAt: null,
    error: null,
    createdAt: 1,
    updatedAt: 2,
  }

  const recovered = sanitizeWorkflowRun(raw)
  assert.ok(recovered)
  assert.equal(recovered.status, 'error')
  assert.match(recovered.error, /运行中断/)
  assert.equal(recovered.nodeStates.script.status, 'error')
  assert.match(recovered.nodeStates.script.error, /节点中断/)
  assert.equal(recovered.nodeStates.plan.status, 'success')

  const live = sanitizeWorkflowRun(raw, { recoverInterrupted: false })
  assert.ok(live)
  assert.equal(live.status, 'running')
  assert.equal(live.nodeStates.script.status, 'running')
})

test('sanitizeContentImageRecord only accepts Blob records', () => {
  assert.equal(sanitizeContentImageRecord({ id: 'img-1', postId: 'post-1', blob: 'data:image/png;base64,xx' }), null)
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
  const record = sanitizeContentImageRecord({
    id: 'img-1',
    postId: 'post-1',
    kind: 'unknown',
    blob,
    width: -10,
    height: 20,
    createdAt: Number.NaN,
  })
  assert.ok(record)
  assert.equal(record.kind, 'panel')
  assert.equal(record.mime, 'image/png')
  assert.equal(record.width, 0)
  assert.equal(record.height, 20)
  assert.equal(typeof record.createdAt, 'number')
})

test('sanitizeQARecord skips malformed checks without dropping the record', () => {
  assert.equal(sanitizeQARecord({ id: 'qa-1' }), null)
  const record = sanitizeQARecord({
    id: 'qa-1',
    postId: 'post-1',
    checks: [{ label: '' }, {}, 'bad', null],
    notes: '自检',
  })
  assert.ok(record)
  assert.equal(record.checks.length, 2)
  assert.equal(record.checks[0].label, '检查项 1')
  assert.equal(record.status, 'pending')
  assert.equal(record.pageId, null)
})
