import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_TWO_PANEL_TEMPLATE } from '../constants.ts'
import { buildExportManifest, exportPagePath } from './manifest.ts'

const NOW = 1_700_000_000_000

function makePage(id, order, patch = {}) {
  return {
    id,
    role: order === 0 ? 'cover' : 'inner',
    order,
    templateId: DEFAULT_TWO_PANEL_TEMPLATE.id,
    panels: [],
    textBlocks: [],
    imageIds: [],
    composedImageId: null,
    qaStatus: 'pending',
    ...patch,
  }
}

function makePost(patch = {}) {
  return {
    id: 'post-1',
    title: '示例标题',
    ipCharacterId: 'ip-1',
    status: 'rendered',
    script: { topic: '选题', hook: '钩子', body: '展开', turn: '反转', ending: '收尾', cta: '关注' },
    pagePlan: [],
    pages: [makePage('page-1', 0), makePage('page-2', 1)],
    caption: '正文',
    tags: ['图文'],
    coverPageId: 'page-1',
    version: 3,
    createdAt: NOW,
    updatedAt: NOW,
    workspaceId: 'local',
    createdBy: 'local',
    updatedBy: 'local',
    visibility: 'private',
    ...patch,
  }
}

function makeQa(checks = []) {
  return {
    id: 'qa-1',
    postId: 'post-1',
    pageId: 'page-1',
    checks,
    status: 'passed',
    notes: '',
    createdAt: NOW,
    checkedAt: NOW,
  }
}

function qaCheck(id, severity, status) {
  return {
    id,
    label: id,
    category: 'content',
    mode: 'auto',
    severity,
    status,
    detail: null,
  }
}

function pageImage(pageId, license = 'generated', patch = {}) {
  return {
    id: `${pageId}-render`,
    pageId,
    panelId: null,
    width: 1080,
    height: 1440,
    license,
    data: new Uint8Array([1, 2, 3]),
    ...patch,
  }
}

test('builds a manifest with ordered page paths and qa counts', () => {
  const post = makePost()
  const qa = makeQa([qaCheck('a', 'high', 'passed'), qaCheck('b', 'medium', 'failed'), qaCheck('c', 'low', 'na')])
  const manifest = buildExportManifest({
    post,
    template: DEFAULT_TWO_PANEL_TEMPLATE,
    qa,
    images: [pageImage('page-1'), pageImage('page-2')],
    profileId: 'profile-1',
    exportedAt: NOW,
  })

  assert.equal(manifest.format, 'workbench-content-post')
  assert.equal(manifest.version, 1)
  assert.equal(manifest.exportedAt, NOW)
  assert.deepEqual(
    manifest.pages.map((page) => page.id),
    ['page-1', 'page-2'],
  )
  assert.deepEqual(
    manifest.images.map((image) => image.path),
    ['images/01-page.png', 'images/02-page.png'],
  )
  assert.equal(manifest.pages[0].templateVersion, DEFAULT_TWO_PANEL_TEMPLATE.version)
  assert.deepEqual(manifest.qa, { status: 'passed', failed: 1, passed: 1 })
  assert.deepEqual(manifest.ip, { characterId: 'ip-1', profileId: 'profile-1' })
  assert.equal(manifest.post.title, '示例标题')
})

test('sorts pages by order regardless of array order', () => {
  const post = makePost({ pages: [makePage('page-b', 1), makePage('page-a', 0)] })
  const manifest = buildExportManifest({
    post,
    template: DEFAULT_TWO_PANEL_TEMPLATE,
    qa: makeQa(),
    images: [pageImage('page-b'), pageImage('page-a')],
    exportedAt: NOW,
  })
  assert.deepEqual(
    manifest.pages.map((page) => page.id),
    ['page-a', 'page-b'],
  )
  assert.equal(manifest.images[0].path, 'images/01-page.png')
})

test('blocks unknown image or template licenses', () => {
  assert.throws(
    () =>
      buildExportManifest({
        post: makePost(),
        template: DEFAULT_TWO_PANEL_TEMPLATE,
        qa: makeQa(),
        images: [pageImage('page-1', 'unknown')],
        exportedAt: NOW,
      }),
    /授权未知/,
  )

  assert.throws(
    () =>
      buildExportManifest({
        post: makePost(),
        template: { ...DEFAULT_TWO_PANEL_TEMPLATE, license: 'unknown' },
        qa: makeQa(),
        images: [pageImage('page-1'), pageImage('page-2')],
        exportedAt: NOW,
      }),
    /授权未知/,
  )

  assert.throws(
    () =>
      buildExportManifest({
        post: makePost(),
        template: DEFAULT_TWO_PANEL_TEMPLATE,
        qa: makeQa(),
        images: [pageImage('page-1'), pageImage('page-2')],
        assets: [{ id: 'asset-1', type: 'background', license: 'unknown', source: '' }],
        exportedAt: NOW,
      }),
    /授权未知/,
  )
})

test('rejects a post page without a rendered image', () => {
  assert.throws(
    () =>
      buildExportManifest({
        post: makePost(),
        template: DEFAULT_TWO_PANEL_TEMPLATE,
        qa: makeQa(),
        images: [pageImage('page-1')],
        exportedAt: NOW,
      }),
    /缺少成页图片/,
  )
})

test('ignores images for pages outside the post', () => {
  const manifest = buildExportManifest({
    post: makePost({ pages: [makePage('page-1', 0)] }),
    template: DEFAULT_TWO_PANEL_TEMPLATE,
    qa: makeQa(),
    images: [pageImage('page-1'), pageImage('page-extra')],
    exportedAt: NOW,
  })
  assert.equal(manifest.images.length, 1)
  assert.equal(manifest.images[0].pageId, 'page-1')
})

test('rejects an empty post', () => {
  assert.throws(
    () =>
      buildExportManifest({
        post: makePost({ pages: [] }),
        template: DEFAULT_TWO_PANEL_TEMPLATE,
        qa: makeQa(),
        images: [],
        exportedAt: NOW,
      }),
    /没有可导出的页面/,
  )
})

test('pads page paths to two digits', () => {
  assert.equal(exportPagePath(0), 'images/01-page.png')
  assert.equal(exportPagePath(9), 'images/10-page.png')
})
