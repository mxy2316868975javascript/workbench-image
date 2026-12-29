import assert from 'node:assert/strict'
import test from 'node:test'
import {
  detectBorderBox,
  detectIllustrationBounds,
  detectIllustrationTop,
  evaluateComposeQa,
  evaluateCoverQa,
  loadRedrawTitleFont,
  measureBorderLines,
  measureTitleBand,
  planPanelArtLayout,
  qaBorderLines,
  qaTitleBand,
  resolvePanelTitleTopOffset,
  resolveSharedTitleTopOffset,
} from './compose.ts'
import { panelRect, REDRAW_CANVAS, REDRAW_TITLE_SAFETY } from './template.ts'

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
  paintRect(pixels, width, 300, 58, 480, 50)
  paintRect(pixels, width, 300, 758, 480, 50)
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
  assert.equal(band.height, 50)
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
  paintRect(pixels, width, 220, 79, 600, 70)
  return pixels
}

test('封面 QA：单格边框与 78px 标题通过且不再包含副标题检查', () => {
  const pixels = paintCoverFixture()
  const qa = evaluateCoverQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, 1)
  assert.equal(qa.issues.length, 0)
  assert.equal(qa.border.ok, true)
  assert.equal(qa.title.ok, true)
  assert.equal(qa.title.band?.top, 79)
  assert.equal(qa.title.band?.height, 70)
  assert.equal('subtitle' in qa, false)
})

test('封面 QA：缺边框或缺标题会报问题', () => {
  const pixels = blankPixels(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  const qa = evaluateCoverQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, 1)
  assert.equal(qa.border.ok, false)
  assert.equal(qa.title.ok, false)
  assert.ok(qa.issues.length > 0)
})

function paintRgbRect(pixels, width, x, y, rectWidth, rectHeight, rgb) {
  for (let py = y; py < y + rectHeight; py += 1) {
    for (let px = x; px < x + rectWidth; px += 1) {
      const offset = (py * width + px) * 4
      pixels[offset] = rgb[0]
      pixels[offset + 1] = rgb[1]
      pixels[offset + 2] = rgb[2]
      pixels[offset + 3] = 255
    }
  }
}

function makePanelPixels({
  width = 400,
  height = 600,
  illustrationY = 240,
  color = [140, 95, 65],
  border = false,
} = {}) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  paintRgbRect(pixels, width, 0, 0, width, height, [246, 216, 170])
  if (border) {
    paintRgbRect(pixels, width, 0, 0, width, 7, [45, 35, 25])
    paintRgbRect(pixels, width, 0, height - 7, width, 7, [45, 35, 25])
    paintRgbRect(pixels, width, 0, 0, 7, height, [45, 35, 25])
    paintRgbRect(pixels, width, width - 7, 0, 7, height, [45, 35, 25])
  }
  if (illustrationY !== null) {
    for (let y = illustrationY; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4
        pixels[offset] = Math.max(0, color[0] + ((x + y) % 23) * 3)
        pixels[offset + 1] = Math.max(0, color[1] + ((x * 3 + y) % 17) * 2)
        pixels[offset + 2] = color[2]
        pixels[offset + 3] = 255
      }
    }
  }
  return pixels
}

test('插画起始行检测：空白留白后出现插画时返回起始行', () => {
  const pixels = makePanelPixels({ border: true })
  const top = detectIllustrationTop(pixels, 400, 600, { x: 0, y: 0, width: 400, height: 600 })
  assert.ok(top !== null)
  assert.ok(Math.abs(top - 240) <= 2)
})

test('插画起始行检测：过滤纸纹噪点与短时杂色，识别浅色插画', () => {
  const noisy = makePanelPixels({ illustrationY: null })
  noisy[(120 * 400 + 180) * 4] = 40
  noisy[(121 * 400 + 240) * 4] = 40
  const pixels = noisy
  assert.equal(detectIllustrationTop(pixels, 400, 600, { x: 0, y: 0, width: 400, height: 600 }), null)

  const artifact = makePanelPixels({ illustrationY: null })
  paintRgbRect(artifact, 400, 30, 150, 300, 4, [120, 90, 60])
  assert.equal(detectIllustrationTop(artifact, 400, 600, { x: 0, y: 0, width: 400, height: 600 }), null)

  const light = makePanelPixels({ color: [185, 180, 125] })
  const lightTop = detectIllustrationTop(light, 400, 600, { x: 0, y: 0, width: 400, height: 600 })
  assert.ok(lightTop !== null && lightTop >= 238 && lightTop <= 242)
})

