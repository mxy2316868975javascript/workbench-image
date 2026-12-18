import assert from 'node:assert/strict'
import test from 'node:test'
import { buildManifest, extensionFor, packageFilename, pickGenerated, slugify } from './export-package.ts'

test('maps mime types to file extensions', () => {
  assert.equal(extensionFor('image/png'), 'png')
  assert.equal(extensionFor('image/jpeg'), 'jpg')
  assert.equal(extensionFor('image/webp'), 'webp')
  assert.equal(extensionFor('application/octet-stream'), 'png')
})

test('slugifies titles for filenames', () => {
  assert.equal(slugify('第1集 | 500个生活冷知识'), '第1集-500个生活冷知识')
  assert.equal(slugify('标题 #冷知识 #科普'), '标题-冷知识-科普')
  assert.equal(slugify('  a/b:c*d?e  '), 'a-b-c-d-e')
  assert.equal(slugify(''), 'link')
})

test('builds a timestamped package filename', () => {
  const date = new Date(2026, 11, 12, 9, 5)
  assert.equal(packageFilename('冷知识', date), 'link-冷知识-zh-20261212-0905.zip')
  assert.equal(packageFilename('冷知识', date, 'en'), 'link-冷知识-en-20261212-0905.zip')
})

test('prefers generated over sample for the same index', () => {
  const records = [
    { index: 0, kind: 'sample', name: 'sample-0' },
    { index: 0, kind: 'generated', name: 'generated-0' },
    { index: 1, kind: 'sample', name: 'sample-1' },
    { index: 2, kind: 'source', name: 'source-2' },
  ]
  const result = pickGenerated(records, [0, 1, 2, 3])
  assert.equal(result.picked.length, 2)
  assert.equal(result.picked[0]?.record.name, 'generated-0')
  assert.equal(result.picked[1]?.record.name, 'sample-1')
  assert.deepEqual(result.missing, [2, 3])
})

test('builds a manifest with the expected shape', () => {
  const manifest = buildManifest({
    title: '标题',
    author: '作者',
    platform: 'douyin',
    url: 'https://example.com',
    images: ['generated-1.png'],
    missing: [1],
    exportedAt: Date.parse('2026-12-12T01:00:00.000Z'),
  })
  assert.equal(manifest.format, 'workbench-link-package')
  assert.equal(manifest.version, 2)
  assert.equal(manifest.title, '标题')
  assert.equal(manifest.targetPlatform, 'xiaohongshu')
  assert.equal(manifest.spec.aspectRatio, '3:4')
  assert.equal(manifest.spec.titleMax, 20)
  assert.equal(manifest.spec.bodyMax, 1000)
  assert.equal(manifest.spec.tagsMax, 10)
  assert.equal(manifest.spec.imageMax, 18)
  assert.deepEqual(manifest.images, ['generated-1.png'])
  assert.deepEqual(manifest.missing, [1])
  assert.equal(manifest.exportedAt, '2026-12-12T01:00:00.000Z')
})

test('picks english images by their own kinds', () => {
  const records = [
    { index: 0, kind: 'sample', name: 'zh-sample' },
    { index: 0, kind: 'sample-en', name: 'en-sample' },
    { index: 1, kind: 'generated', name: 'zh-generated' },
    { index: 1, kind: 'generated-en', name: 'en-generated' },
  ]
  const zh = pickGenerated(records, [0, 1], 'zh')
  const en = pickGenerated(records, [0, 1], 'en')
  assert.deepEqual(
    zh.picked.map((item) => item.record.name),
    ['zh-sample', 'zh-generated'],
  )
  assert.deepEqual(
    en.picked.map((item) => item.record.name),
    ['en-sample', 'en-generated'],
  )
})

test('picks extra cover plus all content pages in output slot order', () => {
  const records = [
    { index: 0, kind: 'sample', name: 'cover' },
    { index: 1, kind: 'generated', name: 'page-0' },
    { index: 2, kind: 'generated', name: 'page-1' },
  ]
  const result = pickGenerated(records, [0, 1, 2, 3])
  assert.deepEqual(
    result.picked.map((item) => [item.index, item.record.name]),
    [
      [0, 'cover'],
      [1, 'page-0'],
      [2, 'page-1'],
    ],
  )
  assert.deepEqual(result.missing, [3])
})

test('manifest carries english image lists and languages', () => {
  const manifest = buildManifest({
    title: '标题',
    author: '作者',
    platform: 'douyin',
    url: 'https://example.com',
    images: ['generated-1.png'],
    missing: [],
    imagesEn: ['generated-en-1.png'],
    missingEn: [1],
    languages: ['zh', 'en'],
    exportedAt: Date.parse('2026-12-12T01:00:00.000Z'),
  })
  assert.deepEqual(manifest.imagesEn, ['generated-en-1.png'])
  assert.deepEqual(manifest.missingEn, [1])
  assert.deepEqual(manifest.languages, ['zh', 'en'])
})
