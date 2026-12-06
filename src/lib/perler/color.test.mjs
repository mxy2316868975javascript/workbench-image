import assert from 'node:assert/strict'
import test from 'node:test'
import { enhanceRgb, hexToRgb, nearestPaletteIndex, paletteToLab, readableInk, rgbToHex, rgbToLab } from './color.ts'

test('hex 与 rgb 往返', () => {
  assert.deepEqual(hexToRgb('#D62F2F'), { r: 214, g: 47, b: 47 })
  assert.equal(rgbToHex({ r: 214, g: 47, b: 47 }), '#D62F2F')
  assert.deepEqual(hexToRgb('nope'), { r: 0, g: 0, b: 0 })
})

test('Lab 亮度：白接近 100，黑接近 0', () => {
  assert.ok(rgbToLab({ r: 255, g: 255, b: 255 }).l > 99)
  assert.ok(rgbToLab({ r: 0, g: 0, b: 0 }).l < 1)
})

test('最近色按 Lab 距离选择', () => {
  const labs = paletteToLab(['#FF0000', '#0000FF'])
  assert.equal(nearestPaletteIndex(rgbToLab({ r: 240, g: 20, b: 10 }), labs), 0)
  assert.equal(nearestPaletteIndex(rgbToLab({ r: 10, g: 20, b: 240 }), labs), 1)
})

test('色彩增强不会溢出 0..255', () => {
  const dark = enhanceRgb({ r: 0, g: 0, b: 0 })
  assert.deepEqual(dark, { r: 0, g: 0, b: 0 })
  const bright = enhanceRgb({ r: 255, g: 255, b: 255 })
  assert.deepEqual(bright, { r: 255, g: 255, b: 255 })
})

test('可读文字色按底色亮度切换', () => {
  assert.equal(readableInk('#FFFFFF'), '#1a1a1a')
  assert.equal(readableInk('#141414'), '#ffffff')
})
