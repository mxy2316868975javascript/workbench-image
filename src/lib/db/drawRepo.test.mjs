import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeDrawGeneration, sanitizeDrawImage } from './drawRepo.ts'

function validGeneration(overrides = {}) {
  return {
    id: 'draw-1',
    model: 'gpt-image-2.6',
    prompt: '海边的灯塔',
    negativePrompt: '文字',
    seed: 42,
    params: {
      size: '1536x1024',
      quality: 'medium',
      count: 2,
      outputFormat: 'png',
      background: 'auto',
      seedMode: 'fixed',
    },
    coverThumb: 'data:image/jpeg;base64,abc',
    imageIds: ['img-1', 'img-2'],
    referenceIds: ['ref-1'],
    elapsedMs: 3200,
    createdAt: 100,
    ...overrides,
  }
}

test('正常生成记录通过 sanitize', () => {
  const record = sanitizeDrawGeneration(validGeneration())
  assert.equal(record?.id, 'draw-1')
  assert.equal(record?.prompt, '海边的灯塔')
  assert.equal(record?.params.size, '1536x1024')
  assert.equal(record?.params.count, 2)
  assert.deepEqual(record?.imageIds, ['img-1', 'img-2'])
  assert.equal(record?.coverThumb, 'data:image/jpeg;base64,abc')
})

test('缺 id 的记录直接丢弃', () => {
  assert.equal(sanitizeDrawGeneration({ prompt: '没有 id' }), null)
  assert.equal(sanitizeDrawGeneration(null), null)
})

test('坏参数回退默认值，张数夹紧', () => {
  const record = sanitizeDrawGeneration(
    validGeneration({
      params: { size: '999x999', quality: 'ultra', count: 99, outputFormat: 'gif', background: 'x', seedMode: 'x' },
    }),
  )
  assert.equal(record?.params.size, '1024x1024')
  assert.equal(record?.params.quality, 'high')
  assert.equal(record?.params.count, 4)
  assert.equal(record?.params.outputFormat, 'png')
  assert.equal(record?.params.background, 'auto')
  assert.equal(record?.params.seedMode, 'random')
})

test('非 data:image 封面被置空，图片 id 去重', () => {
  const record = sanitizeDrawGeneration(
    validGeneration({ coverThumb: 'https://example.com/a.png', imageIds: ['a', 'a', '', 1] }),
  )
  assert.equal(record?.coverThumb, null)
  assert.deepEqual(record?.imageIds, ['a'])
})

test('图片记录只接受 Blob', () => {
  const blob = new Blob(['x'], { type: 'image/png' })
  const record = sanitizeDrawImage({
    id: 'img-1',
    generationId: 'draw-1',
    kind: 'result',
    blob,
    mime: 'image/png',
    width: 1024,
    height: 1536,
    createdAt: 100,
  })
  assert.equal(record?.kind, 'result')
  assert.equal(record?.blob, blob)
  assert.equal(record?.width, 1024)

  assert.equal(sanitizeDrawImage({ id: 'img-2', generationId: 'draw-1', blob: 'not-blob' }), null)
  assert.equal(sanitizeDrawImage({ id: 'img-3', generationId: 'draw-1' }), null)
})
