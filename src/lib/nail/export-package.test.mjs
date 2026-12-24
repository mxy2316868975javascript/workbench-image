import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildNailListingMarkdown,
  buildNailManifest,
  buildNailSpecJson,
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
  assert.equal(manifest.brand, 'Momo Nails')
  assert.equal(manifest.exportedAt, '2026-12-23T01:00:00.000Z')
  assert.deepEqual(manifest.images, images)
  assert.equal(manifest.spec.shape, 'almond')

  const spec = buildNailSpecJson(draft, images)
  assert.equal(spec.sku, 'PA-001')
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
