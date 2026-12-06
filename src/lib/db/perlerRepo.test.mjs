import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizePerlerProject, sanitizePerlerSource } from './perlerRepo.ts'

function validProject(overrides = {}) {
  return {
    id: 'perler-1',
    name: '测试作品',
    createdAt: 100,
    updatedAt: 200,
    schemaVersion: 1,
    config: {
      grid: 64,
      paletteId: 'standard36',
      beadSizeMm: 5,
      enhance: true,
      dither: false,
      rareMergeMin: 4,
      showBeadHoles: true,
    },
    thumbDataUrl: 'data:image/webp;base64,abc',
    summary: { colors: 20, beads: 4096 },
    ...overrides,
  }
}

test('正常记录通过 sanitize', () => {
  const project = sanitizePerlerProject(validProject())
  assert.equal(project?.id, 'perler-1')
  assert.equal(project?.name, '测试作品')
  assert.equal(project?.config.grid, 64)
  assert.equal(project?.summary?.beads, 4096)
})

test('缺字段回退默认值', () => {
  const project = sanitizePerlerProject({ id: 'perler-2' })
  assert.equal(project?.name, '未命名拼豆')
  assert.equal(project?.config.grid, 29)
  assert.equal(project?.config.paletteId, 'essential24')
  assert.equal(project?.config.cropScale, 0.72)
  assert.equal(project?.thumbDataUrl, null)
})

test('越界配置被夹紧，非法色板回退', () => {
  const project = sanitizePerlerProject(
    validProject({
      config: { grid: 999, paletteId: 'nope', beadSizeMm: 3, enhance: 'yes', rareMergeMin: -5 },
    }),
  )
  assert.equal(project?.config.grid, 128)
  assert.equal(project?.config.paletteId, 'essential24')
  assert.equal(project?.config.beadSizeMm, 5)
  assert.equal(project?.config.enhance, true)
  assert.equal(project?.config.rareMergeMin, 0)
  assert.equal(project?.config.cropScale, 1)
})

test('取景范围被夹在 40%–100%', () => {
  assert.equal(
    sanitizePerlerProject(validProject({ config: { ...validProject().config, cropScale: 0.2 } }))?.config.cropScale,
    0.4,
  )
  assert.equal(
    sanitizePerlerProject(validProject({ config: { ...validProject().config, cropScale: 1.8 } }))?.config.cropScale,
    1,
  )
})

test('非图片缩略图和坏 id 被丢弃', () => {
  assert.equal(sanitizePerlerProject({ name: '无 id' }), null)
  assert.equal(sanitizePerlerProject(validProject({ thumbDataUrl: 'javascript:alert(1)' }))?.thumbDataUrl, null)
  assert.equal(sanitizePerlerProject(validProject({ summary: { colors: -1, beads: 0 } }))?.summary, null)
})

test('原图记录必须有 Blob 和有效尺寸', () => {
  assert.equal(sanitizePerlerSource({ projectId: 'perler-1' }), null)
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' })
  const source = sanitizePerlerSource({ projectId: 'perler-1', blob, width: 800, height: 600, mime: 'image/webp' })
  assert.equal(source?.width, 800)
  assert.equal(source?.mime, 'image/webp')
  assert.equal(source?.fileName, '')
})