test('内容页标题逐格垂直居中：按各自留白高度居中并在过小时回退安全顶距', () => {
  assert.equal(resolvePanelTitleTopOffset(113, 53), 30)
  assert.equal(resolvePanelTitleTopOffset(94, 53), 21)
  assert.equal(resolvePanelTitleTopOffset(160, 53), 54)
  assert.equal(resolvePanelTitleTopOffset(254, 123), 66)
  assert.equal(resolvePanelTitleTopOffset(80, 53), 14)
  assert.equal(resolvePanelTitleTopOffset(70, 53), 12)
  assert.equal(resolvePanelTitleTopOffset(null, 53, { fallbackHeaderHeight: 160 }), 54)
  assert.equal(resolvePanelTitleTopOffset(null, 53), 39)
  // 封面继续使用共享偏移/安全避让逻辑
  assert.equal(resolveSharedTitleTopOffset([{ headerHeight: 321, blockHeight: 74 + 98 * 2 }], { preferred: 60 }), 39)
  assert.equal(resolveSharedTitleTopOffset([{ headerHeight: 321, blockHeight: 74 + 98 }], { preferred: 60 }), 60)
  assert.equal(resolveSharedTitleTopOffset([{ headerHeight: 130, blockHeight: 135 }], { preferred: 60 }), 12)
})

test('标题间距 QA：距插画小于安全阈值时报告问题并返回留白高度', () => {
  const band = { top: 742, bottom: 804, height: 63, width: 500, left: 200, right: 700 }
  const tight = qaTitleBand(band, 'bottom', 1, { topOffset: 23, contentTop: 810 })
  assert.equal(tight.ok, false)
  assert.equal(tight.clearance, 6)
  assert.equal(tight.headerHeight, 91)
  assert.ok(tight.issues.some((issue) => issue.includes('标题距插画过近')))
  assert.ok(tight.issues.some((issue) => issue.includes(`至少需要 ${REDRAW_TITLE_SAFETY.minBottomGap}px`)))

  const safe = qaTitleBand(band, 'bottom', 1, { topOffset: 23, contentTop: 830 })
  assert.equal(safe.ok, true)
  assert.equal(safe.clearance, 26)
})

test('成品 QA：逐格居中偏移各自生效，并按插画起始行检查间距', () => {
  const pixels = blankPixels(REDRAW_CANVAS.width, REDRAW_CANVAS.height)
  for (const x of [30, 1051]) {
    paintRect(pixels, REDRAW_CANVAS.width, x, 19, 4, 668)
    paintRect(pixels, REDRAW_CANVAS.width, x, 719, 4, 668)
  }
  for (const y of [19, 683, 719, 1383]) {
    paintRect(pixels, REDRAW_CANVAS.width, 30, y, 1025, 4)
  }
  paintRect(pixels, REDRAW_CANVAS.width, 300, 49, 480, 50)
  paintRect(pixels, REDRAW_CANVAS.width, 300, 740, 480, 50)
  const ok = evaluateComposeQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, { top: 1, bottom: 1 }, pixels, {
    titleTopOffsets: { top: 30, bottom: 21 },
    contentTops: { top: 132, bottom: 825 },
  })
  assert.equal(ok.titles[0]?.ok, true)
  assert.equal(ok.titles[1]?.ok, true)
  assert.equal(ok.titles[0]?.expectedTop, 49)
  assert.equal(ok.titles[1]?.expectedTop, 740)
  assert.equal(ok.issues.length, 0)

  const tight = evaluateComposeQa(
    paintComposedFixture(),
    REDRAW_CANVAS.width,
    REDRAW_CANVAS.height,
    { top: 1, bottom: 1 },
    paintComposedFixture(),
    {
      titleTopOffsets: { top: 39, bottom: 39 },
      contentTops: { top: 140, bottom: 815 },
    },
  )
  assert.equal(tight.titles[0]?.ok, true)
  assert.equal(tight.titles[1]?.ok, false)
  assert.ok(tight.issues.some((issue) => issue.includes('下格标题距插画过近')))
})

test('封面 QA：标题与插画间距过近时报告问题', () => {
  const pixels = paintCoverFixture()
  const tight = evaluateCoverQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, 1, pixels, {
    contentTop: 154,
  })
  assert.equal(tight.title.ok, false)
  assert.equal(tight.title.clearance, 6)
  assert.equal(tight.title.headerHeight, 135)
  assert.ok(tight.issues.some((issue) => issue.includes('封面标题距插画过近')))

  const safe = evaluateCoverQa(pixels, REDRAW_CANVAS.width, REDRAW_CANVAS.height, 1, pixels, {
    contentTop: 180,
  })
  assert.equal(safe.title.ok, true)
  assert.equal(safe.title.clearance, 32)
})

