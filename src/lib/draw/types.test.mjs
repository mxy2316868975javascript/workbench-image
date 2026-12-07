import assert from 'node:assert/strict'
import test from 'node:test'
import { createDrawParams, DEFAULT_DRAW_FORM, normalizeDrawForm } from './types.ts'

test('默认表单可以通过归一化', () => {
  const form = normalizeDrawForm({})
  assert.deepEqual(form, DEFAULT_DRAW_FORM)
})

test('非法尺寸、质量、格式与背景回退默认值', () => {
  const form = normalizeDrawForm({
    size: '999x999',
    quality: 'ultra',
    outputFormat: 'gif',
    background: 'rainbow',
    count: 99,
  })
  assert.equal(form.size, '1024x1024')
  assert.equal(form.quality, 'high')
  assert.equal(form.outputFormat, 'png')
  assert.equal(form.background, 'auto')
  assert.equal(form.count, 4)
})

test('透明背景配 JPEG 时自动改成 PNG', () => {
  const form = normalizeDrawForm({ background: 'transparent', outputFormat: 'jpeg' })
  assert.equal(form.background, 'transparent')
  assert.equal(form.outputFormat, 'png')
})

test('固定 seed 被夹紧到 32 位无符号范围', () => {
  assert.equal(normalizeDrawForm({ seed: -5 }).seed, 0)
  assert.equal(normalizeDrawForm({ seed: 2 ** 40 }).seed, 2 ** 32 - 1)
  assert.equal(normalizeDrawForm({ seed: 'abc' }).seed, null)
})

test('createDrawParams 只保留出图参数', () => {
  const form = normalizeDrawForm({
    prompt: '海边的灯塔',
    negativePrompt: '文字',
    size: '1536x1024',
    quality: 'medium',
    count: 2,
    outputFormat: 'webp',
    background: 'opaque',
    seedMode: 'fixed',
    seed: 42,
  })
  const params = createDrawParams(form)
  assert.deepEqual(params, {
    size: '1536x1024',
    quality: 'medium',
    count: 2,
    outputFormat: 'webp',
    background: 'opaque',
    seedMode: 'fixed',
  })
  assert.equal('prompt' in params, false)
  assert.equal('negativePrompt' in params, false)
})
