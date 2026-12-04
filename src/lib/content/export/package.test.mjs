import assert from 'node:assert/strict'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { DEFAULT_TWO_PANEL_TEMPLATE } from '../constants.ts'
import { buildExportPackageZip, exportPackageFilename, exportPackagePaths, normalizeExportTags } from './package.ts'

const NOW = 1_700_000_000_000

function makePage(id, order) {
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
  }
}

function makePost(patch = {}) {
  return {
    id: 'post-1',
    title: '示例标题',
    ipCharacterId: null,
    status: 'rendered',
    script: { topic: '选题', hook: '钩子', body: '展开', turn: '反转', ending: '收尾', cta: '关注' },
    pagePlan: [],
    pages: [makePage('page-1', 0), makePage('page-2', 1)],
    caption: '正文文案',
    tags: [' 测试 ', '#测试', '图文', '图文', ''],
    coverPageId: 'page-1',
    version: 2,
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
    status: 'pending',
    notes: '',
    createdAt: NOW,
    checkedAt: NOW,
  }
}

function pageImage(pageId) {
  return {
    id: `${pageId}-render`,
    pageId,
    panelId: null,
    width: 1080,
    height: 1440,
    license: 'generated',
    data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, pageId === 'page-1' ? 1 : 2]),
  }
}

test('packs required files with recovered tag order and manifest paths', async () => {
  const post = makePost()
  const qa = makeQa([
    {
      id: 'title-present',
      label: '标题不为空',
      category: 'platform',
      mode: 'auto',
      severity: 'high',
      status: 'passed',
      detail: null,
    },
  ])
  const { pkg, blob } = buildExportPackageZip({
    post,
    template: DEFAULT_TWO_PANEL_TEMPLATE,
    qa,
    images: [pageImage('page-1'), pageImage('page-2')],
    exportedAt: NOW,
    id: 'pkg-1',
  })

  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  assert.deepEqual(Object.keys(files).sort(), [
    'caption.txt',
    'images/01-page.png',
    'images/02-page.png',
    'manifest.json',
    'qa.json',
    'tags.txt',
    'title.txt',
  ])
  assert.equal(strFromU8(files['title.txt']), '示例标题')
  assert.equal(strFromU8(files['caption.txt']), '正文文案')
  assert.equal(strFromU8(files['tags.txt']), '#测试\n#图文')
  assert.deepEqual(files['images/01-page.png'], pageImage('page-1').data)

  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.deepEqual(
    manifest.images.map((image) => image.path),
    ['images/01-page.png', 'images/02-page.png'],
  )
  assert.equal(JSON.parse(strFromU8(files['qa.json'])).id, 'qa-1')
  assert.equal(pkg.id, 'pkg-1')
  assert.equal(pkg.postId, 'post-1')
  assert.deepEqual(pkg.imageIds, ['page-1-render', 'page-2-render'])
  assert.deepEqual(pkg.tags, ['测试', '图文'])
  assert.equal(pkg.createdAt, NOW)
})

test('rejects an empty title', () => {
  assert.throws(
    () =>
      buildExportPackageZip({
        post: makePost({ title: ' ' }),
        template: DEFAULT_TWO_PANEL_TEMPLATE,
        qa: makeQa(),
        images: [pageImage('page-1'), pageImage('page-2')],
      }),
    /标题为空/,
  )
})

test('rejects high-severity QA failures', () => {
  const qa = makeQa([
    {
      id: 'text-overflow',
      label: '文字不溢出',
      category: 'layout',
      mode: 'auto',
      severity: 'high',
      status: 'failed',
      detail: '第 1 格标题溢出',
    },
  ])
  assert.throws(
    () =>
      buildExportPackageZip({
        post: makePost(),
        template: DEFAULT_TWO_PANEL_TEMPLATE,
        qa,
        images: [pageImage('page-1'), pageImage('page-2')],
      }),
    /QA 未通过：文字不溢出/,
  )
})

test('rejects unknown licenses before zipping', () => {
  assert.throws(
    () =>
      buildExportPackageZip({
        post: makePost(),
        template: { ...DEFAULT_TWO_PANEL_TEMPLATE, license: 'unknown' },
        qa: makeQa(),
        images: [pageImage('page-1'), pageImage('page-2')],
      }),
    /授权未知/,
  )
})

test('normalizes tags and lists fixed paths', () => {
  assert.deepEqual(normalizeExportTags([' 测试 ', '#测试', '图文', '图文', '']), ['测试', '图文'])
  assert.deepEqual(exportPackagePaths(2), [
    'images/01-page.png',
    'images/02-page.png',
    'title.txt',
    'caption.txt',
    'tags.txt',
    'manifest.json',
    'qa.json',
  ])
  assert.equal(exportPackageFilename(new Date(2026, 0, 2, 3, 4)), 'content-20260102-0304.zip')
})
