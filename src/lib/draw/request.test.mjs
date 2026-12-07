import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDrawRequest } from './request.ts'
import { DEFAULT_DRAW_FORM } from './types.ts'

const BASE_INPUT = {
  form: { ...DEFAULT_DRAW_FORM, prompt: '清晨的海边灯塔' },
  model: 'gpt-image-2.6',
  refMode: 'edits',
}

test('空提示词直接抛 validation 错误', () => {
  assert.throws(() => buildDrawRequest({ ...BASE_INPUT, form: { ...BASE_INPUT.form, prompt: '   ' } }), /提示词/)
})

test('模型为空时拒绝构建请求', () => {
  assert.throws(() => buildDrawRequest({ ...BASE_INPUT, model: '  ' }), /模型/)
})

test('随机 seed 不发送，固定 seed 原样发送', () => {
  const random = buildDrawRequest({ ...BASE_INPUT, form: { ...BASE_INPUT.form, seedMode: 'random', seed: 42 } })
  assert.equal(random.seed, undefined)

  const fixed = buildDrawRequest({ ...BASE_INPUT, form: { ...BASE_INPUT.form, seedMode: 'fixed', seed: 42 } })
  assert.equal(fixed.seed, 42)
})

test('参考图在 edits 模式下带 inputFidelity', () => {
  const request = buildDrawRequest({
    ...BASE_INPUT,
    references: [{ dataUrl: 'data:image/png;base64,abc', name: 'ref.png', mimeType: 'image/png' }],
  })
  assert.equal(request.referenceImages?.length, 1)
  assert.equal(request.referenceMode, 'edits')
  assert.equal(request.inputFidelity, 'high')
})

test('generations 模式不发送 inputFidelity', () => {
  const request = buildDrawRequest({
    ...BASE_INPUT,
    refMode: 'generations',
    references: [{ dataUrl: 'data:image/png;base64,abc' }],
  })
  assert.equal(request.referenceMode, 'generations')
  assert.equal(request.inputFidelity, undefined)
})

test('非 data:image 参考图被过滤，空参考图不发送参考模式', () => {
  const request = buildDrawRequest({
    ...BASE_INPUT,
    references: [{ dataUrl: 'https://example.com/a.png' }],
  })
  assert.equal(request.referenceImages, undefined)
  assert.equal(request.referenceMode, undefined)
})

test('张数、尺寸、负向词与输出参数进入请求', () => {
  const request = buildDrawRequest({
    ...BASE_INPUT,
    form: {
      ...BASE_INPUT.form,
      count: 9,
      size: '1024x1536',
      quality: 'medium',
      outputFormat: 'webp',
      background: 'transparent',
      negativePrompt: '  文字、水印  ',
    },
  })
  assert.equal(request.n, 4)
  assert.equal(request.size, '1024x1536')
  assert.equal(request.quality, 'medium')
  assert.equal(request.outputFormat, 'webp')
  assert.equal(request.background, 'transparent')
  assert.equal(request.negativePrompt, '文字、水印')
  assert.equal(request.partialImages, 0)
})