test('吸管体加载辅助：成功/空结果/异常/无 fonts 环境都能安全回退', async () => {
  const calls = []
  const ok = await loadRedrawTitleFont({
    load: async (font, text) => {
      calls.push([font, text])
      return [{}]
    },
  })
  assert.equal(ok, true)
  assert.match(calls[0][0], /^500 78px "Workbench Xiguan"$/)
  assert.equal(await loadRedrawTitleFont({ load: async () => [] }), false)
  assert.equal(
    await loadRedrawTitleFont({
      load: async () => {
        throw new Error('font missing')
      },
    }),
    false,
  )
  assert.equal(await loadRedrawTitleFont(null), false)
})

test('边框检测安全校验：小框、单条长线和透明像素不会误判为外框', () => {
  const width = 100
  const height = 80
  const tiny = blankPixels(width, height)
  paintRect(tiny, width, 20, 20, 50, 2)
  paintRect(tiny, width, 20, 57, 50, 2)
  paintRect(tiny, width, 20, 20, 2, 40)
  paintRect(tiny, width, 67, 20, 2, 40)
  assert.equal(detectBorderBox(tiny, width, height), null)

  const singleLine = blankPixels(width, height)
  paintRect(singleLine, width, 2, 38, 96, 3)
  paintRect(singleLine, width, 48, 2, 3, 76)
  assert.equal(detectBorderBox(singleLine, width, height), null)

  const transparent = new Uint8ClampedArray(width * height * 4)
  paintRect(transparent, width, 2, 2, 96, 2)
  paintRect(transparent, width, 2, 76, 96, 2)
  paintRect(transparent, width, 2, 2, 2, 76)
  paintRect(transparent, width, 96, 2, 2, 76)
  transparent[0] = 0
  transparent[1] = 0
  transparent[2] = 0
  transparent[3] = 0
  assert.deepEqual(detectBorderBox(transparent, width, height), { x: 2, y: 2, width: 96, height: 76 })
})

test('插画检测：满画顶部、空白面板与自绘米色框', () => {
  const width = 400
  const height = 600
  const options = {
    referenceRgb: [240, 223, 190],
    insetX: 8,
    insetTop: 5,
    scanDepthRatio: 0.85,
    minContentRows: 24,
  }
  const fullArt = makePanelPixels({ illustrationY: 0 })
  assert.equal(detectIllustrationTop(fullArt, width, height, { x: 0, y: 0, width, height }, options) < 20, true)

  const blank = makePanelPixels({ illustrationY: null })
  assert.equal(detectIllustrationTop(blank, width, height, { x: 0, y: 0, width, height }, options), null)

  const headerBox = makePanelPixels({ illustrationY: null })
  paintRgbRect(headerBox, width, 100, 40, 200, 100, [170, 130, 90])
  assert.equal(detectIllustrationTop(headerBox, width, height, { x: 0, y: 0, width, height }, options), null)

  const normal = makePanelPixels({ illustrationY: 160, color: [140, 95, 65] })
  const top = detectIllustrationTop(normal, width, height, { x: 0, y: 0, width, height }, options)
  assert.ok(top !== null && Math.abs(top - 160) <= 2)
})

test('插画检测：带纸纹和顶部边框的单格不会把空白纸面误判成插画起点', () => {
  const width = 400
  const height = 600
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const grain = ((x * 17 + y * 29) % 37) - 18
      pixels[offset] = 226 + Math.round(grain * 0.5)
      pixels[offset + 1] = 205 + Math.round(grain * 0.5)
      pixels[offset + 2] = 165 + Math.round(grain * 0.4)
      pixels[offset + 3] = 255
    }
  }
  for (let y = 0; y < 12; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 50
      pixels[offset + 1] = 36
      pixels[offset + 2] = 24
    }
  }
  for (let y = 160; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 140 + ((x + y) % 23) * 3
      pixels[offset + 1] = 95 + ((x * 3 + y) % 17) * 2
      pixels[offset + 2] = 65
    }
  }
  const top = detectIllustrationTop(
    pixels,
    width,
    height,
    { x: 0, y: 0, width, height },
    {
      referenceRgb: [240, 223, 190],
      insetX: 16,
      insetTop: 16,
      scanDepthRatio: 0.85,
      sustainRows: 8,
      minContentRows: 48,
    },
  )
  assert.ok(top !== null && Math.abs(top - 160) <= 2)
})

