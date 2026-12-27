import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildNailBatchManifest,
  buildNailListingMarkdown,
  buildNailManifest,
  buildNailSpecJson,
  nailBatchDesignDir,
  nailBatchPackageFilename,
  nailExtensionFor,
  nailImageFileName,
  nailPackageFilename,
  nailSlugify,
} from './export-package.ts'
import { createNailDraft } from './plan.ts'

test('filenames and extensions are stable', () => {
  assert.equal(nailSlugify('春季 法式穿戴甲 #1'), '春季-法式穿戴甲-1')
  assert.equal(nailSlugify('  '), 'press-on-nails')
  assert.equal(nailImageFileName(0, 'hero', 'png'), '01-hero.png')
  assert.equal(nailImageFileName(1, 'full-set', 'png'), '02-full-set.png')
  assert.equal(nailImageFileName(5, 'light-change', 'png'), '06-light-change.png')
  assert.equal(nailImageFileName(8, 'whats-included', 'png'), '09-whats-included.png')
  assert.equal(nailImageFileName(9, 'brand-card', 'png'), '10-brand-card.png')
  assert.equal(nailImageFileName(11, 'spec-card', 'webp'), '12-spec-card.webp')
  assert.equal(nailExtensionFor('image/jpeg'), 'jpg')
  assert.equal(nailExtensionFor('image/webp'), 'webp')
  assert.equal(nailExtensionFor('application/octet-stream'), 'png')
  const date = new Date(2026, 11, 23, 9, 5)
  assert.equal(nailPackageFilename('Momo Nails', date), 'nail-Momo-Nails-20261223-0905.zip')
})

test('manifest and spec json capture draft metadata and images', () => {
  const draft = createNailDraft('listing')
  draft.name = '春季法式'
  draft.brand = 'Momo Nails'
  draft.sku = 'PA-001'
  draft.spec.shape = 'almond'
  draft.spec.length = 'medium'
  draft.copy = { title: 'Spring French', description: 'Handmade set', tags: ['pressonnails'] }
  const images = [
    { index: 0, slot: 'hero', file: 'listing/01-hero.png', width: 1080, height: 1080 },
    { index: 1, slot: 'size-guide', file: 'listing/02-size-guide.png', width: 1080, height: 1080 },
  ]
  const manifest = buildNailManifest({ draft, images, exportedAt: Date.parse('2026-12-23T01:00:00.000Z') })
  assert.equal(manifest.format, 'workbench-nail-package')
  assert.equal(manifest.version, 1)
  assert.equal(manifest.mode, 'listing')
  assert.equal(manifest.platformLabel, 'TikTok Shop')
  assert.equal(manifest.language, 'en')
  assert.equal(manifest.brand, 'Momo Nails')
  assert.equal(manifest.exportedAt, '2026-12-23T01:00:00.000Z')
  assert.deepEqual(manifest.images, images)
  assert.equal(manifest.spec.shape, 'almond')

  draft.language = 'zh'
  const spec = buildNailSpecJson(draft, images)
  assert.equal(spec.sku, 'PA-001')
  assert.equal(spec.language, 'en')
  assert.equal(spec.copy.title, 'Spring French')
  assert.deepEqual(spec.images, images)
})

test('listing markdown contains title, description and normalized tags', () => {
  const draft = createNailDraft('listing')
  draft.copy = {
    title: 'Spring French Press-On Nails',
    description: 'Handmade reusable set.',
    tags: ['#press on nails', 'french nails', 'press on nails'],
  }
  const markdown = buildNailListingMarkdown(draft)
  assert.match(markdown, /^# Spring French Press-On Nails/)
  assert.match(markdown, /Handmade reusable set\./)
  assert.match(markdown, /#press on nails #french nails #press on nails/)
})

test('batch filenames, directories and manifest describe every English concept', () => {
  const date = new Date(2026, 11, 24, 8, 30)
  assert.equal(nailBatchPackageFilename('Nail Collection', date), 'nail-batch-Nail-Collection-20261224-0830.zip')
  assert.equal(nailBatchDesignDir(0, 'Aurora Chrome French'), '01-Aurora-Chrome-French')
  assert.equal(nailBatchDesignDir(11, 'Nail Design'), '12-Nail-Design')
  const manifest = buildNailBatchManifest({
    batch: { id: 'b1', name: 'Nail Collection', size: 2, createdAt: '2026-12-24T00:00:00.000Z' },
    designs: [
      {
        index: 0,
        name: 'Aurora Chrome French',
        sku: 'PA-26-01',
        directory: '01-Aurora-Chrome-French',
        conceptCode: 'NC-1234567890abcdef',
        conceptName: 'Aurora Chrome French',
        images: [{ index: 0, slot: 'hero', file: 'listing/01-hero.png', width: 1080, height: 1080 }],
      },
    ],
    exportedAt: Date.parse('2026-12-24T01:00:00.000Z'),
  })
  assert.equal(manifest.format, 'workbench-nail-batch-package')
  assert.equal(manifest.version, 1)
  assert.equal(manifest.exportedAt, '2026-12-24T01:00:00.000Z')
  assert.equal(manifest.batch.name, 'Nail Collection')
  assert.equal(manifest.designs[0].conceptCode, 'NC-1234567890abcdef')
  assert.equal(manifest.designs[0].conceptName, 'Aurora Chrome French')
  assert.equal(manifest.designs[0].images[0].file, 'listing/01-hero.png')
})
