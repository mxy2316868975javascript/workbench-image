import assert from 'node:assert/strict'
import test from 'node:test'
import {
  detectBorderBox,
  evaluateComposeQa,
  evaluateCoverQa,
  measureBorderLines,
  measureTitleBand,
  qaBorderLines,
  qaTitleBand,
} from './compose.ts'
import { REDRAW_CANVAS } from './template.ts'

function blankPixels(width, height) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = 248
    pixels[index + 1] = 242
    pixels[index + 2] = 226
    pixels[index + 3] = 255
  }
  return pixels
}

function paintRect(pixels, width, x, y, rectWidth, rectHeight, value = 40) {
  for (let py = y; py < y + rectHeight; py += 1) {
    for (let px = x; px < x + rectWidth; px += 1) {
      const offset = (py * width + px) * 4
      pixels[offset] = value
      pixels[offset + 1] = value
      pixels[offset + 2] = value
      pixels[offset + 3] = 255
    }
  }
}

function paintComposedFixture() {
  const { width, height } = REDRAW_CANVAS
  const pixels = blankPixels(width, height)
  for (const x of [30, 1051]) {
    paintRect(pixels, width, x, 19, 4, 668)
    paintRect(pixels, width, x, 719, 4, 668)
  }
  for (const y of [19, 683, 719, 1383]) {
    paintRect(pixels, width, 30, y, 1025, 4)
  }
  paintRect(pixels, width, 300, 58, 480, 64)
  paintRect(pixels, width, 300, 758, 480, 64)
  return pixels
}

test('边框检测：合成图四条边框都能被识别', () => {
  const pixels = paintComposedFixture()
  const metric = measureBorderLines(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const check = qaBorderLines(metric)
  assert.equal(check.ok, true)
  assert.deepEqual(check.issues, [])
})

test('成品 QA：尺寸、边框、标题字高都通过', () => {
  const pixels = paintComposedFixture()
  const qa = evaluateComposeQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, { top: 1, bottom: 1 })
  assert.equal(qa.issues.length, 0)
  assert.equal(qa.border.ok, true)
  assert.ok(qa.titles.every((item) => item.ok))
})

test('成品 QA：缺边框或缺标题会报问题', () => {
  const pixels = blankPixels(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const qa = evaluateComposeQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, { top: 1, bottom: 1 })
  assert.ok(qa.issues.length > 0)
  assert.equal(qa.border.ok, false)
  assert.ok(qa.titles.some((item) => !item.ok))
})

test('标题区域测量：位置与字高', () => {
  const pixels = paintComposedFixture()
  const band = measureTitleBand(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, 'top', 1)
  assert.ok(band)
  assert.equal(band.top, 58)
  assert.equal(band.height, 64)
  const check = qaTitleBand(band, 'top', 1)
  assert.equal(check.ok, true)
})

test('单格边框外缘检测', () => {
  const width = 100
  const height = 80
  const pixels = blankPixels(width, height)
  paintRect(pixels, width, 2, 2, 96, 2)
  paintRect(pixels, width, 2, 76, 96, 2)
  paintRect(pixels, width, 2, 2, 2, 76)
  paintRect(pixels, width, 96, 2, 2, 76)
  const box = detectBorderBox(pixels, width, height)
  assert.deepEqual(box, { x: 2, y: 2, width: 96, height: 76 })
})

test('没有边框时返回 null', () => {
  const pixels = blankPixels(100, 80)
  assert.equal(detectBorderBox(pixels, 100, 80), null)
})

function paintCoverFixture() {
  const { width, height } = REDRAW_CANVAS
  const pixels = blankPixels(width, height)
  for (const x of [30, 1051]) {
    paintRect(pixels, width, x, 19, 4, 1367)
  }
  for (const y of [19, 1382]) {
    paintRect(pixels, width, 30, y, 1025, 4)
  }
  paintRect(pixels, width, 220, 79, 600, 84)
  return pixels
}

test('封面 QA：单格边框与 88px 标题通过', () => {
  const pixels = paintCoverFixture()
  const qa = evaluateCoverQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, 1)
  assert.equal(qa.issues.length, 0)
  assert.equal(qa.border.ok, true)
  assert.equal(qa.title.ok, true)
  assert.equal(qa.title.band?.top, 79)
  assert.equal(qa.title.band?.height, 84)
})

test('封面 QA：缺边框或缺标题会报问题', () => {
  const pixels = blankPixels(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const qa = evaluateCoverQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, 1)
  assert.equal(qa.border.ok, false)
  assert.equal(qa.title.ok, false)
  assert.ok(qa.issues.length > 0)
})