test('插画检测：浅色低对比顶部按颜色偏移覆盖率识别，不等到深色主体', () => {
  const width = 400
  const height = 600
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const grain = ((x * 17 + y * 29) % 37) - 18
      pixels[offset] = 226 + Math.round(grain * 0.5)
      pixels[offset + 1] = 205 + Math.round(grain * 0.5)
      pixels[offset + 2] = 165 + Math.round(grain * 0.3)
      pixels[offset + 3] = 255
    }
  }
  for (let y = 140; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const soft = ((x + y) % 9) - 4
      pixels[offset] = 212 + soft
      pixels[offset + 1] = 222 + soft
      pixels[offset + 2] = 198 + Math.round(soft * 0.5)
    }
  }
  const top = detectIllustrationTop(
    pixels,
    width,
    height,
    { x: 0, y: 0, width, height },
    {
      referenceRgb: [240, 223, 190],
      insetX: 16,
      insetTop: 16,
      scanDepthRatio: 0.85,
      sustainRows: 4,
      minContentRows: 16,
      minColorDiff: 12,
    },
  )
  assert.ok(top !== null && Math.abs(top - 140) <= 3)
})

test('插画布局：上下格使用同一固定满版视口，源 bbox 不同也不改变最终边距', () => {
  const makeBounds = (left, top, width, height) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    confidence: 'high',
    innerFrame: false,
  })
  const topPlan = planPanelArtLayout(
    { width: 1025, height: 668, artBounds: makeBounds(20, 130, 980, 632) },
    panelRect('top'),
  )
  const bottomPlan = planPanelArtLayout(
    { width: 1025, height: 668, artBounds: makeBounds(45, 160, 930, 600) },
    panelRect('bottom'),
  )
  assert.equal(topPlan.fit, 'fill')
  assert.equal(bottomPlan.fit, 'fill')
  assert.deepEqual(topPlan.destination, topPlan.artBox)
  assert.deepEqual(bottomPlan.destination, bottomPlan.artBox)
  assert.equal(topPlan.artBox.x, 40)
  assert.equal(topPlan.artBox.y, 29)
  assert.equal(topPlan.artBox.width, 1005)
  assert.equal(topPlan.artBox.height, 648)
  assert.equal(topPlan.destination.x, bottomPlan.destination.x)
  assert.equal(topPlan.destination.width, bottomPlan.destination.width)
  assert.equal(topPlan.destination.y - panelRect('top').y, bottomPlan.destination.y - panelRect('bottom').y)
  assert.equal(topPlan.destination.height, bottomPlan.destination.height)

  const slight = planPanelArtLayout(
    { width: 1025, height: 668, artBounds: makeBounds(17, 153, 1000, 600) },
    panelRect('top'),
  )
  assert.equal(slight.fit, 'fill')
  assert.ok(slight.aspectMismatch > 0.04 && slight.aspectMismatch <= 0.08)
  assert.deepEqual(slight.destination, slight.artBox)
  assert.ok(slight.source.x > 17)
  assert.ok(slight.source.x + slight.source.width < 17 + 1000)
  assert.ok(Math.abs(slight.source.width / slight.source.height - slight.artBox.width / slight.artBox.height) < 0.001)

  const mismatch = planPanelArtLayout(
    { width: 1025, height: 668, artBounds: makeBounds(30, 120, 930, 400) },
    panelRect('top'),
  )
  assert.equal(mismatch.fit, 'contain')
  assert.ok(mismatch.aspectMismatch > 0.08)
  assert.ok(mismatch.destination.x >= mismatch.artBox.x - 0.001)
  assert.ok(mismatch.destination.y + mismatch.destination.height <= mismatch.artBox.y + mismatch.artBox.height + 0.001)
})

test('完整插画边界检测：裁掉纸带与模型内框，只保留真实画面四边', () => {
  const width = 400
  const height = 600
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const grain = ((x * 17 + y * 29) % 37) - 18
      pixels[offset] = 226 + Math.round(grain * 0.5)
      pixels[offset + 1] = 205 + Math.round(grain * 0.5)
      pixels[offset + 2] = 165 + Math.round(grain * 0.3)
      pixels[offset + 3] = 255
    }
  }
  // 模拟模型自绘内框
  paintRgbRect(pixels, width, 50, 130, 300, 3, [82, 60, 42])
  paintRgbRect(pixels, width, 50, 530, 300, 3, [82, 60, 42])
  paintRgbRect(pixels, width, 50, 130, 3, 403, [82, 60, 42])
  paintRgbRect(pixels, width, 347, 130, 3, 403, [82, 60, 42])
  // 内框里再留 8px 纸边，然后才是真正插画
  for (let y = 145; y < 520; y += 1) {
    for (let x = 62; x < 338; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 130 + ((x + y) % 19) * 4
      pixels[offset + 1] = 100 + ((x * 3 + y) % 17) * 3
      pixels[offset + 2] = 72
    }
  }
  const bounds = detectIllustrationBounds(
    pixels,
    width,
    height,
    { x: 0, y: 0, width, height },
    { inset: 12, minDensity: 0.26 },
  )
  assert.ok(bounds)
  assert.ok(Math.abs(bounds.left - 62) <= 10)
  assert.ok(Math.abs(bounds.top - 145) <= 10)
  assert.ok(Math.abs(bounds.right - 338) <= 10)
  assert.ok(Math.abs(bounds.bottom - 520) <= 10)
  assert.equal(bounds.innerFrame, true)
})

test('完整边界检测：顶部边框线不抬高纸噪阈值，浅色插画顶部不被裁掉', () => {
  const width = 400
  const height = 600
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const grain = ((x * 17 + y * 29) % 37) - 18
      pixels[offset] = 226 + Math.round(grain * 0.5)
      pixels[offset + 1] = 205 + Math.round(grain * 0.5)
      pixels[offset + 2] = 165 + Math.round(grain * 0.3)
      pixels[offset + 3] = 255
    }
  }
  // 外框双线压在扫描起点附近
  paintRgbRect(pixels, width, 0, 12, width, 5, [50, 36, 24])
  for (let y = 150; y < 220; y += 1) {
    for (let x = 60; x < 340; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 205
      pixels[offset + 1] = 215
      pixels[offset + 2] = 200
    }
  }
  for (let y = 220; y < 520; y += 1) {
    for (let x = 60; x < 340; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 140 + ((x + y) % 23) * 3
      pixels[offset + 1] = 95 + ((x * 3 + y) % 17) * 2
      pixels[offset + 2] = 65
    }
  }
  const bounds = detectIllustrationBounds(
    pixels,
    width,
    height,
    { x: 0, y: 0, width, height },
    { inset: 12, minDensity: 0.26 },
  )
  assert.ok(bounds)
  assert.ok(bounds.top <= 156 && bounds.top >= 142)
  assert.ok(bounds.bottom >= 510)
})

test('完整插画边界检测：奶油卡纸/内框与顶部空米色带全部裁掉，只保留真实画面', () => {
  const width = 400
  const height = 600
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const grain = ((x * 17 + y * 29) % 37) - 18
      pixels[offset] = 226 + Math.round(grain * 0.5)
      pixels[offset + 1] = 205 + Math.round(grain * 0.5)
      pixels[offset + 2] = 165 + Math.round(grain * 0.3)
      pixels[offset + 3] = 255
    }
  }
  // 奶油色卡纸 + 空米色标题带 + 内框描边
  for (let y = 70; y < 540; y += 1) {
    for (let x = 40; x < 360; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 246
      pixels[offset + 1] = 238
      pixels[offset + 2] = 220
    }
  }
  paintRgbRect(pixels, width, 40, 70, 320, 3, [109, 76, 51])
  paintRgbRect(pixels, width, 40, 537, 320, 3, [109, 76, 51])
  paintRgbRect(pixels, width, 40, 70, 3, 470, [109, 76, 51])
  paintRgbRect(pixels, width, 357, 70, 3, 470, [109, 76, 51])
  // 内框里再留一段空米色带，下面才是真正插画
  for (let y = 170; y < 500; y += 1) {
    for (let x = 70; x < 330; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 80 + ((x + y) % 23) * 4
      pixels[offset + 1] = 108 + ((x * 3 + y) % 17) * 3
      pixels[offset + 2] = 128
    }
  }
  const bounds = detectIllustrationBounds(
    pixels,
    width,
    height,
    { x: 0, y: 0, width, height },
    { inset: 12, minDensity: 0.12 },
  )
  assert.ok(bounds)
  assert.ok(Math.abs(bounds.left - 70) <= 10)
  assert.ok(Math.abs(bounds.top - 170) <= 10)
  assert.ok(Math.abs(bounds.right - 330) <= 10)
  assert.ok(Math.abs(bounds.bottom - 500) <= 10)
  assert.equal(bounds.innerFrame, true)
})
